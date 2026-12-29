import { test } from "node:test";
import assert from "node:assert/strict";
import { monitorSpeech } from "../src/frontend/live-preview.ts";

test("preview limits audio to 12 seconds, drops silence and ignores late results", async (t) => {
  let processAudio: (event: unknown) => void;
  const processor = {
    set onaudioprocess(fn: typeof processAudio) { processAudio = fn; },
    connect() {}, disconnect() {},
  };
  const ctx = { sampleRate: 48000, createScriptProcessor: () => processor } as unknown as AudioContext;
  const source = { connect() {}, disconnect() {} } as unknown as AudioNode;
  const texts: string[] = [];
  const stop = monitorSpeech(ctx, source, text => texts.push(text));
  const push = (seconds: number, value: number) => {
    const samples = new Float32Array(seconds * ctx.sampleRate).fill(value);
    processAudio({ inputBuffer: { getChannelData: () => samples } });
  };
  const sizes: number[] = [];
  let resolve!: (response: Response) => void;
  t.mock.method(globalThis, "fetch", (_url, init) => {
    sizes.push(Buffer.from(JSON.parse(init.body).pcm, "base64").length);
    return new Promise<Response>(done => { resolve = done; });
  });
  push(2, 0);
  assert.deepEqual(sizes, []);
  push(1, .2);
  push(12, .3);
  assert.deepEqual(sizes, [3 * 32000]);
  resolve(Response.json({ result: { text: "первая фраза" } }));
  await new Promise(done => setImmediate(done));
  push(1, .1);
  assert.deepEqual(sizes, [3 * 32000, 12 * 32000]);
  stop();
  resolve(Response.json({ text: "слишком поздно" }));
  await new Promise(done => setImmediate(done));
  assert.deepEqual(texts, ["первая фраза"]);
});

test("streaming catches up while loading, preserves the prefix and never falls back to another engine", async (t) => {
  const { publishDictationSettings, resetDictationSettings } = await import("../src/frontend/dictation-settings.ts");
  publishDictationSettings({ engine: "whisper", streamModel: "tinyasr", tinyLanguage: "auto", uiLanguage: "ru" });
  let input!: (event: unknown) => void;
  let worker!: FakeWorker;
  const messages: (string | Int16Array)[] = [];
  class FakeWorker {
    onmessage!: (event: { data: unknown }) => void;
    onerror!: () => void;
    terminated = false;
    constructor() { worker = this; }
    postMessage(data: string | Int16Array) { messages.push(typeof data === "object" && "language" in data ? String(data.language) : data.slice()); }
    terminate() { this.terminated = true; }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  Object.defineProperty(globalThis, "Worker", { value: FakeWorker, configurable: true });
  t.after(() => {
    resetDictationSettings();
    if (original) Object.defineProperty(globalThis, "Worker", original);
    else Reflect.deleteProperty(globalThis, "Worker");
  });
  const ctx = { sampleRate: 16000, createScriptProcessor: () => ({
    set onaudioprocess(fn: typeof input) { input = fn; }, connect() {}, disconnect() {},
  }) } as unknown as AudioContext;
  const output: string[] = [];
  let requests = 0;
  t.mock.method(globalThis, "fetch", async () => {
    requests++;
    return Response.json({ text: "резерв" });
  });
  const stop = monitorSpeech(ctx, { connect() {}, disconnect() {} } as unknown as AudioNode, text => output.push(text));
  const push = (n: number) => input({ inputBuffer: { getChannelData: () => new Float32Array(n).fill(.25) } });
  push(16000);
  assert.deepEqual(messages, ["auto"]);
  worker.onmessage({ data: true });
  for (let i = 0; i < 44; i++) push(4096);
  assert.equal(messages.slice(1).reduce((n, m) => n + m.length, 0), 16000 + 44 * 4096);
  assert.equal(requests, 0);
  worker.onmessage({ data: "текст" });
  worker.onerror();
  assert.equal(worker.terminated, true);
  push(16000);
  await new Promise(done => setImmediate(done));
  assert.equal(requests, 0);
  assert.equal(await stop.finish(), null);
  stop();
  worker.onmessage({ data: "лишнее" });
  assert.deepEqual(output, ["текст"]);

  const second = monitorSpeech(ctx, { connect() {}, disconnect() {} } as unknown as AudioNode, () => {});
  worker.onmessage({ data: true });
  push(16000);
  const result = second.finish();
  assert.equal(messages.at(-1), "finish");
  second();
  worker.onmessage({ data: "unconfirmed" });
  worker.onmessage({ data: { final: "complete transcript" } });
  assert.equal(await result, "complete transcript");
  assert.equal(worker.terminated, true);

  const late = monitorSpeech(ctx, { connect() {}, disconnect() {} } as unknown as AudioNode, () => {});
  push(13 * 16000);
  const final = late.finish();
  late();
  worker.onmessage({ data: true });
  assert.equal(messages.at(-2)?.length, 13 * 16000);
  assert.equal(messages.at(-1), "finish");
  worker.onmessage({ data: { final: "including first words" } });
  assert.equal(await final, "including first words");
  assert.equal(requests, 0);
});

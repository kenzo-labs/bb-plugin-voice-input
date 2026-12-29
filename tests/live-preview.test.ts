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

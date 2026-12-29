import assert from "node:assert/strict";
import { test } from "node:test";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { createFakePluginHost, makeHostResponse } from "@get-bb/plugin-sdk/testing";
import plugin from "../dist/server.js";

async function withServer(run, settings = {}) {
  const host = makeHostResponse({ id: "host_native_test", name: "native-test", status: "connected" });
  const calls = [];
  let failImprove = false;
  let transcribe = async () => ({ ok: true, text: "фаст апи\nможно", rawText: "фаст апи можно", error: null });
  const { bb, harness } = createFakePluginHost({
    pluginId: "voice-input", dataDir: join(tmpdir(), "voice-native-test"),
    sdk: { hosts: { list: async () => [host] } },
    experimental_callHostRpc: async (call) => {
      calls.push(call);
      if (call.method === "identify") return { hostname: hostname(), platform: "linux" };
      if (call.method === "applyConfig") return { applied: true };
      if (call.method === "transcribeDirect") return await transcribe();
      if (call.method === "improveText") {
        if (failImprove) throw new Error("Synthetic editor failure");
        return { ok: true, text: "Можно FastAPI?", error: null };
      }
      throw new Error(`Unexpected host call: ${call.method}`);
    },
  });
  try {
    await bb.storage.kv.set("settings", settings);
    await plugin(bb);
    const service = harness.inspection.registrations.aiServiceRegistrations.find((item) => item.id === "kenzo-voice");
    assert.ok(service?.transcribe);
    await run({ bb, harness, service, calls, failImprove: () => { failImprove = true; }, transcribeWith: (handler) => { transcribe = handler; } });
  } finally { await harness.lifecycle.dispose(); }
}

function nativeAudio() {
  return new File(["native audio bytes"], "recording.webm", { type: "audio/webm" });
}

const serviceOptions = () => ({ hint: "technical terms", signal: new AbortController().signal });

test("registered voice service forwards audio through the configured host", async () => {
  await withServer(async ({ service, calls, harness }) => {
    assert.equal(await service.transcribe(nativeAudio(), serviceOptions()), "фаст апи\nможно");
    const call = calls.find((item) => item.method === "transcribeDirect");
    assert.equal(Buffer.from(call.input.audioBase64, "base64").toString(), "native audio bytes");
    assert.equal(call.input.prompt, "technical terms");
    assert.equal(call.input.mimeType, "audio/webm");
    assert.equal(harness.inspection.realtimeSignals.length, 0);
  });
});

test("transcribeAudio returns raw text without broadcasting it", async () => {
  await withServer(async ({ harness }) => {
    const result = await harness.behavior.callRpc("transcribeAudio", { audioBase64: "YQ==", mimeType: "audio/webm" });
    assert.equal(result.rawText, "фаст апи можно");
    assert.equal(result.ok, true);
    assert.equal(harness.inspection.realtimeSignals.length, 0);
  });
});

test("Improve RPC forwards fragment and UI language and preserves host failures", async () => {
  await withServer(async ({ harness, calls, failImprove }) => {
    const result = await harness.behavior.callRpc("improveText", { text: "фаст апи", uiLanguage: "ru" });
    assert.deepEqual(result, { ok: true, text: "Можно FastAPI?", error: null });
    const call = calls.find((item) => item.method === "improveText");
    assert.equal(call.hostId, "host_native_test");
    assert.deepEqual(call.input, { text: "фаст апи", uiLanguage: "ru" });
    failImprove();
    assert.equal((await harness.behavior.callRpc("improveText", { text: "фаст апи" })).ok, false);
  });
});

test("Improve rejects invalid input before host dispatch", async () => {
  await withServer(async ({ harness, calls }) => {
    for (const input of [{ text: "" }, { text: "x".repeat(50001) }, { text: "hello", uiLanguage: "unsupported" }]) {
      await assert.rejects(harness.behavior.callRpc("improveText", input));
    }
    assert.equal(calls.filter((item) => item.method === "improveText").length, 0);
  });
});

test("cloud engine with a catalog key transcribes on the server while the chosen machine is offline", async () => {
  const hostCalls = [];
  const requests = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), auth: init.headers.authorization, file: init.body.get("file") });
    return new Response(JSON.stringify({ text: "привет из облака" }), { status: 200 });
  };
  const { bb, harness } = createFakePluginHost({
    pluginId: "voice-input", dataDir: join(tmpdir(), "voice-cloud-test"),
    sdk: {
      hosts: { list: async () => [makeHostResponse({ id: "host_mini", name: "MAC Mini", status: "disconnected" })] },
      plugins: {
        callRpc: async ({ pluginId, method, input }) => {
          assert.equal(pluginId, "env-catalog");
          assert.equal(method, "env_get_value");
          assert.equal(input.name, "GROQ_API_KEY");
          return { value: "gsk_test" };
        },
      },
    },
    experimental_callHostRpc: async (call) => {
      hostCalls.push(call.method);
      throw new Error("Host is not connected");
    },
  });
  try {
    await bb.storage.kv.set("settings", { engine: "groq", machine: "host_mini", groqKeyCatalog: "GROQ_API_KEY" });
    await plugin(bb);
    const result = await harness.behavior.callRpc("transcribeAudio", {
      audioBase64: Buffer.from("cloud audio").toString("base64"),
      mimeType: "audio/webm;codecs=opus",
    });
    assert.deepEqual(result, { ok: true, text: "привет из облака", rawText: "привет из облака", error: null });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "https://api.groq.com/openai/v1/audio/transcriptions");
    assert.equal(requests[0].auth, "Bearer gsk_test");
    assert.equal(requests[0].file.name, "recording.webm");
    assert.equal(requests[0].file.type, "audio/webm");
    assert.equal(hostCalls.filter((method) => method === "transcribeDirect").length, 0);
  } finally {
    globalThis.fetch = realFetch;
    await harness.lifecycle.dispose();
  }
});

test("CLI config reads and writes settings with no connected machine", async () => {
  const { bb, harness } = createFakePluginHost({
    pluginId: "voice-input", dataDir: join(tmpdir(), "voice-config-test"),
    sdk: { hosts: { list: async () => [] } },
    experimental_callHostRpc: async () => { throw new Error("Host is not connected"); },
  });
  try {
    await bb.storage.kv.set("settings", { machine: "host_mini" });
    await plugin(bb);
    const cli = harness.inspection.registrations.cli;
    assert.ok(cli?.run, "CLI registered");
    const set = await cli.run(["config", "groqKeyCatalog", "GROQ_API_KEY"], {});
    assert.equal(set.exitCode ?? 0, 0, set.stderr);
    assert.equal((await bb.storage.kv.get("settings")).groqKeyCatalog, "GROQ_API_KEY");
  } finally {
    await harness.lifecycle.dispose();
  }
});

test("thread context is resolved from BB SDK and forwarded only when aiPassThreadContext is enabled", async () => {
  const hostCalls = [];
  const host = makeHostResponse({ id: "host_ctx_test", name: "ctx-test", status: "connected" });
  const { bb, harness } = createFakePluginHost({
    pluginId: "voice-input",
    dataDir: join(tmpdir(), "voice-ctx-test"),
    sdk: {
      hosts: { list: async () => [host] },
      threads: {
        get: async ({ threadId }) => ({ id: threadId, title: "Refactor ReelWorks pipeline", projectId: "proj_rw" }),
        conversationOutline: async () => ({
          items: [
            { id: "1", role: "user", preview: "Check render queue in ReelWorks", attachmentSummary: null },
            { id: "2", role: "assistant", preview: "Found worker bottleneck", attachmentSummary: null },
          ],
          maxSeq: 2,
        }),
      },
      projects: {
        get: async ({ projectId }) => ({ id: projectId, name: "ReelWorks" }),
      },
    },
    experimental_callHostRpc: async (call) => {
      hostCalls.push(call);
      if (call.method === "identify") return { hostname: hostname(), platform: "linux" };
      if (call.method === "applyConfig") return { applied: true };
      if (call.method === "transcribeDirect") return { ok: true, text: "Готово ReelWorks", rawText: "готово рилворкс", error: null };
      if (call.method === "improveText") return { ok: true, text: "Поправь ReelWorks", error: null };
      throw new Error(`Unexpected host call: ${call.method}`);
    },
  });
  try {
    await bb.storage.kv.set("settings", {
      aiPassEnabled: true,
      aiPassMode: "intent",
      aiPassThreadContext: true,
    });
    await plugin(bb);
    const res = await harness.behavior.callRpc("transcribeAudio", {
      audioBase64: "YQ==",
      mimeType: "audio/webm",
      threadId: "thr_rw",
      prompt: "Draft prefix: ",
    });
    assert.equal(res.ok, true);
    const direct = hostCalls.find((c) => c.method === "transcribeDirect");
    assert.deepEqual(direct.input.context, {
      project: "ReelWorks",
      threadTitle: "Refactor ReelWorks pipeline",
      draftBefore: "Draft prefix:",
      recentMessages: [
        { role: "user", text: "Check render queue in ReelWorks" },
        { role: "assistant", text: "Found worker bottleneck" },
      ],
    });
  } finally {
    await harness.lifecycle.dispose();
  }
});

test("thread context is neither resolved nor forwarded when it is off or the AI pass is in terms mode", async () => {
  for (const settings of [
    { aiPassEnabled: true, aiPassMode: "intent", aiPassThreadContext: false },
    { aiPassEnabled: true, aiPassMode: "terms", aiPassThreadContext: true, vocabulary: "ReelWorks" },
  ]) {
    const hostCalls = [];
    const sdkCalls = [];
    const host = makeHostResponse({ id: "host_ctx_off", name: "ctx-off", status: "connected" });
    const { bb, harness } = createFakePluginHost({
      pluginId: "voice-input",
      dataDir: join(tmpdir(), "voice-ctx-off-test"),
      sdk: {
        hosts: { list: async () => [host] },
        threads: {
          get: async ({ threadId }) => { sdkCalls.push("threads.get"); return { id: threadId, title: "T", projectId: "p" }; },
          conversationOutline: async () => { sdkCalls.push("conversationOutline"); return { items: [], maxSeq: 0 }; },
        },
        projects: { get: async ({ projectId }) => { sdkCalls.push("projects.get"); return { id: projectId, name: "P" }; } },
      },
      experimental_callHostRpc: async (call) => {
        hostCalls.push(call);
        if (call.method === "identify") return { hostname: hostname(), platform: "linux" };
        if (call.method === "applyConfig") return { applied: true };
        if (call.method === "transcribeDirect") return { ok: true, text: "ok", rawText: "ok", error: null };
        throw new Error(`Unexpected host call: ${call.method}`);
      },
    });
    try {
      await bb.storage.kv.set("settings", settings);
      await plugin(bb);
      const res = await harness.behavior.callRpc("transcribeAudio", {
        audioBase64: "YQ==", mimeType: "audio/webm", threadId: "thr_rw", prompt: "Draft prefix: ",
      });
      assert.equal(res.ok, true, JSON.stringify(settings));
      const direct = hostCalls.find((c) => c.method === "transcribeDirect");
      assert.equal(direct.input.context, undefined, JSON.stringify(settings));
      assert.deepEqual(sdkCalls, [], JSON.stringify(settings));
    } finally {
      await harness.lifecycle.dispose();
    }
  }
});

test("preview never forwards audio to a cloud engine or when disabled", async () => {
  for (const settings of [{ engine: "openai" }, { engine: "whisper", livePreview: false }]) {
    await withServer(async ({ harness, calls }) => {
      const result = await harness.behavior.callRpc("previewSpeech", { pcm: "AAA=" });
      assert.deepEqual(result, { text: null });
      assert.ok(!calls.some(({ method }) => method === "previewSpeech"));
    }, settings);
  }
});

test("the microphone can read preview preferences without probing the machine", async () => {
  await withServer(async ({ harness, calls }) => {
    const { settings } = await harness.behavior.callRpc("recorderSettings", null);
    assert.equal(settings.livePreview, true);
    assert.equal(settings.engine, "whisper");
    assert.equal(calls.some(({ method }) => method === "status"), false);
  });
});

test("bundled TinyASR worker accepts PCM and finalizes without a recognition machine", {
  skip: !process.env.TINYASR_CACHE,
}, async () => {
  const { mkdtemp, mkdir, copyFile, rm } = await import("node:fs/promises");
  const { tinyAssets } = await import("../src/tiny-decoder.ts");
  const dataDir = await mkdtemp(join(tmpdir(), "tinyasr-test-"));
  const dir = join(dataDir, "plugins", "kenzo-voice", "tinyasr");
  const { bb, harness } = createFakePluginHost({ pluginId: "kenzo-voice", dataDir });
  try {
    await mkdir(dir, { recursive: true });
    for (const [, hash] of tinyAssets) await copyFile(join(process.env.TINYASR_CACHE, hash), join(dir, hash));
    await plugin(bb);
    const id = crypto.randomUUID();
    const rpc = (action, pcm) => harness.behavior.callRpc("tinyStream", { id, action, language: "auto", pcm });
    assert.equal((await rpc("status")).ready, true);
    assert.equal((await rpc("start")).ready, true);
    await rpc("push", Buffer.alloc(32000, 4).toString("base64"));
    assert.equal(typeof (await rpc("finish")).text, "string");
  } finally {
    await harness.lifecycle.dispose();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test("switching TinyASR location and reading settings never probes the file engine", async () => {
  await withServer(async ({ harness, calls }) => {
    for (const tinyPlace of ["server", "device"]) {
      await harness.behavior.callRpc("updateSettings", { streamModel: "tinyasr", tinyPlace });
      const { settings } = await harness.behavior.callRpc("recorderSettings", null);
      assert.equal(settings.tinyPlace, tinyPlace);
      assert.equal(settings.streamModel, "tinyasr");
      assert.equal(settings.livePreview, false);
      assert.equal(settings.engine, "whisper");
    }
    assert.equal(calls.length, 0);
  }, { streamModel: "", livePreview: false });
});

test("TinyASR socket drains ordered binary frames before finish and rejects malformed PCM", {
  skip: !process.env.TINYASR_CACHE,
}, async () => {
  const { mkdtemp, mkdir, copyFile, rm } = await import("node:fs/promises");
  const { tinyAssets } = await import("../src/tiny-decoder.ts");
  const dataDir = await mkdtemp(join(tmpdir(), "tiny-ws-"));
  const dir = join(dataDir, "plugins", "kenzo-voice", "tinyasr");
  const { bb, harness } = createFakePluginHost({ pluginId: "kenzo-voice", dataDir });
  try {
    await mkdir(dir, { recursive: true });
    for (const [, hash] of tinyAssets) await copyFile(join(process.env.TINYASR_CACHE, hash), join(dir, hash));
    await plugin(bb);
    const open = () => harness.behavior.experimental_openWebSocket("/tiny-stream?language=ru");
    const ws = await open();
    assert.equal(ws.sent[0], "ready");
    await Promise.all([ws.receive(new Uint8Array(4096)), ws.receive(new Uint8Array(3200)), ws.receive("finish")]);
    assert.deepEqual(JSON.parse(ws.sent.at(-1)), { text: "", final: true });
    assert.equal(ws.closeCalls[0].code, 1000);
    for (let n = 0; n < 4; n++) {
      const bad = await open();
      await bad.receive(new Uint8Array(3));
      assert.equal(bad.closeCalls[0].code, 1008);
    }
  } finally {
    await harness.lifecycle.dispose();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test("server preloads only one unused decoder, isolates recordings and frees it on device mode", {
  skip: !process.env.TINYASR_CACHE,
}, async () => {
  const { tinyServer } = await import("../src/tiny-server.ts");
  const workers = [];
  const server = tinyServer(process.env.TINYASR_CACHE, (_dir, _files, language, terms, reply, stop) => {
    const worker = {
      language, terms, reply, stop, terminated: false,
      terminate() { this.terminated = true; },
      postMessage() { reply("done"); },
    };
    workers.push(worker);
    return worker;
  });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const options = { tinyPlace: "server", tinyLanguage: "ru", tinyTerms: true };
  const id = crypto.randomUUID();
  const start = () => server.request({ action: "start", id, language: "ru" });
  try {
    assert.equal((await server.request({ action: "status" })).ready, true);
    server.configure(options);
    server.configure(options);
    await tick();
    assert.equal(workers.length, 1);
    workers[0].reply("");
    assert.equal((await start()).ready, true);
    assert.equal(workers.length, 1);
    assert.equal((await server.request({ action: "finish", id })).text, "done");
    assert.equal(workers[0].terminated, true);
    assert.equal(workers.length, 1);
    await new Promise(resolve => setTimeout(resolve, 450));
    assert.equal(workers.length, 2);

    // Reuse a still-loading worker and ignore the previous process exiting late.
    const pending = start();
    workers[0].stop();
    server.configure({ ...options, tinyLanguage: "en", tinyTerms: false });
    workers[1].reply("");
    assert.equal((await pending).ready, true);
    assert.equal(workers[1].terminated, false);
    await server.request({ action: "cancel", id });
    await new Promise(resolve => setTimeout(resolve, 450));
    assert.equal(workers.length, 3);
    assert.equal(workers[2].language, "en");
    assert.equal(workers[2].terms, false);
    server.configure({ ...options, tinyPlace: "device" });
    assert.ok(workers.every(worker => worker.terminated));
    server.configure(options);
    await tick();
    assert.equal(workers.length, 4);
  } finally { server.dispose(); }
  await tick();
  assert.ok(workers.every(worker => worker.terminated));
});

test("selected BB machine receives only its own TinyASR session, including binary socket frames", async () => {
  const calls = [];
  const { bb, harness } = createFakePluginHost({
    pluginId: "kenzo-voice",
    experimental_callHostRpc: async call => {
      calls.push(call);
      return { ready: true, text: call.input.request?.action === "finish" ? "final" : "" };
    },
  });
  try {
    await plugin(bb);
    await harness.behavior.callRpc("updateSettings", { tinyPlace: "server", tinyHost: "host_a", tinyLanguage: "de", tinyWarm: false });
    const ws = await harness.behavior.experimental_openWebSocket("/tiny-stream?language=de&hostId=host_a");
    await ws.receive(new Uint8Array([5, 0]));
    await harness.behavior.callRpc("updateSettings", { tinyHost: "", tinyWarm: true });
    await ws.receive("finish");
    assert.equal(JSON.parse(ws.sent.at(-1)).text, "final");
    const messages = calls.filter(c => c.input.request);
    assert.ok(messages.every(c => c.hostId === "host_a"));
    assert.deepEqual(messages.slice(0, 3).map(c => c.input.request.action), ["start", "push", "finish"]);
    assert.equal(messages[0].input.config.tinyWarm, false);
    assert.equal(messages[1].input.request.pcm, "BQA=");
    await assert.rejects(harness.behavior.callRpc("tinyStream", { action: "start", id: crypto.randomUUID(), hostId: "host_a" }));
  } finally { await harness.lifecycle.dispose(); }
});

test("Model Hub CLI refuses to switch to an absent model or offline machine", async () => {
  await withServer(async ({ harness }) => {
    const cli = harness.inspection.registrations.cli;
    const result = await cli.run(["hub", "installed", "--machine", "server"], {});
    assert.deepEqual(JSON.parse(result.stdout).models, []);
    assert.equal((await cli.run(["hub", "use", "openai/whisper-tiny"], {})).exitCode, 1);
    assert.equal((await cli.run(["hub", "installed", "--machine", "absent"], {})).exitCode, 1);
    const original = await harness.behavior.callRpc("recorderSettings", null);
    assert.equal(original.settings.streamModel, "tinyasr");
  });
});

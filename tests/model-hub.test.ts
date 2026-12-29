import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeSettings, sanitizePatch } from "../src/settings-store.ts";
import { formatTerms, getDictationSettings, publishDictationSettings } from "../src/frontend/dictation-settings.ts";
import { modelPatch, models } from "../src/model-hub.ts";
import { tinyStreamSession } from "../src/frontend/tiny-stream.ts";

test("TinyASR stays selected through auto language, history and vocabulary changes", () => {
  const values = mergeSettings({ engine: "whisper", tinyEnabled: true, fastFinish: true, language: "auto", uiLanguage: "ru" });
  assert.equal(values.streamModel, "tinyasr");
  const patch = sanitizePatch({ tinyLanguage: "auto", tinyPlace: "server", vocabulary: "Kenzo" });
  publishDictationSettings({ ...values, ...patch });
  assert.equal(getDictationSettings().previewLanguage, "auto");
  assert.equal(getDictationSettings().fastFinish?.place, "server");
});

test("only TinyASR device and server are selectable, independently of file settings", () => {
  assert.deepEqual(models.map(m => [m.title, m.place]), [["TinyASR", "device"], ["TinyASR", "server"]]);
  for (const engine of ["whisper", "gigaam", "openai", "google", "groq"]) {
    const legacy = mergeSettings({ engine, streamModel: "", livePreview: false, tinyLanguage: "uk" });
    assert.equal(legacy.streamModel, "tinyasr");
    for (const model of models) {
      const next = mergeSettings({ ...legacy, ...sanitizePatch(modelPatch(model)) });
      assert.equal(next.engine, engine);
      assert.equal(next.livePreview, false);
      assert.equal(next.tinyLanguage, "uk");
      publishDictationSettings(next);
      assert.equal(getDictationSettings().fastFinish?.place, model.place);
    }
  }
});

test("tech aliases only match whole abbreviations and are optional", () => {
  publishDictationSettings({ streamModel: "tinyasr" });
  const settings = getDictationSettings().fastFinish!;
  const text = "Би-би, ББ, эл эл эм и ллм. Лом и хобби.";
  assert.equal(formatTerms(text, settings), "BB, BB, LLM и LLM. Лом и хобби.");
  assert.equal(formatTerms("АЛЛМ", settings), "LLM");
  assert.equal(formatTerms(text, { ...settings, terms: false }), text);
});

test("server sends ordered PCM once and flushes the last short frame before finish", async t => {
  const calls: string[] = [];
  const pcm: Buffer[] = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.match(url, /tinyStream$/);
    const input = JSON.parse(init.body);
    calls.push(input.action);
    if (input.pcm) pcm.push(Buffer.from(input.pcm, "base64"));
    return Response.json({ result: { ready: true, text: input.action === "finish" ? "final" : "partial" } });
  });
  const session = tinyStreamSession("auto", "server", () => {});
  session.push(new Int16Array(50000).fill(1));
  session.push(new Int16Array([2]));
  assert.equal(await session.finish(), "final");
  assert.deepEqual(calls, ["start", "push", "push", "finish"]);
  assert.equal(Buffer.concat(pcm).length, 100002);
  assert.equal(Buffer.concat(pcm).readInt16LE(100000), 2);
});

test("every offered language resolves to its verified model and preserves its machine", async () => {
  const { speechPacks, streamLanguages } = await import("../src/speech-packs.ts");
  const { assetsFor } = await import("../src/tiny-decoder.ts");
  assert.equal(new Set(streamLanguages).size, streamLanguages.length);
  assert.equal(speechPacks.length, 37);
  for (const pack of speechPacks) {
    for (const tinyLanguage of Object.keys(pack.names)) {
      const patch = sanitizePatch({ tinyLanguage, tinyWarm: false, tinyHost: "host_a", tinyPlace: "server" });
      assert.equal(patch.tinyLanguage, tinyLanguage);
      assert.equal(patch.tinyWarm, false);
      publishDictationSettings(patch);
      const opts = getDictationSettings().fastFinish!;
      assert.equal(opts.hostId, "host_a");
      assert.deepEqual(assetsFor(opts.language)[1], ["models/" + pack.id + ".tzf.gz", pack.hash]);
    }
  }
  assert.throws(() => assetsFor("../other"));
  assert.equal(mergeSettings({ tinyPlace: "server" }).tinyWarm, true);
});

test("TinyASR accepts only supported language pairs and keeps the selected pack", async () => {
  const { speechPack } = await import("../src/speech-packs.ts");
  for (const tinyLanguage of ["ru,en", "ru,uk", "en,uk"]) {
    const patch = sanitizePatch({ tinyLanguage });
    assert.equal(patch.tinyLanguage, tinyLanguage);
    assert.equal(speechPack(tinyLanguage), speechPack("auto"));
    for (const tinyPlace of ["device", "server"]) {
      publishDictationSettings({ ...mergeSettings(patch), tinyPlace });
      assert.equal(getDictationSettings().fastFinish?.language, tinyLanguage);
    }
  }
  for (const tinyLanguage of ["ru,ru", "ru,fr", "auto,en", "en,", ""]) {
    assert.deepEqual(sanitizePatch({ tinyLanguage }), {});
  }
});

test("Ultra uses a short display name and preserves TinyASR languages", async () => {
  const { modelName, selectStreamModel } = await import("../src/hub.ts");
  const streamModel = "parakeet:tpmaerk/parakeet-ultra-sherpa-onnx-int8";
  assert.equal(modelName(streamModel), "Parakeet Ultra");
  assert.deepEqual(selectStreamModel(streamModel, "ru,en"), { streamModel });
  assert.equal(selectStreamModel("whisper:csukuangfj/sherpa-onnx-whisper-tiny", "ru,en").tinyLanguage, "auto");
});

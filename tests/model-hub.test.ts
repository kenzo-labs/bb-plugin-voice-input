import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeSettings, sanitizePatch } from "../src/settings-store.ts";
import { getDictationSettings, publishDictationSettings } from "../src/frontend/dictation-settings.ts";
import { formatTerms } from "../src/frontend/dictation-settings.ts";
import { modelPatch, models } from "../src/model-hub.ts";
import { tinyStreamSession } from "../src/frontend/tiny-stream.ts";

test("TinyASR stays selected through auto language, history and vocabulary changes", () => {
  const values = mergeSettings({ engine: "whisper", tinyEnabled: true, fastFinish: true, language: "auto", uiLanguage: "ru" });
  assert.equal(values.streamModel, "tinyasr");
  const patch = sanitizePatch({ tinyLanguage: "auto", tinyPlace: "server", vocabulary: "Kenzo" });
  publishDictationSettings({ ...values, ...patch });
  assert.equal(getDictationSettings().previewLanguage, "auto");
  assert.equal(getDictationSettings().fastFinish?.place, "server");
  assert.equal(mergeSettings({engine:"groq",tinyEnabled:true,fastFinish:true}).streamModel, "");
});


test("every model switch selects a single path and preserves the file engine for streams", () => {
  for (const model of models) {
    const patch = sanitizePatch(modelPatch(model.id));
    if (model.kind === "stream") {
      assert.equal(patch.streamModel, model.id);
      assert.equal(patch.engine, undefined);
    } else {
      assert.equal(patch.streamModel, "");
      assert.equal(patch.engine, model.id);
      assert.equal(patch.livePreview, false);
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

import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import {
  getDictationSettings, getDictationSettingsRevision, manualEditingEnabled,
  publishDictationSettings, resetDictationSettings, subscribeDictationSettings,
} from "../src/frontend/dictation-settings.ts";

afterEach(resetDictationSettings);

test("unknown settings do not enable manual editing", () => {
  resetDictationSettings();
  assert.equal(getDictationSettings().ready, false);
  assert.equal(manualEditingEnabled(), false);
});

test("legacy confirmed settings keep automatic editing", () => {
  publishDictationSettings({ aiPassEnabled: true });
  assert.deepEqual(getDictationSettings(), {
    livePreview: false, aiPassEnabled: true, aiPassTrigger: "automatic", aiPassMode: "terms", ready: true,
    showDictationConfirmation: true, showDictationErrors: true,
  });
  assert.equal(manualEditingEnabled(), false);
});

test("manual editing requires explicit enablement", () => {
  {
    publishDictationSettings({ aiPassEnabled: true, aiPassTrigger: "manual" });
    assert.equal(manualEditingEnabled(), true);
    publishDictationSettings({ aiPassEnabled: false, aiPassTrigger: "manual" });
    assert.equal(manualEditingEnabled(), false);
  }
});

test("confirmed publications advance revisions and notify listeners", () => {
  const before = getDictationSettingsRevision();
  let calls = 0;
  const stop = subscribeDictationSettings(() => { calls += 1; });
  publishDictationSettings({});
  stop();
  assert.equal(getDictationSettingsRevision(), before + 1);
  assert.equal(calls, 1);
});

test("fast finish requires opt-in and preserves the user's recognition pipeline", () => {
  const local = {
    fastFinish: true, engine: "whisper", saveRecordings: false, language: "auto", uiLanguage: "ru",
    cleanupFillers: true, cleanupQuotes: false,
  };
  publishDictationSettings(local);
  assert.deepEqual(getDictationSettings().fastFinish, { fillers: true, quotes: false, language: "auto" });
  for (const patch of [
    { livePreview: false }, { fastFinish: false }, { aiPassEnabled: true },
    { vocabulary: "Kenzo" }, { language: "de" }, { saveRecordings: true }, { engine: "openai" },
  ]) {
    publishDictationSettings({ ...local, ...patch });
    assert.equal(getDictationSettings().fastFinish, undefined);
  }
});

test("TinyASR mode and language are independent from the fallback engine", () => {
  const local = { engine: "whisper", language: "de", tinyLanguage: "uk", livePreview: true, saveRecordings: false };
  publishDictationSettings({ ...local, tinyEnabled: true, fastFinish: true });
  assert.equal(getDictationSettings().previewLanguage, "uk");
  assert.equal(getDictationSettings().fastFinish?.language, "uk");
  publishDictationSettings({ ...local, tinyEnabled: true, fastFinish: false });
  assert.equal(getDictationSettings().previewLanguage, "uk");
  assert.equal(getDictationSettings().fastFinish, undefined);
  publishDictationSettings({ ...local, tinyEnabled: false, fastFinish: true });
  assert.equal(getDictationSettings().previewLanguage, undefined);
  assert.equal(getDictationSettings().fastFinish, undefined);
  publishDictationSettings({ ...local, engine: "openai", tinyEnabled: true, fastFinish: true });
  assert.equal(getDictationSettings().previewLanguage, undefined);
  assert.equal(getDictationSettings().livePreview, false);
});

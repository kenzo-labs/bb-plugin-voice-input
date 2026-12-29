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
    livePreview: true, autoCollapse: false, previewLanguage: "auto",
    fastFinish: { fillers: true, quotes: true, language: "auto", place: "device", terms: true, vocabulary: [] },
    aiPassEnabled: true, aiPassTrigger: "automatic", aiPassMode: "terms", ready: true,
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

test("old file engine selections migrate to device dictation", () => {
  for (const engine of ["whisper", "gigaam", "openai"]) {
    publishDictationSettings({ engine, streamModel: "", tinyLanguage: "uk" });
    assert.equal(getDictationSettings().previewLanguage, "uk");
    assert.equal(getDictationSettings().fastFinish?.place, "device");
  }
});

test("TinyASR stays independent from file recognition and display preferences", () => {
  for (const engine of ["whisper", "groq"]) {
    publishDictationSettings({ engine, streamModel: "tinyasr", language: "de", tinyLanguage: "uk",
      livePreview: false, saveRecordings: true, aiPassEnabled: true, vocabulary: "Kenzo" });
    assert.equal(getDictationSettings().livePreview, false);
    assert.equal(getDictationSettings().previewLanguage, "uk");
    assert.equal(getDictationSettings().fastFinish?.language, "uk");
    assert.deepEqual(getDictationSettings().fastFinish?.vocabulary, ["Kenzo"]);
  }
});

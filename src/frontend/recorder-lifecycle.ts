import { mountVoiceInputInterceptor } from "./voice-interceptor.ts";
import { mountComposerFold } from "./composer-fold.ts";
import { globalVoiceSession } from "./global-voice-session.ts";
import { manualImprovement } from "./manual-improvement.ts";
import {
  getDictationGeneration, getDictationSettings, loadDictationSettings,
  resetDictationSettings, subscribeDictationSettings,
} from "./dictation-settings.ts";

export function mountRecorderLifecycle({ signal }: { signal?: AbortSignal } = {}) {
  const controller = new AbortController();
  const disposeInterceptor = mountVoiceInputInterceptor({ signal: controller.signal });
  let disposeFold: (() => void) | undefined;
  const syncFold = () => {
    // BB may focus an empty editor before the first settings response arrives.
    const settings = getDictationSettings();
    let enabled = settings.autoCollapse;
    try {
      const key = "kenzo-voice.autoCollapse";
      if (!settings.ready) enabled = window.localStorage.getItem(key) === "1";
      else if (enabled) window.localStorage.setItem(key, "1");
      else window.localStorage.removeItem(key);
    } catch { /* Storage is optional. Confirmed settings still work. */ }
    if (enabled) {
      disposeFold ??= mountComposerFold(document, globalVoiceSession);
    } else {
      disposeFold?.();
      disposeFold = undefined;
    }
  };
  syncFold();
  let generation = getDictationGeneration();
  let ready = getDictationSettings().ready;
  const unsubscribe = subscribeDictationSettings(() => {
    syncFold();
    const next = getDictationGeneration();
    if (ready && next !== generation) {
      globalVoiceSession.cancelRecording();
      manualImprovement.clearTracking();
    }
    generation = next;
    ready = getDictationSettings().ready;
  });
  void loadDictationSettings(controller.signal);
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    controller.abort();
    signal?.removeEventListener("abort", dispose);
    unsubscribe();
    disposeFold?.();
    disposeInterceptor();
    globalVoiceSession.cancelRecording();
    globalVoiceSession.clearFailedTranscriptions();
    manualImprovement.clearTracking();
    resetDictationSettings();
  };
  if (signal?.aborted) dispose();
  else signal?.addEventListener("abort", dispose, { once: true });
  return dispose;
}

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { manualImprovement } from "./manual-improvement.ts";
import { useComposer } from "@get-bb/plugin-sdk/app";
import { globalVoiceSession } from "./global-voice-session.ts";
import { words } from "./words.ts";

// Never write provisional text into the editor. Its selection, undo stack
// and submit action continue to refer to the user's own draft.
export function LiveTranscript() {
  const composer = useComposer();
  const { preview, state } = useSyncExternalStore(globalVoiceSession.subscribe, globalVoiceSession.getSnapshot);
  if (!preview || state === "idle" || composer.key !== globalVoiceSession.getComposerKey()) return null;

  const tokens = preview.split(/\s+/u);
  const content = (
    <div className="vi-live" role="status" aria-label={words().dictation.livePreview} dir="auto">
      <div>
        {tokens.map((token, index) => (
          <span key={index + ":" + token} data-tail={index >= tokens.length - 3}>
            {index ? " " : ""}{token}
          </span>
        ))}
      </div>
    </div>
  );

  // Render next to the editor, outside ProseMirror's managed subtree.
  // Keep the banner above the composer when a draft already exists.
  const root = manualImprovement.getRootForComposer(composer.key);
  const editor = root?.querySelector<HTMLElement>("[data-promptbox-main] .tiptap");
  if (composer.layout !== "compact" && !composer.draft.text && editor?.parentElement &&
      editor.isConnected && !editor.innerText.trim()) {
    return createPortal(content, editor.parentElement);
  }
  return content;
}

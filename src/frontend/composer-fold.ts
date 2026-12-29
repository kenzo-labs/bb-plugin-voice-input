import type { GlobalVoiceSession } from "./global-voice-session.ts";

type Session = Pick<GlobalVoiceSession, "subscribe"> & { getSnapshot(): { state: string } };
const portal = '[data-promptbox-typeahead-menu], [data-radix-popper-content-wrapper], [role="menu"], [role="listbox"], [role="dialog"]';

// Use BB's own compact layout. Never replace the editor, move focus, or create a second mic.
export function mountComposerFold(doc: Document, session: Session) {
  doc.documentElement.setAttribute("data-vi-fold", "");
  const timers = new Map<Element, ReturnType<typeof setTimeout>>();
  let busy = session.getSnapshot().state !== "idle";
  function clear() {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  }
  function schedule(box: Element, idle: boolean) {
    clearTimeout(timers.get(box));
    timers.delete(box);
    if (busy || box.hasAttribute("data-promptbox-compact")) return;
    timers.set(box, setTimeout(() => {
      timers.delete(box);
      if (busy || !box.isConnected || box.hasAttribute("data-promptbox-compact")) return;
      if (box.contains(doc.activeElement) && (!idle || !doc.activeElement?.closest(".tiptap"))) return;
      if (doc.querySelector(portal) || box.querySelector('#bb-voice-active-bar, [aria-expanded="true"], [data-promptbox-attachment]')) return;
      const editor = box.querySelector('.tiptap[contenteditable="true"]');
      if (!editor?.querySelector(".is-editor-empty") || editor.textContent?.trim()) return;
      const button = box.querySelector<HTMLButtonElement>('button[aria-label="Collapse prompt box"]');
      if (!button || button.disabled) return;
      const { width, height } = button.getBoundingClientRect();
      if (width && height) button.click();
    }, idle ? 60_000 : 200));
  }
  function refresh() {
    doc.querySelectorAll("[data-promptbox]").forEach(box => schedule(box, box.contains(doc.activeElement)));
  }
  function activity(event: Event) {
    if (busy) return;
    const target = event.target as Element | null;
    if (target?.closest?.(portal)) return;
    const box = target?.closest?.("[data-promptbox]");
    if (box) schedule(box, event.type !== "focusout");
    else if (event.type === "pointerdown") refresh();
  }
  const events = ["focusin", "focusout", "pointerdown", "keydown", "input"];
  for (const name of events) doc.addEventListener(name, activity, true);
  const unsubscribe = session.subscribe(() => {
    const next = session.getSnapshot().state !== "idle";
    if (busy === next) return;
    busy = next;
    if (busy) clear();
    else refresh();
  });
  refresh();
  return () => {
    doc.documentElement.removeAttribute("data-vi-fold");
    unsubscribe();
    clear();
    for (const name of events) doc.removeEventListener(name, activity, true);
  };
}

import type { GlobalVoiceSession } from "./global-voice-session.ts";

type Session = Pick<GlobalVoiceSession, "subscribe"> & { getSnapshot(): { state: string } };
const portal = '[data-promptbox-typeahead-menu], [data-radix-popper-content-wrapper], [role="menu"], [role="listbox"], [role="dialog"]';

// Use BB's own compact layout. Never replace the editor, move focus, or create a second mic.
export function mountComposerFold(doc: Document, session: Session) {
  doc.documentElement.setAttribute("data-vi-fold", "");
  const timers = new Map<Element, ReturnType<typeof setTimeout>>();
  const seen = new WeakSet<Element>();
  let busy = session.getSnapshot().state !== "idle";
  function clear() {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  }
  function schedule(box: Element, reason: "initial" | "idle" | "blur") {
    clearTimeout(timers.get(box));
    timers.delete(box);
    if (busy || box.hasAttribute("data-promptbox-compact")) return;
    // On a cold page BB focuses the editor after mounting it. An earlier
    // collapse would immediately reopen. Focus reschedules this with no delay.
    const startupDelay = box.contains(doc.activeElement) ? 0 : 1500;
    timers.set(box, setTimeout(() => {
      timers.delete(box);
      seen.add(box);
      if (busy || !box.isConnected || box.hasAttribute("data-promptbox-compact")) return;
      if (box.contains(doc.activeElement) && (reason === "blur" || !doc.activeElement?.closest(".tiptap"))) return;
      const menuOpen = Array.from(doc.querySelectorAll(portal)).some(el =>
        !el.closest('[inert], [hidden], [aria-hidden="true"], [data-state="closed"]'));
      if (menuOpen || box.querySelector('#bb-voice-active-bar, [aria-expanded="true"], [data-promptbox-attachment]')) return;
      const editor = box.querySelector('.tiptap[contenteditable="true"]');
      if (!editor?.querySelector(".is-editor-empty") || editor.textContent?.trim()) return;
      const button = box.querySelector<HTMLButtonElement>('button[aria-label="Collapse prompt box"]');
      if (!button) {
        box.removeAttribute("data-vi-open");
        return;
      }
      if (button.disabled) return;
      const { width, height } = button.getBoundingClientRect();
      if (width && height) button.click();
    }, reason === "idle" ? 60_000 : reason === "blur" ? 120 : startupDelay));
  }
  function initial(box: Element) {
    if (seen.has(box)) return;
    schedule(box, "initial");
  }
  function refresh() {
    doc.querySelectorAll("[data-promptbox]").forEach(box => schedule(box, box.contains(doc.activeElement) ? "idle" : "blur"));
  }
  function activity(event: Event) {
    if (busy) return;
    const target = event.target as Element | null;
    const box = target?.closest?.("[data-promptbox]");
    if (!box) {
      // Focused editors already get focusout. Only a pending, unfocused
      // editor (e.g. opened with a tap) needs an outside press.
      if (event.type === "pointerdown" && timers.size && !target?.closest?.(portal)) {
        for (const pending of Array.from(timers.keys())) {
          if (pending.hasAttribute("data-vi-interacted") && !pending.contains(doc.activeElement)) schedule(pending, "blur");
        }
      }
      return;
    }
    if (target?.closest?.(portal)) return;
    if (event.type === "vi-composer-mounted" || (event.type === "focusin" && !seen.has(box))) {
      initial(box);
      return;
    }
    // A native collapse click and the autofocus it displaces are still startup.
    // Hand the next expansion to BB before it processes the user's input.
    if (event.type === "pointerdown" || event.type === "keydown" || event.type === "input" ||
        event.type === "compositionstart" || (event.type === "click" && !target?.closest('[aria-label="Collapse prompt box"]'))) {
      if (!box.hasAttribute("data-vi-interacted")) box.setAttribute("data-vi-interacted", "");
    }
    seen.add(box);
    // BB owns the layout in threads. Only the new-chat page lacks a collapse button.
    if (target?.closest("[data-promptbox-input-region]") && !target.closest("button") &&
        !box.querySelector('button[aria-label="Collapse prompt box"]') && box.querySelector("#root-compose-prompt")) {
      const press = event.type === "pointerdown" && (event as PointerEvent).button === 0 && (event as PointerEvent).pointerType !== "touch";
      if (press || event.type === "click" || event.type === "input" || event.type === "compositionstart" ||
          (event.type === "keydown" && !["Shift", "Control", "Alt", "Meta", "Escape"].includes((event as KeyboardEvent).key))) {
        box.setAttribute("data-vi-open", "");
      }
    }
    schedule(box, event.type === "focusout" ? "blur" : "idle");
  }
  const events = ["vi-composer-mounted", "focusin", "focusout", "pointerdown", "click", "keydown", "input", "compositionstart"];
  for (const name of events) doc.addEventListener(name, activity, true);
  const unsubscribe = session.subscribe(() => {
    const next = session.getSnapshot().state !== "idle";
    if (busy === next) return;
    busy = next;
    if (busy) {
      // A recording shortcut can start without a pointer event in the editor.
      doc.querySelector("#root-compose-prompt")?.closest("[data-promptbox]")?.setAttribute("data-vi-interacted", "");
      clear();
    } else refresh();
  });
  doc.querySelectorAll("[data-promptbox]").forEach(initial);
  return () => {
    doc.documentElement.removeAttribute("data-vi-fold");
    doc.querySelectorAll("[data-vi-open]").forEach(box => box.removeAttribute("data-vi-open"));
    doc.querySelectorAll("[data-vi-interacted]").forEach(box => box.removeAttribute("data-vi-interacted"));
    unsubscribe();
    clear();
    for (const name of events) doc.removeEventListener(name, activity, true);
  };
}

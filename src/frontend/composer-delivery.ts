import { wordPaint } from "./word-paint.ts";
import type { PluginComposerApi, ComposerDraftSnapshot } from "@get-bb/plugin-sdk/app";
import {
  findComposerEditor,
  insertIntoDraftText,
  resolveComposerSelection,
  restoreComposerCaretInEditor,
  type ComposerCaretRange,
} from "./composer-insert.ts";
import { manualImprovement, improvementScope } from "./manual-improvement.ts";

export type ComposerDestination = {
  composer: PluginComposerApi;
  key: string;
  scopeKey?: string;
  selection: string;
  draft: string;
  route: string;
  /** Позиция курсора на момент старта записи — используется, если редактор ушёл с экрана. */
  initialCaret?: ComposerCaretRange | null;
  preview?: ComposerPreview;
};

export const currentComposerRoute = () => window.location.pathname + (window.location.search ?? "") + (window.location.hash ?? "");
const draftSignature = (draft: ComposerDraftSnapshot) => JSON.stringify([draft.text, draft.mentions, draft.attachments]);

export function findEditorForComposerKey(composerKey: string): HTMLElement | null {
  const root = manualImprovement.getRootForComposer(composerKey);
  if (root) return findComposerEditor(root);
  if (manualImprovement.getComposers().length > 1) return null;
  if (typeof document !== "undefined" && typeof document.querySelectorAll === "function") {
    if (document.querySelectorAll("[data-promptbox]").length > 1) return null;
  }
  return findComposerEditor();
}

export function captureDestinationFromComposer(composer: PluginComposerApi): ComposerDestination {
  const editor = findEditorForComposerKey(composer.key);
  const resolved = editor ? resolveComposerSelection(composer.draft.text, { editor }) : null;
  return {
    composer,
    key: composer.key,
    scopeKey: improvementScope(composer.scope),
    selection: JSON.stringify(composer.selection),
    draft: draftSignature(composer.draft),
    route: currentComposerRoute(),
    initialCaret: resolved?.explicit ? { from: resolved.from, to: resolved.to } : null,
  };
}

export function captureComposerDestination(target: { kind: string; threadId?: string }): ComposerDestination | null {
  const candidates = manualImprovement.getComposers().filter((composer) => target.kind === "thread"
    ? composer.scope.kind === "thread" && composer.scope.threadId === target.threadId
    : composer.scope.kind === "new-thread");
  if (candidates.length !== 1) return null;
  return captureDestinationFromComposer(candidates[0]!);
}

function planInsertion(before: ComposerDraftSnapshot, text: string, fromOffset: number, toOffset: number, explicit: boolean) {
  const planned = insertIntoDraftText(before.text, text, fromOffset, toOffset, { explicit });
  const splitsMention = before.mentions.some(
    (item) => (item.from < planned.offset && item.to > planned.offset)
      || (item.from < planned.endOffset && item.to > planned.endOffset),
  );
  if (!planned.piece || splitsMention) return null;
  const delta = planned.piece.length - (planned.endOffset - planned.offset);
  const expected = {
    text: planned.text,
    mentions: before.mentions.flatMap((item) => {
      if (item.to <= planned.offset) return [item];
      if (item.from >= planned.endOffset) return [{ ...item, from: item.from + delta, to: item.to + delta }];
      return [];
    }),
    attachments: before.attachments,
  };
  return { planned, expected };
}

// Native BB rich-text decorations, scoped by setTextEffect to the recording field.
type Paint = Record<string, { from: number; to: number }[]>;
let painting: { text: string; ranges: Paint } | null = null;
export const voiceEffects = ["tail", "word0", "word1", "word2", "soft0", "soft1", "soft2"].map(id => ({
  id: "vi-" + id,
  className: "vi-" + id,
  match: (text: string) => painting?.text === text ? painting.ranges[id] ?? [] : [],
}));

export class ComposerPreview {
  readonly original: ComposerDraftSnapshot;
  readonly from: number;
  readonly to: number;
  readonly explicit: boolean;
  private expected: string;
  private previous = "";
  private owner: PluginComposerApi;
  private locked = false;

  private readonly destination: ComposerDestination;

  constructor(destination: ComposerDestination) {
    this.destination = destination;
    this.owner = manualImprovement.getComposerByKey(destination.key) ?? destination.composer;
    this.original = this.owner.draft;
    this.expected = destination.draft;
    this.from = destination.initialCaret?.from ?? this.original.text.length;
    this.to = destination.initialCaret?.to ?? this.from;
    this.explicit = destination.initialCaret != null;
  }

  matches(draft: ComposerDraftSnapshot) {
    return draftSignature(draft) === this.expected;
  }

  show(text: string) {
    if (!text || text === this.previous) return;
    const live = manualImprovement.getComposerByKey(this.destination.key);
    if (!live || !this.matches(live.draft) || currentComposerRoute() !== this.destination.route ||
        JSON.stringify(live.selection) !== this.destination.selection) return;
    const change = planInsertion(this.original, text, this.from, this.to, this.explicit);
    if (!change) return;
    const { expected, planned } = change;
    if (this.owner !== live) {
      this.unlock();
      this.owner = live;
    }
    painting = { text: expected.text, ranges: wordPaint(this.previous, text, planned.contentFrom) };
    if (!this.locked) {
      live.setInputLock(true);
      this.locked = true;
      live.setTextEffect({ className: "vi-speaking" });
    }
    live.replace(draft => this.matches(draft) ? expected : draft);
    this.previous = text;
    this.expected = draftSignature(expected);
    if (this.to === this.original.text.length && typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        if (!this.locked || text !== this.previous) return;
        const editor = findEditorForComposerKey(live.key);
        const scroll = editor?.closest<HTMLElement>("[data-promptbox-editor-scroll]");
        if (scroll) scroll.scrollTop = scroll.scrollHeight;
      });
    }
  }

  unlock() {
    if (!this.locked) return;
    this.locked = false;
    painting = null;
    try { this.owner.setTextEffect(null); }
    finally { this.owner.setInputLock(false); }
  }

  restore() {
    try {
      if (!this.previous) return;
      const live = manualImprovement.getComposerByKey(this.destination.key) ?? this.owner;
      live.replace(draft => this.matches(draft) ? this.original : draft);
    } finally { this.unlock(); }
  }

  get visible() { return this.previous !== ""; }
}

/** Insert through the captured handle; submit only its unchanged, visible draft. */
export async function deliverToComposer(
  destination: ComposerDestination,
  text: string,
  rawText: string,
  options: {
    offset?: number | null;
    endOffset?: number | null;
    explicitOffset?: boolean;
    editor?: HTMLElement | null;
    track: boolean;
    autoSend: boolean;
    isCurrent: () => boolean;
    canAutoSend?: () => boolean;
    timeoutMs?: number;
  },
): Promise<boolean> {
  const { composer, key, selection, route } = destination;
  const resolveLiveComposer = (): PluginComposerApi => {
    const byKey = manualImprovement.getComposerByKey(key);
    if (byKey) return byKey;
    if (destination.scopeKey && destination.scopeKey !== "unsupported") {
      const byScope = manualImprovement.getComposerForScope(destination.scopeKey);
      if (byScope && byScope.key === key) return byScope;
    }
    return composer;
  };
  const selectionUnchanged = () => JSON.stringify(resolveLiveComposer().selection) === selection;
  // Для нового треда смена проекта в selection меняет сам адресат — блокируем вставку.
  // Для существующего треда адресат жёстко зафиксирован ключом; обновление метаданных
  // selection при возврате фокуса окна отменяет только автоотправку, но не теряет текст.
  const current = () => {
    const live = resolveLiveComposer();
    if (!options.isCurrent() || live.key !== key) return false;
    return live.scope.kind === "new-thread" ? selectionUnchanged() : true;
  };
  if (!current()) return false;
  const liveAtStart = resolveLiveComposer();
  const preview = destination.preview;
  const before = preview?.original ?? liveAtStart.draft;
  const fromOffset = preview ? preview.from : options.offset ?? before.text.length;
  const toOffset = preview ? preview.to : options.endOffset ?? fromOffset;
  const explicit = preview ? preview.explicit : options.explicitOffset ?? (options.offset !== undefined && options.offset !== null);
  const change = planInsertion(before, text, fromOffset, toOffset, explicit);
  if (!change) return false;
  const { planned, expected } = change;
  const initialSignature = draftSignature(liveAtStart.draft);
  if (preview && !preview.matches(liveAtStart.draft)) return false;
  const expectedSignature = draftSignature(expected);
  manualImprovement.clear(key);
  liveAtStart.replace((draft) => current() && draftSignature(draft) === initialSignature ? expected : draft);
  const deadline = Date.now() + (options.timeoutMs ?? 1500);
  while (initialSignature !== expectedSignature && current() && draftSignature(resolveLiveComposer().draft) === initialSignature && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  const liveAfter = resolveLiveComposer();
  if (!current() || draftSignature(liveAfter.draft) !== expectedSignature) return false;
  const shouldAutoSend = options.autoSend && draftSignature(before) === destination.draft && selectionUnchanged();
  if (!shouldAutoSend) {
    const editor = options.editor ?? (currentComposerRoute() === route ? findEditorForComposerKey(key) : null);
    if (editor) {
      restoreComposerCaretInEditor(editor, expected.text, planned.caretAfter);
    }
  }
  if (options.track) {
    manualImprovement.remember(
      improvementScope(liveAfter.scope),
      planned.text,
      planned.contentFrom,
      planned.contentFrom + text.trim().length,
      rawText,
    );
    manualImprovement.adopt(liveAfter);
  }
  if (!shouldAutoSend) return true;
  while (current() && selectionUnchanged() && options.canAutoSend?.() !== false && currentComposerRoute() === route && draftSignature(resolveLiveComposer().draft) === expectedSignature) {
    const liveSubmit = manualImprovement.getComposerByKey(key);
    if (!liveSubmit) return true;
    if (!liveSubmit.isSubmitting && !liveSubmit.isSubmittingBlocked) {
      try {
        await liveSubmit.submit();
      } catch {
        // BB reports submission errors and restores its draft. The transcript was already inserted.
      }
      return true;
    }
    if (Date.now() >= deadline) return true;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return true;
}

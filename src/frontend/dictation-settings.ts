import { parseVocabulary } from "../vocabulary.ts";
import { repairTerms } from "../term-repair.ts";
import { tinyModel, type StreamPlace } from "../model-hub.ts";

export type DictationSettings = {
  livePreview: boolean;
  previewLanguage?: string;
  fastFinish?: { fillers: boolean; quotes: boolean; language: string; place: StreamPlace; terms: boolean; vocabulary: string[] };
  aiPassEnabled: boolean;
  aiPassTrigger: "automatic" | "manual";
  aiPassMode: "terms" | "intent";
  showDictationConfirmation: boolean;
  showDictationErrors: boolean;
};

const DEFAULTS: DictationSettings = {
  livePreview: false,
  aiPassEnabled: false, aiPassTrigger: "automatic", aiPassMode: "terms",
  showDictationConfirmation: true,
  showDictationErrors: true,
};
let snapshot = { ...DEFAULTS, ready: false };
let threadContextEnabledFlag = false;
let contextDraftEnabledFlag = true;
let revision = 0;
let generation = 0;
let loadRequest = 0;
let editorSignature = "";
const listeners = new Set<() => void>();

export const getDictationSettings = () => snapshot;
// Контекст треда работает только в редактуре по замыслу: строгий режим терминов его не использует.
export const isAiPassThreadContextEnabled = () =>
  snapshot.ready && snapshot.aiPassEnabled && snapshot.aiPassMode === "intent" && threadContextEnabledFlag;
export const isAiPassContextDraftEnabled = () => isAiPassThreadContextEnabled() && contextDraftEnabledFlag;
export const getDictationSettingsRevision = () => revision;
export const getDictationGeneration = () => generation;
export function subscribeDictationSettings(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function tinyOptions(settings: Record<string, unknown>) {
  const local = settings.engine === "whisper" || settings.engine === "gigaam";
  const active = settings.streamModel === tinyModel.id;
  const code = settings.tinyLanguage;
  const language = code === "ru" || code === "en" || code === "uk" ? code : "auto";
  const place: StreamPlace = settings.tinyPlace === "server" ? "server" : "device";
  return { local, active, language, place };
}

export function formatTerms(text: string, options: NonNullable<DictationSettings["fastFinish"]>) {
  if (options.terms) {
    text = text.replace(/(?<![\p{L}\p{N}])(?:бб|би[- ]?би|b[- ]?b)(?![\p{L}\p{N}])/giu, "BB")
      .replace(/(?<![\p{L}\p{N}])(?:[аэе]?ллм|(?:[эе]л[ь]?[- ]?){2}[эе]м|l[- ]?l[- ]?m)(?![\p{L}\p{N}])/giu, "LLM");
  }
  return options.vocabulary.length ? repairTerms(text, options.vocabulary) : text;
}

/** Publish only settings confirmed by the server, not optimistic form edits. */
export function publishDictationSettings(settings: Record<string, unknown>) {
  revision += 1;
  const signature = JSON.stringify([
    settings.aiPassBaseUrl,
    settings.aiPassModel,
    settings.aiPassPrompt,
    settings.aiPassThreadContext,
    settings.aiPassContextMessages,
    settings.aiPassContextDraft,
  ]);
  const editorChanged = signature !== editorSignature;
  editorSignature = signature;
  const nextThreadContext = settings.aiPassThreadContext === true;
  const nextContextDraft = settings.aiPassContextDraft !== false;
  const { active, language, place } = tinyOptions(settings);
  const next = {
    ...(active ? { fastFinish: {
      fillers: settings.cleanupFillers !== false,
      quotes: settings.cleanupQuotes !== false,
      language, place, terms: settings.tinyTerms !== false,
      vocabulary: settings.vocabularyRepair === false ? [] : parseVocabulary(String(settings.vocabulary ?? "")),
    } } : {}),
    ...(active ? { previewLanguage: language } : {}),
    livePreview: settings.livePreview !== false && (active || settings.engine === "whisper" || settings.engine === "gigaam"),
    aiPassEnabled: settings.aiPassEnabled === true,
    aiPassTrigger: settings.aiPassTrigger === "manual" ? "manual" : "automatic",
    aiPassMode: settings.aiPassMode === "intent" ? "intent" : "terms",
    showDictationConfirmation: settings.showDictationConfirmation !== false,
    showDictationErrors: settings.showDictationErrors !== false,
    ready: true,
  } as const;
  if (editorChanged || next.aiPassEnabled !== snapshot.aiPassEnabled
    || next.aiPassTrigger !== snapshot.aiPassTrigger || next.aiPassMode !== snapshot.aiPassMode
    || nextThreadContext !== threadContextEnabledFlag
    || nextContextDraft !== contextDraftEnabledFlag) generation += 1;
  threadContextEnabledFlag = nextThreadContext;
  contextDraftEnabledFlag = nextContextDraft;
  snapshot = next;
  for (const listener of listeners) listener();
}

export function manualEditingEnabled() {
  return snapshot.ready && snapshot.aiPassEnabled && snapshot.aiPassTrigger === "manual";
}

export function resetDictationSettings() {
  revision += 1;
  generation += 1;
  threadContextEnabledFlag = false;
  contextDraftEnabledFlag = true;
  snapshot = { ...DEFAULTS, ready: false };
  for (const listener of listeners) listener();
}

export async function loadDictationSettings(signal?: AbortSignal) {
  const started = revision;
  const request = ++loadRequest;
  try {
    const response = await fetch("/api/v1/plugins/kenzo-voice/rpc/recorderSettings", {
      method: "POST", headers: { "content-type": "application/json" }, body: "null", signal,
    });
    if (!response.ok) return;
    const raw = await response.json();
    const state = raw?.result ?? raw;
    if (!signal?.aborted && revision === started && request === loadRequest && state?.settings) publishDictationSettings(state.settings);
  } catch {}
}

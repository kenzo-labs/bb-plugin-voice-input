import "./app.css";
import { voiceEffects } from "./src/frontend/composer-delivery";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { definePluginApp, UrlLink, useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { rpcContract } from "./server";
import { dictionary, LANGUAGE_NAMES, UI_LANGUAGES, type Dictionary } from "./src/i18n/index";
import { dictationBehaviorFromSettings, publishDictationBehavior } from "./src/frontend/dictation-behavior";
import { models, modelPatch, type StreamPlace } from "./src/model-hub";
import { startTinyPreview, tinyModelCached } from "./src/frontend/tiny-preview";
import { publishDictationSettings, tinyOptions } from "./src/frontend/dictation-settings";
import { ImprovementAction, ImprovementBanner, improveDictation } from "./src/frontend/improvement-actions";
import { VoiceErrorBanner } from "./src/modules/dictation/ui/voice-error-banner";
import { mountRecorderLifecycle } from "./src/frontend/recorder-lifecycle";
import { frontendLanguage, setFrontendLanguage, subscribeFrontendLanguage, words } from "./src/frontend/words";
import {
  HOTKEY_PRESETS,
  WINDOWS_HOTKEY_PRESETS,
  configFromKeyboardEvent,
  detectHotkeyPlatform,
  formatHotkey,
  hotkeyFromSettings,
  hotkeySelectValue,
  hotkeyToSettings,
  publishHotkeyConfig,
  type HotkeyPlatform,
  type VoiceHotkeyConfig,
} from "./src/frontend/hotkey";

type SettingsValues = Record<string, string | number | boolean>;
function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="vi-row flex flex-col gap-1">
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm">{label}</span>
        <div className="shrink-0">{children}</div>
      </div>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="vi-toggle">
      <Checkbox checked={checked} onCheckedChange={(next) => onChange(next === true)} />
      <span className="flex flex-col gap-0.5">
        <span className="text-sm leading-tight">{label}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

function Select({
  value,
  options,
  onChange,
  className,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (next: string) => void;
  className?: string;
}) {
  return (
    <select
      className={`h-8 rounded-md border bg-background px-2 text-sm ${className ?? ""}`.trim()}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

function HotkeySettings({
  t,
  config,
  onChange,
  presets,
  platform,
  title,
  hint,
  note,
}: {
  t: Dictionary;
  config: VoiceHotkeyConfig;
  onChange: (next: VoiceHotkeyConfig) => void;
  presets: { id: string; config: VoiceHotkeyConfig }[];
  platform: HotkeyPlatform;
  title: string;
  hint: string;
  note?: string;
}) {
  const [listening, setListening] = useState(false);

  useEffect(() => {
    if (!listening) {
      delete document.documentElement.dataset.bbVoiceHotkeyCapture;
      return;
    }
    document.documentElement.dataset.bbVoiceHotkeyCapture = "1";
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setListening(false);
        return;
      }
      if (event.code === "Tab") return;
      onChange(configFromKeyboardEvent(event));
      setListening(false);
    };
    window.addEventListener("keydown", onKey, true);
    const timer = window.setTimeout(() => setListening(false), 8000);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.clearTimeout(timer);
      delete document.documentElement.dataset.bbVoiceHotkeyCapture;
    };
  }, [listening, onChange]);

  const presetLabel = (id: string) => {
    if (id === "altRight") return t.dictation.hotkeyPresetAltRight;
    if (id === "altLeft") return t.dictation.hotkeyPresetAltLeft;
    if (id === "metaRight") return t.dictation.hotkeyPresetMetaRight;
    if (id === "metaLeft") return t.dictation.hotkeyPresetMetaLeft;
    if (id === "ctrl") return t.dictation.hotkeyPresetCtrl;
    if (id === "winCtrlRight") return t.dictation.hotkeyPresetWinCtrlRight;
    if (id === "winCtrlLeft") return t.dictation.hotkeyPresetWinCtrlLeft;
    if (id === "winAltRight") return t.dictation.hotkeyPresetWinAltRight;
    if (id === "winAltLeft") return t.dictation.hotkeyPresetWinAltLeft;
    if (id === "winCapsLock") return t.dictation.hotkeyPresetWinCapsLock;
    if (id === "winF8") return t.dictation.hotkeyPresetWinF8;
    return t.dictation.hotkeyPresetCustom;
  };

  const selectValue = hotkeySelectValue(config, presets, platform);
  const options = [
    ...presets.map((preset) => ({ value: preset.id, label: presetLabel(preset.id) })),
    ...(selectValue === "custom"
      ? [{ value: "custom", label: `${t.dictation.hotkeyPresetCustom}: ${formatHotkey(config, platform)}` }]
      : []),
    { value: "off", label: t.dictation.hotkeyClear },
  ];

  return (
    <div className="vi-shortcut flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">{title}</span>
        <Select
          className="min-w-[14rem]"
          value={selectValue}
          options={options}
          onChange={(next) => {
            if (next === "off") {
              onChange({ ...config, enabled: false, code: "" });
              return;
            }
            if (next === "custom") return;
            const preset = presets.find((item) => item.id === next);
            if (preset) onChange(preset.config);
          }}
        />
      </div>
      <span className="text-xs text-muted-foreground">{hint}</span>
      {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
      <div>
        <Button size="sm" variant={listening ? "default" : "outline"} onClick={() => setListening((open) => !open)}>
          {listening ? t.dictation.hotkeyListening : t.dictation.hotkeyListen}
        </Button>
      </div>
    </div>
  );
}

function ModelStatus({ place, t }: { place: StreamPlace; t: Dictionary }) {
  const rpc = useRpc<typeof rpcContract>();
  const [model, setModel] = useState<"checking" | "ready" | "missing" | "loading" | "error">("checking");
  useEffect(() => {
    let disposed = false;
    let worker: Worker | undefined;
    const finish = (ready: boolean) => {
      worker?.terminate();
      if (!disposed) setModel(ready ? "ready" : "error");
    };
    if (place === "server" && (model === "checking" || model === "loading")) {
      void rpc.call("tinyStream", { action: model === "checking" ? "status" : "install" })
        .then(({ ready }) => { if (!disposed) setModel(ready ? "ready" : "missing"); })
        .catch(() => finish(false));
    } else if (model === "checking") {
      void tinyModelCached().then(cached => {
        if (!disposed) setModel(cached ? "ready" : "missing");
      }).catch(() => finish(false));
    } else if (model === "loading") {
      try {
        worker = startTinyPreview("auto", () => finish(true), () => {}, () => finish(false));
      } catch { finish(false); }
    }
    return () => { disposed = true; worker?.terminate(); };
  }, [model, place, rpc]);

  return (
    <span className="vi-readiness" data-ready={model === "ready"} aria-live="polite">
      {model === "missing" || model === "error" ? (
        <button type="button" onClick={() => setModel("loading")}>
          {model === "error" ? t.voice.errorRetry : t.voice.errorDownload + " · 40 MB"}
        </button>
      ) : model === "ready" ? t.status.ready : t.status.loading}
    </span>
  );
}

function TinySettings({ t, values, save }: {
  t: Dictionary;
  values: SettingsValues;
  save: (patch: SettingsValues) => Promise<void>;
}) {
  const { model, language } = tinyOptions(values);
  const labels = { auto: t.general.languageAuto, ru: "Русский", en: "English", uk: "Українська" };
  return (
    <>
      <fieldset className="vi-models">
        <legend>{t.tiny.engine}</legend>
        {models.map(item => (
          <div className="vi-model" key={item.id + item.place}>
            <label>
              <input type="radio" name="vi-dictation-model" value={item.id + "-" + item.place}
                checked={item === model} onChange={() => void save(modelPatch(item))} />
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {item.place === "server" ? (
                  <><rect x="3" y="3" width="18" height="7" rx="2" /><rect x="3" y="14" width="18" height="7" rx="2" />
                    <path d="M7 6.5h1M7 17.5h1" /></>
                ) : (
                  <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M9 21h6m-3-4v4" /></>
                )}
              </svg>
              <span>{item.title}<small>{t.tiny[item.place]}</small></span>
            </label>
            <ModelStatus place={item.place} t={t} />
          </div>
        ))}
      </fieldset>
      <label className="vi-tiny-language">
        {t.general.speechLanguage}
        <Select value={language} onChange={tinyLanguage => void save({ tinyLanguage })}
          options={model.languages.map(value => ({ value, label: labels[value] }))} />
      </label>
      <Toggle label={t.dictation.livePreview} checked={values.livePreview !== false}
        onChange={livePreview => void save({ livePreview })} />
      <Toggle label={t.tiny.terms} hint={t.tiny.examples} checked={values.tinyTerms !== false}
        onChange={tinyTerms => void save({ tinyTerms })} />
    </>
  );
}

function VoiceInputSettings() {
  const rpc = useRpc<typeof rpcContract>();
  const language = useSyncExternalStore(subscribeFrontendLanguage, frontendLanguage);
  const [state, setState] = useState<{ settings: SettingsValues } | null>(null);
  const [vocabularyDraft, setVocabularyDraft] = useState<string | null>(null);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const pendingSaves = useRef(0);
  const settingsRevision = useRef(0);
  const refreshRequest = useRef(0);

  const refresh = useCallback(async () => {
    if (pendingSaves.current > 0) return;
    const revision = settingsRevision.current;
    const request = ++refreshRequest.current;
    try {
      const next = await rpc.call("recorderSettings", null);
      if (pendingSaves.current === 0 && revision === settingsRevision.current && request === refreshRequest.current) {
        setState(next);
        publishDictationSettings(next.settings);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  }, [rpc]);

  useEffect(() => {
    if (typeof state?.settings.uiLanguage === "string") setFrontendLanguage(state.settings.uiLanguage);
  }, [state?.settings.uiLanguage]);

  useEffect(() => {
    if (state?.settings) {
      publishHotkeyConfig(hotkeyFromSettings(state.settings));
      publishDictationBehavior(dictationBehaviorFromSettings(state.settings));
    }
  }, [state?.settings]);

  useEffect(() => { void refresh(); }, [refresh]);
  useRealtime("state-changed", () => { void refresh(); });

  const save = async (patch: SettingsValues) => {
    pendingSaves.current += 1;
    settingsRevision.current += 1;
    setState((previous) =>
      previous ? { ...previous, settings: { ...previous.settings, ...patch } } : previous,
    );
    const saving = saveQueue.current.then(() => rpc.call("updateSettings", patch));
    saveQueue.current = saving.catch(() => {});
    try {
      await saving;
      if (
        "autoSend" in patch ||
        "silenceStopSeconds" in patch ||
        "sendOnEnterDuringTranscription" in patch ||
        "holdSpace" in patch ||
        "holdSpaceAnywhere" in patch ||
        "spaceHoldDelayMs" in patch ||
        "spaceEnterSend" in patch
      ) {
        publishDictationBehavior(dictationBehaviorFromSettings({ ...(state?.settings ?? {}), ...patch }));
      }
      if (
        "hotkeyEnabled" in patch ||
        "hotkeyCode" in patch ||
        "hotkeyAlt" in patch ||
        "hotkeyCtrl" in patch ||
        "hotkeyShift" in patch ||
        "hotkeyMeta" in patch ||
        "hotkeyWinEnabled" in patch ||
        "hotkeyWinCode" in patch ||
        "hotkeyWinAlt" in patch ||
        "hotkeyWinCtrl" in patch ||
        "hotkeyWinShift" in patch ||
        "hotkeyWinMeta" in patch
      ) {
        publishHotkeyConfig(hotkeyFromSettings({ ...(state?.settings ?? {}), ...patch }));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      pendingSaves.current -= 1;
      if (pendingSaves.current === 0) await refresh();
    }
  };

  if (!state) {
    return <p className="text-sm text-muted-foreground">{words().status.loading}</p>;
  }

  const values = state.settings;
  const platform = detectHotkeyPlatform();
  const windows = platform === "windows";
  const t = dictionary(language);
  const vocabulary = vocabularyDraft ?? String(values.vocabulary ?? "");
  return (
    <div className="vi-settings flex flex-col gap-4" lang={language} translate="no" data-bb-ru-skip="">
      <TinySettings t={t} values={values} save={save} />

      <div className="vi-extras">
        <details>
          <summary>{t.tiny.controls}</summary>
          <HotkeySettings
            t={t}
            config={hotkeyFromSettings(values, platform)}
            onChange={(next) => void save(hotkeyToSettings(next, platform))}
            presets={windows ? WINDOWS_HOTKEY_PRESETS : HOTKEY_PRESETS}
            platform={platform}
            title={windows ? t.dictation.hotkeyWindows : t.dictation.hotkey}
            hint={windows ? t.dictation.hotkeyWindowsHint : t.dictation.hotkeyHint}
          />
          <Toggle
            label={t.dictation.enterDuringTranscription}
            hint={t.dictation.enterDuringTranscriptionHint}
            checked={values.sendOnEnterDuringTranscription === true}
            onChange={(next) => void save({ sendOnEnterDuringTranscription: next })}
          />
          <Toggle
            label={t.dictation.holdSpace}
            hint={t.dictation.holdSpaceHint}
            checked={values.holdSpace === true}
            onChange={(next) => void save({ holdSpace: next })}
          />
          {values.holdSpace === true && (
            <div className="flex flex-col gap-2.5 rounded-lg border p-3">
              <Toggle
                label={t.dictation.holdSpaceAnywhere}
                hint={t.dictation.holdSpaceAnywhereHint}
                checked={values.holdSpaceAnywhere === true}
                onChange={(next) => void save({ holdSpaceAnywhere: next })}
              />
              <Row label={t.dictation.spaceHoldDelay} hint={t.dictation.spaceHoldDelayHint}>
                <Select
                  value={String(values.spaceHoldDelayMs ?? 300)}
                  // Значение, заданное через CLI вне пресетов, тоже показываем.
                  options={[...new Set(["200", "250", "300", "400", "500", String(values.spaceHoldDelayMs ?? 300)])]
                    .sort((a, b) => Number(a) - Number(b))
                    .map((ms) => ({
                    value: ms,
                    label: t.dictation.spaceHoldDelayMs(Number(ms)),
                  }))}
                  onChange={(next) => void save({ spaceHoldDelayMs: Number(next) })}
                />
              </Row>
              <Toggle
                label={t.dictation.spaceEnterSend}
                hint={t.dictation.spaceEnterSendHint}
                checked={values.spaceEnterSend === true}
                onChange={(next) => void save({ spaceEnterSend: next })}
              />
            </div>
          )}
          <Toggle
            label={t.dictation.autoSend}
            hint={t.tiny.sendHint}
            checked={values.autoSend === true}
            onChange={(next) => void save({ autoSend: next })}
          />
          <Row label={t.dictation.silenceStop} hint={t.dictation.silenceStopHint}>
            <Select
              value={String(values.silenceStopSeconds ?? 0)}
              options={[
                { value: "0", label: t.dictation.silenceStopOff },
                ...["1", "1.5", "2", "2.5", "3", "5"].map((seconds) => ({
                  value: seconds,
                  label: t.dictation.silenceStopSeconds(Number(seconds)),
                })),
              ]}
              onChange={(next) => void save({ silenceStopSeconds: Number(next) })}
            />
          </Row>
        </details>
        <details>
          <summary>{t.tiny.text}</summary>
          <textarea
            className="min-h-24 w-full rounded-md border bg-background p-2 text-sm"
            value={vocabulary}
            onChange={(event) => setVocabularyDraft(event.target.value)}
            onBlur={() => {
              if (vocabularyDraft !== null && vocabularyDraft !== values.vocabulary) {
                void save({ vocabulary: vocabularyDraft });
              }
              setVocabularyDraft(null);
            }}
            aria-label={t.tabs.vocabulary} placeholder="BB, LLM, Kenzo Labs"
          />
          <span className="text-xs text-muted-foreground">
            {t.tiny.vocabularyHint}
          </span>
          <Toggle
            label={t.vocabulary.repair}
            checked={values.vocabularyRepair === true}
            onChange={(next) => void save({ vocabularyRepair: next })}
          />
          <Toggle
            label={t.dictation.fillers}
            hint={t.dictation.fillersHint}
            checked={values.cleanupFillers === true}
            onChange={(next) => void save({ cleanupFillers: next })}
          />
          <Toggle
            label={t.dictation.quotes}
            hint={t.dictation.quotesHint}
            checked={values.cleanupQuotes === true}
            onChange={(next) => void save({ cleanupQuotes: next })}
          />
        </details>
        <details>
          <summary>{t.tiny.interface}</summary>
          <label className="vi-tiny-language">
            <span className="text-xs text-muted-foreground">{t.language.label}</span>
            <Select
              value={String(values.uiLanguage ?? "auto")}
              options={[
                { value: "auto", label: t.language.auto },
                ...UI_LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] })),
              ]}
              onChange={(next) => void save({ uiLanguage: next })}
            />
          </label>
          <Toggle
            label={t.dictation.showDictationConfirmation}
            checked={values.showDictationConfirmation !== false}
            onChange={(next) => void save({ showDictationConfirmation: next })}
          />
          <Toggle
            label={t.dictation.showDictationErrors}
            checked={values.showDictationErrors !== false}
            onChange={(next) => void save({ showDictationErrors: next })}
          />
          <div className="mt-2 flex flex-col gap-1 border-t pt-3 text-xs text-muted-foreground">
            <span>{t.credits.borrowed}</span>
            <span>
              {t.credits.authorship}{" "}
              <UrlLink href="https://voica.ru/">{t.credits.website}</UrlLink>
              {" · "}
              <UrlLink href="https://github.com/Inhum/voica">{t.credits.source}</UrlLink>
              {" · "}
              <UrlLink href="https://github.com/Inhum">{t.credits.author}</UrlLink>
            </span>
          </div>
        </details>
      </div>
    </div>
  );
}

export default definePluginApp((app) => {
  app.composer.customize({
    id: "dictation-improvement",
    scopes: ["thread", "new-thread"],
    actions: [{ id: "improve-dictation", component: ImprovementAction }],
    banners: [
      { id: "improvement-result", chrome: "bare", component: ImprovementBanner },
      { id: "voice-error-recovery", chrome: "bare", component: VoiceErrorBanner },
    ],
    richText: { effects: voiceEffects },
  });
  app.composer.experimental_registerCommand({
    id: "improve-dictation", title: words().improvement.command,
    defaultShortcut: { key: "u", mod: true, shift: true }, run: ({ composer }) => improveDictation(composer),
  });
  app.slots.settingsSection({
    id: "voice-input",
    component: VoiceInputSettings,
  });

  app.contentScripts.register({
    id: "voice-input-lifecycle",
    mount: mountRecorderLifecycle,
  });
});

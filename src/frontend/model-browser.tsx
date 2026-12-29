import React, { useEffect, useRef, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../server";
import type { Dictionary } from "../i18n/index";
import { benchmarkUrl, layout, modelName, repoInput, type Entry, type hubAction, type hubCatalog } from "../hub";
import { frontendLanguage } from "./words";
import { speechPack } from "../speech-packs";

type Library = typeof hubAction.output._output;
type Catalog = typeof hubCatalog.output._output;
const formatSize = (bytes: number) => bytes >= 1e9 ? (bytes / 1e9).toFixed(2) + " GB" : Math.ceil(bytes / 1e6) + " MB";

function base64(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function ModelBrowser({ active, language, device, hostId, t, choose }: {
  active: string; language: string; device: boolean; hostId?: string; t: Dictionary; choose: (id: string) => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const h = t.hub;
  const [tab, setTab] = useState<"catalog" | "mine" | "add">("catalog");
  const [data, setData] = useState<Catalog>();
  const [library, setLibrary] = useState<Library>();
  const [query, setQuery] = useState("");
  const [link, setLink] = useState("");
  const [candidate, setCandidate] = useState<Entry>();
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [locale, setLocale] = useState(language === "auto" ? frontendLanguage() : language.split("-")[0]);
  const files = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const labels = new Intl.DisplayNames([frontendLanguage()], { type: "language" });
  const languages = Object.keys(data?.scores?.tinyasr?.errors ?? {}).sort((a,b) =>
    labels.of(a)!.localeCompare(labels.of(b)!, frontendLanguage()));
  const current = languages.includes(locale) ? locale : languages.includes("en") ? "en" : languages[0] ?? "en";
  async function refresh(force = false) {
    setLoading(true);
    setError("");
    try { setData(await rpc.call("hubCatalog", { refresh: force })); }
    catch { setError(h.failed); }
    finally { setLoading(false); }
  }
  async function machine(input: typeof hubAction.input._input = {}) {
    const result = await rpc.call("hubAction", { ...(hostId ? { hostId } : {}), ...input });
    setLibrary(result);
    return result;
  }
  useEffect(() => {
    alive.current = true;
    void refresh();
    if (!device) void machine().catch(() => setError(t.tiny.offline));
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    if (!library?.busy || saving) return;
    const timer = setTimeout(() => void machine().catch(() => setError(t.tiny.offline)), 1500);
    return () => clearTimeout(timer);
  }, [library, saving]);
  async function submit(run: () => Promise<unknown>) {
    setSaving(true);
    setError("");
    try { await run(); }
    catch { setError(h.invalid); }
    finally { setSaving(false); }
  }
  async function upload(selected: File[]) {
    const key = crypto.randomUUID();
    const names = selected.map(f => f.name);
    const kind = names.includes("joiner.int8.onnx") ? "parakeet" : "whisper";
    const ordered = layout(kind, names).files.map(name => selected.find(f => f.name === name)!);
    const files = ordered.map(({ name, size }) => ({ name, size }));
    let offset = 0;
    for (const file of ordered) {
      for (let start = 0; start < file.size; start += 480000) {
        if (!alive.current) return;
        const chunk = file.slice(start, start + 480000);
        await machine({ upload: { files, key, offset, data: await base64(chunk) } });
        offset += chunk.size;
      }
    }
    setTab("mine");
  }
  const installed = new Map(library?.models.map(m => [m.id, m]));
  const list = new Map(installed);
  if (tab === "catalog") for (const m of data?.models ?? []) list.set(m.id, m);
  const ids = tab === "add" ? (candidate ? [candidate.id] : []) : ["tinyasr", ...list.keys()];
  const score = (id: string) => data?.scores?.[id]?.errors[current];
  const shown = ids.filter(id => tab !== "catalog" || (modelName(id) + " " + id).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b) => (score(a) ?? Infinity) - (score(b) ?? Infinity));
  const locked = !library || !!library.busy || saving;
  const packSize = speechPack(language).bytes + 6700850;
  return <section className="vi-hub" aria-label="Model Hub">
    <div className="vi-hub-tabs">
      {(["catalog", "mine", "add"] as const).map(key =>
        <button type="button" key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setError(""); }}>
          {key === "add" ? "+ " : ""}{h[key]}
        </button>)}
      <button type="button" title={h.refresh} aria-label={h.refresh} disabled={loading} onClick={() => void refresh(true)}>↻</button>
    </div>
    {device && <p>{h.target}</p>}
    {tab === "catalog" && <div className="vi-filters">
      <input type="search" aria-label={h.search} placeholder={h.search} value={query} onChange={e => setQuery(e.target.value)} />
      {languages.length > 0 && <select title={h.compare} aria-label={h.compare} value={current} onChange={e => setLocale(e.target.value)}>
        {languages.map(key => <option value={key} key={key}>{labels.of(key)}</option>)}
      </select>}
    </div>}
    {tab === "add" && <>
      <p>{h.local}</p>
      <div className="vi-filters">
        <input aria-label="Hugging Face" placeholder="https://huggingface.co/…" value={link}
          onChange={e => { setLink(e.target.value); setCandidate(undefined); }} disabled={saving} />
        <button type="button" disabled={!link || saving} onClick={() => void submit(async () => {
          const repo = repoInput(link);
          if (!repo) throw new Error();
          setCandidate((await rpc.call("hubCatalog", { repo })).models[0]);
        })}>{h.check}</button>
      </div>
      <p>{h.select}</p>
      <input hidden ref={files} type="file" multiple accept=".onnx,.txt,.weights" onChange={e => {
        const selected = Array.from(e.target.files ?? []);
        e.target.value = "";
        if (selected.length) void submit(() => upload(selected));
      }} />
      <button type="button" className="vi-hub-action" disabled={locked} onClick={() => files.current?.click()}>{h.files}</button>
    </>}
    {(loading || (saving && !library?.busy)) && <p role="status">{t.status.loading}</p>}
    {!!data?.benchmarkTime && tab !== "add" && <p className="vi-comparison">
      <a target="_blank" rel="noreferrer" href={benchmarkUrl}>FLEURS · {current.toUpperCase()} ↗</a>
      <span>{h.quality} ↓　{h.speed} · M5 Pro</span>
    </p>}
    {library?.busy && <p role="status">{modelName(library.busy)} · {library.progress ? library.progress + "%" : t.status.loading}
      <progress value={library.progress || undefined} max={100} /></p>}
    {(error || data?.stale || library?.error) && <p role="alert">{error || (library?.error
      ? modelName(library.failed) + " · " + (library.error === "runtime" ? h.runtime : library.error === "format" ? h.invalid : t.tiny.failed)
      : h.failed)}</p>}
    {shown.length === 0 && tab !== "add" && !loading && <p>{h.empty}</p>}
    {shown.slice(0, expanded ? undefined : 7).map(id => {
      const tiny = id === "tinyasr";
      const item = tab === "add" ? candidate : list.get(id);
      const ready = tiny || installed.has(id);
      const update = ready && item && installed.get(id)?.sha !== item.sha;
      const stats = data?.scores?.[id];
      const ms = library?.times[id];
      const repo = id.split(":")[1];
      const name = modelName(id);
      const label = stats?.cer.includes(current) ? "CER" : "WER";
      return <div key={id} className="vi-hub-row">
        <div>
          {repo && !repo.startsWith("local/") ? <a href={"https://huggingface.co/" + repo} target="_blank" rel="noreferrer" title={repo}>{name}</a> : <strong>{name}</strong>}
          <small>{formatSize(item?.bytes ?? packSize)}
            {score(id) != null && <> · {label} {score(id)}%</>}
            {stats?.speed && <> · {stats.speed}×</>}
          </small>
          {ms != null && <small>{h.wait} · {ms} ms</small>}
        </div>
        <div className="vi-hub-buttons">
          {active === id ? <span>✓ {h.active}</span> : ready &&
            <button type="button" className="vi-hub-action" onClick={() => choose(id)}>{h.use}</button>}
          {item && (!ready || update) && <button type="button" className="vi-hub-action" disabled={locked}
            onClick={() => void submit(() => machine({ install: item }))}>{update ? h.refresh : t.tiny.install}</button>}
        </div>
      </div>;
    })}
    {shown.length > 7 && !expanded && <button type="button" className="vi-hub-action" onClick={() => setExpanded(true)}>{h.more} ({shown.length})</button>}
    {tab !== "add" && <footer>
      {data?.benchmarkTime ? <p>{h.hint}</p> : null}
      {!!data?.time && <p>Hugging Face · {h.updated} {new Date(data.time).toLocaleString(frontendLanguage(), { dateStyle: "short", timeStyle: "short" })}</p>}
    </footer>}
  </section>;
}

import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, mkdir, open, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { z } from "zod";
import { EMBEDDED_ASSETS } from "./embedded-assets.generated.ts";
import { entry, layout, type Entry, type hubAction } from "./hub.ts";
import { inspectModel } from "./hub-catalog.ts";

const python = process.platform === "win32" ? "python" : "python3";
const run = promisify(execFile);
const digest = (id: string) => createHash("sha256").update(id).digest("hex");
const pip = "https://files.pythonhosted.org/packages/44/3c/d717024885424591d5376220b5e836c2d5293ce2011523c9de23ff7bf068/pip-25.3-py3-none-any.whl";

async function setup(dir: string, signal: AbortSignal) {
  const root = join(dir, "sherpa-2.0.4");
  if (existsSync(root)) return;
  const temp = root + "-" + randomUUID();
  await mkdir(temp, { recursive: true });
  try {
    const wheel = join(temp, "pip.whl");
    const bytes = Buffer.from(await (await fetch(pip, { signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]) })).arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== "9655943313a94722b7774661c21049070f6bbb0a1516bf02f7c8d5d9201514cd") throw new Error("pip");
    await writeFile(wheel, bytes);
    const bootstrap = 'import sys,runpy;sys.path.insert(0,sys.argv.pop(1));runpy.run_module("pip",run_name="__main__")';
    await run(python, ["-I", "-c", bootstrap, wheel, "install", "--isolated", "--no-input", "--disable-pip-version-check",
      "--target", join(temp, "lib"), "--only-binary=:all:", "sherpa-onnx==2.0.4", "numpy==2.4.2"], { timeout: 240000, signal });
    await rename(join(temp, "lib"), root);
  } finally { await rm(temp, { recursive: true, force: true }); }
}

export function decoderCommand(dir: string, model: Entry, language: string, folder?: string) {
  const lib = join(dir, "sherpa-2.0.4");
  const path = folder ?? join(dir, digest(model.id), model.sha);
  const forced = /\.en$|whisper-distil-|parakeet-tdt-0.6b-v2-/.test(model.id) ? "en" : language;
  return { python, args: ["-I", "-u", "-c", EMBEDDED_ASSETS["hub.py"], lib, path, model.id.split(":")[0], forced] };
}

export function hubRuntime(root: string, changed: (id: string) => void) {
  const dir = join(root, "hub");
  const stop = new AbortController();
  const installed = new Map<string, Entry>();
  const times: Record<string, number> = {};
  const initial = (async () => {
    for (const key of await readdir(dir).catch(() => [])) {
      if (!/^[a-f0-9]{64}$/.test(key)) continue;
      try {
        const item = entry.parse(JSON.parse(await readFile(join(dir, key, "active.json"), "utf8")));
        if (key === digest(item.id) && existsSync(join(dir, key, item.sha))) installed.set(item.id, item);
      } catch { /* No completed installation here. */ }
    }
  })();
  const job = { busy: "", progress: 0, error: "", failed: "" };
  type Upload = NonNullable<z.infer<typeof hubAction.input>["upload"]>;
  let transfer: { key: string; spec: string; offset: number; path: string; timer?: ReturnType<typeof setTimeout> } | undefined;
  let writing = false;
  function clearTransfer() {
    if (!transfer) return;
    clearTimeout(transfer.timer);
    void rm(transfer.path, { recursive: true, force: true }).catch(() => {});
    transfer = undefined;
    job.busy = "";
  }
  async function upload({ files, key, offset, data }: Upload) {
    if (writing || (job.busy && !transfer)) throw new Error("Busy");
    const names = files.map(f => f.name);
    const kind = names.includes("joiner.int8.onnx") ? "parakeet" : "whisper";
    const shape = layout(kind, names);
    if (shape.files.length !== files.length || !shape.files.every((f, i) => names[i] === f)) throw new Error("Invalid files");
    const sha = digest(key).slice(0, 40);
    const bytes = files.reduce((total, f) => total + f.size, 0);
    const model = entry.parse({ id: kind + ":local/" + kind + "-" + sha.slice(0, 8), bytes, sha });
    const spec = JSON.stringify(files);
    if (!transfer && offset === 0) {
      transfer = { key, spec, offset, path: join(dir, "upload-" + key) };
      Object.assign(job, { busy: model.id, progress: 0, failed: "", error: "" });
    }
    const current = transfer;
    if (!current || key !== current.key || spec !== current.spec || offset !== current.offset) throw new Error("Invalid chunk");
    writing = true;
    clearTimeout(current.timer);
    try {
      const chunk = Buffer.from(data, "base64");
      let end = 0;
      const file = files.find(item => (end += item.size) > offset);
      if (!file || !chunk.length || offset + chunk.length > end) throw new Error("Invalid chunk");
      if (!offset) await mkdir(current.path, { recursive: true });
      await appendFile(join(current.path, canonical(file.name)), chunk);
      current.offset += chunk.length;
      job.progress = Math.floor(current.offset * 99 / bytes);
      if (current.offset === bytes) {
        transfer = undefined;
        void install(model, current.path);
      } else current.timer = setTimeout(clearTransfer, 60000);
    } catch (error) {
      clearTransfer();
      throw error;
    } finally { writing = false; }
  }
  function canonical(name: string) {
    return name.replace(/^.*-(?=encoder\.|decoder\.|tokens\.)/, "");
  }
  async function download(model: Entry, temp: string, signal: AbortSignal) {
    const repo = model.id.split(":")[1];
    const info = await inspectModel(repo, model.sha);
    if (info.model.id !== model.id || info.model.bytes !== model.bytes) throw new Error("Revision mismatch");
    await mkdir(temp, { recursive: true });
    let total = 0;
    for (const part of info.parts) {
      const url = "https://huggingface.co/" + repo + "/resolve/" + model.sha + "/" + part.name;
      const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(600000)]) });
      if (!response.ok || !response.body) throw new Error("Download failed");
      const hash = createHash("sha256");
      const file = await open(join(temp, canonical(part.name)), "wx");
      let length = 0;
      try {
        const reader = response.body.getReader();
        for (;;) {
          const { done, value: chunk } = await reader.read();
          if (done) break;
          length += chunk.length;
          if (length > part.size) throw new Error("Size mismatch");
          hash.update(chunk);
          await file.writeFile(chunk);
          total += chunk.length;
          job.progress = Math.floor(total * 99 / model.bytes);
        }
      } finally { await file.close(); }
      if (length !== part.size || (part.hash && hash.digest("hex") !== part.hash)) throw new Error("Corrupt model");
    }
  }
  async function install(model: Entry, local?: string) {
    const base = join(dir, digest(model.id));
    const temp = local ?? join(base, randomUUID());
    const signal = stop.signal;
    let phase = "runtime";
    try {
      await setup(dir, signal);
      phase = "download";
      await mkdir(base, { recursive: true });
      if (!local) await download(model, temp, signal);
      phase = "format";
      const cmd = decoderCommand(dir, model, "auto", temp);
      await run(cmd.python, [...cmd.args, "--check"], { timeout: 90000, signal });
      if (!existsSync(join(base, model.sha))) await rename(temp, join(base, model.sha));
      const marker = join(base, "next.json");
      await writeFile(marker, JSON.stringify(model));
      await rename(marker, join(base, "active.json"));
      installed.set(model.id, model);
      delete times[model.id];
      changed(model.id);
    } catch {
      job.error = phase;
      job.failed = model.id;
    } finally {
      job.busy = "";
      await rm(temp, { recursive: true, force: true }).catch(() => {});
    }
  }
  return {
    dir, times,
    dispose: () => { clearTransfer(); stop.abort(); },
    async get(id: string) { await initial; return installed.get(id); },
    async action(input: z.infer<typeof hubAction.input>) {
      await initial;
      if (input.upload) await upload(input.upload);
      const model = input.install;
      if (model && !job.busy && installed.get(model.id)?.sha !== model.sha) {
        Object.assign(job, { busy: model.id, progress: 0, failed: "", error: "" });
        void install(model);
      }
      return { ...job, models: [...installed.values()], times: { ...times } };
    },
  };
}

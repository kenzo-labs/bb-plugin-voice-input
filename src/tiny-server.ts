import { decoderCommand, hubRuntime } from "./hub-runtime.ts";
import type { Entry } from "./hub.ts";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { StoredSettings } from "./settings-store.ts";
import { streamLanguages } from "./model-hub.ts";
import { assetsFor, tinyBase, createTinyDecoder } from "./tiny-decoder.ts";

export const tinyStream = {
  input: z.object({
    action: z.enum(["status", "install", "start", "push", "finish", "cancel"]),
    id: z.string().uuid().optional(),
    language: z.enum(streamLanguages).optional(),
    hostId: z.string().min(1).max(200).optional(),
    pcm: z.string().max(256000).optional(),
  }).strict(),
  output: z.object({ ready: z.boolean(), warm: z.boolean().optional(), text: z.string().optional() }),
};

// Read and inflate weights off the BB event loop. Each session owns its WASM heap.
const source = `
const { parentPort, workerData } = require("node:worker_threads");
const { readFileSync } = require("node:fs");
const { gunzipSync } = require("node:zlib");
const bytes = workerData.paths.map((path, i) => {
  const file = readFileSync(path);
  const buffer = i === 0 ? file : gunzipSync(file);
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length);
});
(${createTinyDecoder.toString()})(workerData.language, bytes, workerData.terms).then(decode => {
  parentPort.on("message", data => parentPort.postMessage(decode(data)));
  parentPort.postMessage("");
});
`;

// Choose a runtime before capturing the first sample. Never switch mid-session.
function openDecoder(dir: string, paths: string[], language: string, terms: boolean,
  onText: (text: string) => void, stop: () => void, model?: Entry) {
  // Older binaries only accept a single tag or unrestricted auto.
  const current = join(dir, "tinyasr-8bdecc4d-v2");
  const native = language.includes(",") || existsSync(current) ? current : join(dir, "tinyasr-8bdecc4d");
  if (!model && (process.platform !== "linux" || !existsSync(native))) {
    const worker = new Worker(source, { eval: true, workerData: { paths, language, terms } });
    worker.on("error", stop);
    worker.on("exit", stop);
    worker.on("message", onText);
    return worker;
  }

  const cmd = model ? decoderCommand(dir, model, language) : undefined;
  const child = spawn(cmd?.python ?? native, cmd?.args ?? [language, ...paths.slice(1), terms ? "terms" : "plain"], {
    stdio: ["pipe", "pipe", "ignore"],
  });
  child.on("error", stop);
  child.on("close", stop);
  child.stdin.on("error", stop);
  child.stdout.on("error", stop);
  let line = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    line += chunk;
    // At most one request is outstanding, so only one reply can be buffered.
    if (line.endsWith("\n")) {
      onText(line.slice(0, -1));
      line = "";
    }
  });
  return {
    terminate() { child.kill(); },
    postMessage(data: Int16Array | "finish") {
      const header = Buffer.alloc(4);
      if (data !== "finish") header.writeUInt32LE(data.byteLength);
      child.stdin.write(header);
      if (data !== "finish") child.stdin.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    },
  };
}

export function tinyServer(dir: string, launch = openDecoder) {
  const assets = new Map<string, Promise<boolean>>();
  async function prepare(language: string, install: boolean) {
    await mkdir(dir, { recursive: true });
    const results = await Promise.all(assetsFor(language).map(async ([path, hash]) => {
      const file = join(dir, hash);
      const valid = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex") === hash;
      if (await readFile(file).then(valid, () => false)) return true;
      if (!install) return false;
      const response = await fetch(tinyBase + path, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error("TinyASR download failed");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!valid(bytes)) throw new Error("TinyASR checksum mismatch");
      const temp = file + "." + randomUUID();
      await writeFile(temp, bytes);
      await rename(temp, file);
      return true;
    }));
    return results.every(Boolean);
  }
  async function ready(language: string, install: boolean): Promise<boolean> {
    const key = assetsFor(language)[1][1];
    const current = assets.get(key) ?? prepare(language, install);
    assets.set(key, current);
    try {
      if (await current) return true;
    } catch (error) {
      if (assets.get(key) === current) assets.delete(key);
      throw error;
    }
    if (assets.get(key) === current) assets.delete(key);
    return install ? ready(language, true) : false;
  }

  type Session = {
    engine?: string;
    id?: string;
    loaded?: boolean;
    worker?: ReturnType<typeof openDecoder>;
    timer?: ReturnType<typeof setTimeout>;
    pending?: { resolve: (text: string) => void; reject: (error: Error) => void };
  };
  const sessions = new Map<string, Session>();
  let spare: Session | undefined;
  let warmLanguage: string | undefined;
  let refill: ReturnType<typeof setTimeout> | undefined;
  let terms = true;
  let disposed = false;
  let engine = "tinyasr";
  const hub = hubRuntime(dir, id => {
    if (engine === id) { discardSpare(); void warm(); }
  });

  function discardSpare() {
    const unused = spare;
    spare = undefined;
    if (unused) {
      clearTimeout(unused.timer);
      void unused.worker?.terminate();
    }
  }

  function load(s: Session, language: string, model?: Entry) {
    s.engine = model?.id ?? "tinyasr";
    const stop = () => {
      if (s === spare) discardSpare();
      if (s.id && sessions.get(s.id) === s) close(s.id);
    };
    const paths = assetsFor(language).map(([, hash]) => join(dir, hash));
    s.worker = launch(model ? hub.dir : dir, paths, language, terms, text => {
      if (!s.id) clearTimeout(s.timer);
      s.loaded = true;
      s.pending?.resolve(text);
      s.pending = undefined;
    }, stop, model);
  }

  // Only an unused worker may be handed out. Never keep speech between recordings.
  async function warm() {
    if (!warmLanguage || disposed || spare || sessions.size) return;
    try {
      const target = warmLanguage;
      const current = engine;
      const model = current === "tinyasr" ? undefined : await hub.get(current);
      if (current === "tinyasr" ? !await ready(target, false) : !model) return;
      if (current !== engine || target !== warmLanguage || disposed || spare || sessions.size) return;
      const s: Session = {};
      load(s, warmLanguage, model);
      spare = s;
      s.timer = setTimeout(() => { if (spare === s) discardSpare(); }, 75000);
    } catch {
      // A missed warm-up must leave the regular first-use path available.
    }
  }

  function configure({ streamModel = "tinyasr", tinyPlace, tinyLanguage, tinyTerms, tinyWarm = true }: Pick<StoredSettings, "tinyPlace" | "tinyLanguage" | "tinyTerms"> & { tinyWarm?: boolean; streamModel?: string }) {
    const language = tinyPlace === "server" && tinyWarm ? tinyLanguage : undefined;
    if (engine !== streamModel || language !== warmLanguage || terms !== tinyTerms) discardSpare();
    engine = streamModel;
    warmLanguage = language;
    terms = tinyTerms;
    void warm();
  }

  function close(id: string) {
    const s = sessions.get(id);
    if (!s) return;
    sessions.delete(id);
    clearTimeout(s.timer);
    s.pending?.reject(new Error("TinyASR session closed"));
    void s.worker?.terminate();
    // Let the final transcript leave the socket before starting another process.
    if (!disposed && warmLanguage && !sessions.size) {
      clearTimeout(refill);
      refill = setTimeout(warm, 400);
    }
  }

  async function request({ action, id, language, pcm }: Omit<z.infer<typeof tinyStream.input>, "pcm"> & { pcm?: string | Uint8Array }): Promise<z.infer<typeof tinyStream.output>> {
    if (disposed && action !== "cancel") throw new Error("TinyASR session closed");
    if (action === "status" || action === "install") {
      const installed = engine === "tinyasr" ? await ready(language ?? "auto", action === "install") : !!await hub.get(engine);
      if (action === "install") void warm();
      return { ready: installed, warm: warmLanguage === (language ?? "auto") && !!spare?.loaded };
    }
    if (!id) throw new Error("Missing session ID");
    if (action === "cancel") {
      close(id);
      return { ready: true };
    }
    const start = action === "start";
    if (start && (sessions.size >= 3 || sessions.has(id))) throw new Error("TinyASR busy");
    const requested = language ?? "auto";
    if (start && requested !== warmLanguage) discardSpare();
    const s: Session | undefined = start ? spare ?? {} : sessions.get(id);
    if (!s || s.pending || (!start && !s.worker)) throw new Error("Invalid TinyASR session");
    if (start) {
      spare = undefined;
      s.id = id;
      sessions.set(id, s);
    }
    clearTimeout(s.timer);
    s.timer = setTimeout(() => close(id), start ? 75000 : 30000);
    try {
      if (start && !s.worker) {
        const current = engine;
        const model = current === "tinyasr" ? undefined : await hub.get(current);
        if (current === "tinyasr") await ready(requested, true);
        else if (!model) throw new Error("Model unavailable");
        if (sessions.get(id) !== s) return { ready: false };
        load(s, requested, model);
      }
      if (start && s.loaded) return { ready: true, text: "" };
      const began = performance.now();
      const text = await new Promise<string>((resolve, reject) => {
        s.pending = { resolve, reject };
        if (start) return;
        const bytes = typeof pcm === "string" ? Buffer.from(pcm, "base64") : Buffer.from(pcm ?? []);
        if (action === "push" && (!bytes.length || bytes.length % 2)) throw new Error("Invalid PCM");
        s.worker!.postMessage(action === "finish" ? "finish" :
          new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2));
      });
      if (action === "finish") {
        if (s.engine && text) hub.times[s.engine] = Math.round(performance.now() - began);
        close(id);
      }
      return { ready: true, text };
    } catch (error) {
      if (sessions.get(id) === s) close(id);
      throw error;
    }
  }
  return {
    request, configure, hubAction: hub.action,
    dispose() {
      disposed = true;
      hub.dispose();
      clearTimeout(refill);
      discardSpare();
      for (const id of sessions.keys()) close(id);
    },
  };
}

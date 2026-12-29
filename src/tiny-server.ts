import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { streamLanguages } from "./model-hub.ts";
import { tinyAssets, tinyBase, createTinyDecoder } from "./tiny-decoder.ts";

export const tinyStream = {
  input: z.object({
    action: z.enum(["status", "install", "start", "push", "finish", "cancel"]),
    id: z.string().uuid().optional(),
    language: z.enum(streamLanguages).optional(),
    pcm: z.string().max(256000).optional(),
  }).strict(),
  output: z.object({ ready: z.boolean(), text: z.string().optional() }),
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
  onText: (text: string) => void, stop: () => void) {
  const native = join(dir, "tinyasr-8bdecc4d");
  if (process.platform !== "linux" || !existsSync(native)) {
    const worker = new Worker(source, { eval: true, workerData: { paths, language, terms } });
    worker.on("error", stop);
    worker.on("exit", stop);
    worker.on("message", onText);
    return worker;
  }

  const child = spawn(native, [language, ...paths.slice(1), terms ? "terms" : "plain"], {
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

export function tinyServer(dir: string, readTerms: () => Promise<boolean>) {
  const paths = tinyAssets.map(([, hash]) => join(dir, hash));
  let assets: Promise<boolean> | undefined;
  async function prepare(install: boolean) {
    await mkdir(dir, { recursive: true });
    const results = await Promise.all(tinyAssets.map(async ([path, hash], i) => {
      const file = paths[i];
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
  async function ready(install: boolean): Promise<boolean> {
    const current = assets ??= prepare(install);
    try {
      if (await current) return true;
    } catch (error) {
      if (assets === current) assets = undefined;
      throw error;
    }
    if (assets === current) assets = undefined;
    return install ? ready(true) : false;
  }

  type Session = {
    worker?: ReturnType<typeof openDecoder>;
    timer?: ReturnType<typeof setTimeout>;
    pending?: { resolve: (text: string) => void; reject: (error: Error) => void };
  };
  const sessions = new Map<string, Session>();
  function close(id: string) {
    const s = sessions.get(id);
    if (!s) return;
    sessions.delete(id);
    clearTimeout(s.timer);
    s.pending?.reject(new Error("TinyASR session closed"));
    void s.worker?.terminate();
  }

  async function request({ action, id, language, pcm }: Omit<z.infer<typeof tinyStream.input>, "pcm"> & { pcm?: string | Uint8Array }) {
    if (action === "status" || action === "install") return { ready: await ready(action === "install") };
    if (!id) throw new Error("Missing session ID");
    if (action === "cancel") {
      close(id);
      return { ready: true };
    }
    const start = action === "start";
    if (start && (sessions.size >= 3 || sessions.has(id))) throw new Error("TinyASR busy");
    const s: Session | undefined = start ? {} : sessions.get(id);
    if (!s || s.pending || (!start && !s.worker)) throw new Error("Invalid TinyASR session");
    sessions.set(id, s);
    clearTimeout(s.timer);
    s.timer = setTimeout(() => close(id), start ? 75000 : 30000);
    try {
      if (start) {
        const [, terms] = await Promise.all([ready(true), readTerms()]);
        if (sessions.get(id) !== s) return { ready: false };
        const stop = () => { if (sessions.get(id) === s) close(id); };
        s.worker = openDecoder(dir, paths, language ?? "auto", terms, (text) => {
          s.pending?.resolve(text);
          s.pending = undefined;
        }, stop);
      }
      const text = await new Promise<string>((resolve, reject) => {
        s.pending = { resolve, reject };
        if (start) return;
        const bytes = typeof pcm === "string" ? Buffer.from(pcm, "base64") : Buffer.from(pcm ?? []);
        if (action === "push" && (!bytes.length || bytes.length % 2)) throw new Error("Invalid PCM");
        s.worker!.postMessage(action === "finish" ? "finish" :
          new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2));
      });
      if (action === "finish") close(id);
      return { ready: true, text };
    } catch (error) {
      if (sessions.get(id) === s) close(id);
      throw error;
    }
  }
  return { request, dispose: () => { for (const id of sessions.keys()) close(id); } };
}

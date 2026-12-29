import { createTinyDecoder, tinyAssets, assetsFor, tinyBase } from "../tiny-decoder.ts";
// Serialized into a dedicated worker. It owns one WASM instance per recording,
// so terminating it releases all audio, model memory and in-flight requests.
function tinyWorker(base: string, cacheName: string, files: typeof tinyAssets, init: typeof createTinyDecoder) {
  async function asset(path: string, digest: string) {
    const url = base + path;
    const cache = await self.caches?.open(cacheName).catch(() => null);
    const cached = await cache?.match(url);
    const response = cached ?? await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!response.ok) throw new Error("Missing TinyASR asset");
    const bytes = await response.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    if (Array.from(hash, b => b.toString(16).padStart(2, "0")).join("") !== digest) {
      await cache?.delete(url);
      throw new Error("Invalid TinyASR asset");
    }
    if (!cached) await cache?.put(url, new Response(bytes)).catch(() => {});
    if (!path.endsWith(".gz")) return bytes;
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).arrayBuffer();
  }

  async function start({ language, terms }: { language: string; terms: boolean }) {
    const bytes = await Promise.all(files.map(([path, hash]) => asset(path, hash)));
    const decode = await init(language, bytes, terms);
    let last = "";
    self.onmessage = ({ data }: MessageEvent<Int16Array | "finish">) => {
      const text = decode(data);
      if (data === "finish") self.postMessage({ final: text });
      else if (text && text !== last) self.postMessage(text);
      last = text;
    };
    self.postMessage(true);
  }

  self.onmessage = ({ data }) => { void start(data).catch(() => self.postMessage(false)); };
}

const modelCache = "kenzo-voice-tinyasr-v1";

export async function tinyModelCached(language = "auto") {
  if (typeof caches === "undefined") return false;
  const keys = await (await caches.open(modelCache)).keys();
  return assetsFor(language)
    .every(([path]) => keys.some(key => key.url === tinyBase + path));
}

export function startTinyPreview(language: string, ready: () => void, publish: (text: string) => void, fail: () => void, final?: (text: string) => void, terms = true) {
  const url = URL.createObjectURL(new Blob(["(", tinyWorker.toString(), ")(", JSON.stringify(tinyBase), ",", JSON.stringify(modelCache), ",", JSON.stringify(assetsFor(language)), ",", createTinyDecoder.toString(), ")"], { type: "text/javascript" }));
  try {
    const worker = new Worker(url);
    worker.onerror = () => fail();
    worker.onmessage = ({ data }) => {
      if (data === true) ready();
      else if (data === false) fail();
      else if (typeof data === "string") publish(data);
      else if (typeof data?.final === "string") final?.(data.final);
    };
    worker.postMessage({ language, terms });
    return worker;
  } finally {
    URL.revokeObjectURL(url);
  }
}

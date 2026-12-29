// Serialized into a dedicated worker. It owns one WASM instance per recording,
// so terminating it releases all audio, model memory and in-flight requests.
function tinyWorker(base: string, cacheName: string) {
  async function asset(path: string, digest: string) {
    const url = base + path;
    const cache = await self.caches.open(cacheName).catch(() => null);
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

  type Word = { text: string; join?: boolean };
  type Update = { type: "eou" } | { type: "partial"; open: Word[]; tail: Word[] }
    | { type: "commit" | "replace"; words: Word[] };

  async function start(language: string) {
    const [wasm, model, vad] = await Promise.all([
      asset("web/tinyasr.wasm", "feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7"),
      asset("models/en-ru-uk.tzf.gz", "5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53"),
      asset("models/silero_vad.onnx.gz", "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13"),
    ]);
    const { instance } = await WebAssembly.instantiate(wasm, { env: { now: () => performance.now() / 1000 } });
    const api = instance.exports as Record<`tinyasr_${string}`, (...args: number[]) => number> & { memory: WebAssembly.Memory };
    const copy = (data: ArrayBuffer) => {
      const ptr = api.tinyasr_alloc(data.byteLength);
      new Uint8Array(api.memory.buffer, ptr, data.byteLength).set(new Uint8Array(data));
      return ptr;
    };
    const error = api.tinyasr_alloc(512);
    const weights = copy(model);
    const detector = copy(vad);
    const handle = api.tinyasr_load(weights, model.byteLength, detector, vad.byteLength, error, 512);
    api.tinyasr_dealloc(weights, model.byteLength);
    api.tinyasr_dealloc(detector, vad.byteLength);
    if (!handle) throw new Error("TinyASR model initialization failed");
    const lang = copy(new TextEncoder().encode(language + "\0").buffer);
    const session = api.tinyasr_session_new(handle, lang, api.tinyasr_clock(), 4, 0, error, 512);
    if (!session) throw new Error("TinyASR session initialization failed");

    const decoder = new TextDecoder();
    let stable: Word[] = [];
    let partial: Word[] = [];
    let previous = "";
    const join = (words: Word[]) => words.map(w => (w.join ? "" : " ") + w.text).join("").trim();
    self.onmessage = ({ data }: MessageEvent<Int16Array | "finish">) => {
      let result: number;
      if (data === "finish") {
        result = api.tinyasr_session_finish(session);
      } else {
        const pcm = Float32Array.from(data, sample => sample / 32768);
        const ptr = copy(pcm.buffer);
        result = api.tinyasr_session_push(session, ptr, pcm.length);
        api.tinyasr_dealloc(ptr, pcm.byteLength);
      }
      const view = new Uint8Array(api.memory.buffer, result);
      const events: Update[] = JSON.parse(decoder.decode(view.subarray(0, view.indexOf(0))));
      if (!events.length && data !== "finish") return;
      for (const event of events) {
        if (event.type === "eou") continue;
        if (event.type === "partial") {
          partial = event.open.concat(event.tail);
        } else {
          if (event.type === "replace") stable = event.words;
          else stable.push(...event.words);
          partial = [];
        }
      }
      if (data === "finish") {
        // Never promote unconfirmed partial hypotheses to a sent message.
        self.postMessage({ final: partial.length ? "" : join(stable) });
        return;
      }
      const text = join(stable.concat(partial));
      if (text && text !== previous) {
        previous = text;
        self.postMessage(text);
      }
    };
    self.postMessage(true);
  }

  self.onmessage = ({ data }) => { void start(data).catch(() => self.postMessage(false)); };
}

const assets = "https://raw.githubusercontent.com/dkaraush/tinyasr/8bdecc4d2bdd3eb53f3c7961372f8b102ea86dd0/";
const modelCache = "kenzo-voice-tinyasr-v1";

export async function tinyModelCached() {
  if (typeof caches === "undefined") return false;
  const keys = await (await caches.open(modelCache)).keys();
  return ["web/tinyasr.wasm", "models/en-ru-uk.tzf.gz", "models/silero_vad.onnx.gz"]
    .every(path => keys.some(key => key.url === assets + path));
}

export function startTinyPreview(language: string, ready: () => void, publish: (text: string) => void, fail: () => void) {
  const url = URL.createObjectURL(new Blob(["(", tinyWorker.toString(), ")(", JSON.stringify(assets), ",", JSON.stringify(modelCache), ")"], { type: "text/javascript" }));
  try {
    const worker = new Worker(url);
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data === true) ready();
      else if (data === false) fail();
      else if (typeof data === "string") publish(data);
    };
    worker.postMessage(language);
    return worker;
  } finally {
    URL.revokeObjectURL(url);
  }
}

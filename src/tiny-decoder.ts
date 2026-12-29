import { speechPack } from "./speech-packs.ts";

export const tinyBase = "https://raw.githubusercontent.com/dkaraush/tinyasr/8bdecc4d2bdd3eb53f3c7961372f8b102ea86dd0/";
export function assetsFor(language: string) {
  const pack = speechPack(language);
  return [
    ["web/tinyasr.wasm", "feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7"],
    [`models/${pack.id}.tzf.gz`, pack.hash],
    ["models/silero_vad.onnx.gz", "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13"],
    ["models/tinylid.bin.gz", "3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79"],
  ] as const;
}
export const tinyAssets = assetsFor("auto");

// Self-contained so the exact same decoder runs in a browser or Node worker.
export async function createTinyDecoder(language: string, [wasm, model, vad, lid]: ArrayBuffer[], terms = true) {
  type Word = { text: string; join?: boolean };
  type Update = { type: "eou" } | { type: "partial"; open: Word[]; tail: Word[] }
    | { type: "commit" | "replace"; words: Word[] };

  const allowed = language === "auto" ? ["ru", "en", "uk"] : language.split(",");
  const { instance } = await WebAssembly.instantiate(wasm, { env: { now() { return performance.now() / 1000; } } });
  const api = instance.exports as Record<`tinyasr_${string}` | `tinylid_${string}`, (...args: number[]) => number> & { memory: WebAssembly.Memory };
  // Method syntax prevents the BB server bundler from inserting external
  // function-name helpers into the serialized worker.
  const { copy, detect, open, join, feed } = {
    copy(data: ArrayBuffer) {
      const ptr = api.tinyasr_alloc(data.byteLength);
      new Uint8Array(api.memory.buffer, ptr, data.byteLength).set(new Uint8Array(data));
      return ptr;
    },
    detect(samples: Int16Array) {
      const ptr = api.tinylid_alloc(lid.byteLength);
      new Uint8Array(api.memory.buffer, ptr, lid.byteLength).set(new Uint8Array(lid));
      const id = api.tinylid_load(ptr, lid.byteLength);
      api.tinylid_dealloc(ptr, lid.byteLength);
      if (!id) throw new Error("TinyLID failed");
      const count = api.tinylid_num_languages(id);
      const out = api.tinylid_alloc(count * 4);
      const pcm = Float32Array.from(samples, sample => sample / 32768);
      const input = copy(pcm.buffer);
      const rc = api.tinylid_predict(id, input, samples.length, 16000, 0, out);
      api.tinyasr_dealloc(input, pcm.byteLength);
      if (rc) throw new Error("Language detection failed");
      const scores = new Float32Array(api.memory.buffer, out, count).slice();
      api.tinylid_dealloc(out, count * 4);
      let selected = allowed[0];
      let best = 0;
      for (let i = 0; i < count; i++) {
        const buf = new Uint8Array(api.memory.buffer, api.tinylid_language(id, i));
        const tag = decoder.decode(buf.subarray(0, buf.indexOf(0)));
        if (allowed.includes(tag) && scores[i] > best) {
          best = scores[i];
          selected = tag;
        }
      }
      return selected;
    },
    open(tag: string) {
      const lang = copy(new TextEncoder().encode(tag + "\0").buffer);
      const session = api.tinyasr_session_new(handle, lang, api.tinyasr_clock(), 1, 0, error, 512);
      if (!session) throw new Error("TinyASR session initialization failed");
      if (terms) {
        const hints = new TextEncoder().encode("BB LLM\0");
        const ptr = copy(hints.buffer);
        api.tinyasr_session_set_context(session, ptr, 0, 0, 1.5);
        api.tinyasr_dealloc(ptr, hints.byteLength);
      }
      return session;
    },
    join(words: Word[]) { return words.map(w => (w.join ? "" : " ") + w.text).join("").trim(); },
    feed(data: Int16Array | "finish"): string {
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
      if (!events.length && data !== "finish") return previous;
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
        return partial.length ? "" : join(stable);
      }
      previous = join(stable.concat(partial));
      return previous;
    },
  };
  const error = api.tinyasr_alloc(512);
  const weights = copy(model);
  const detector = copy(vad);
  const handle = api.tinyasr_load(weights, model.byteLength, detector, vad.byteLength, error, 512);
  api.tinyasr_dealloc(weights, model.byteLength);
  api.tinyasr_dealloc(detector, vad.byteLength);
  if (!handle) throw new Error("TinyASR model initialization failed");

  const decoder = new TextDecoder();
  let session = allowed.length > 1 ? 0 : open(language);
  const initial = new Int16Array(16000);
  let length = 0;
  let started = false;
  let stable: Word[] = [];
  let partial: Word[] = [];
  let previous = "";

  // Classify once, excluding leading silence. Replay this prefix into ASR only once.
  return (data: Int16Array | "finish") => {
    if (session) return feed(data);
    if (data !== "finish") {
      if (!started && !data.some(value => Math.abs(value) > 400)) return "";
      started = true;
      const take = Math.min(initial.length - length, data.length);
      initial.set(data.subarray(0, take), length);
      length += take;
      if (length < initial.length) return "";
      data = data.subarray(take);
    }
    if (!length) return "";
    const prefix = initial.subarray(0, length);
    session = open(detect(prefix));
    const text = feed(prefix);
    return data === "finish" || data.length ? feed(data) : text;
  };
}

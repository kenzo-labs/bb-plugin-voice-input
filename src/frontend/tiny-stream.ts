import { startTinyPreview } from "./tiny-preview.ts";
import type { StreamPlace } from "../model-hub.ts";

async function rpc(action: string, id: string, language: string, pcm?: string, hostId?: string) {
  const response = await fetch("/api/v1/plugins/kenzo-voice/rpc/tinyStream", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, id, language, pcm, hostId }),
    signal: AbortSignal.timeout(action === "start" ? 70000 : 15000),
  });
  if (!response.ok) throw new Error("TinyASR unavailable");
  const body = await response.json();
  const result = body.result ?? body;
  if (!result.ready) throw new Error("TinyASR unavailable");
  return result.text as string;
}

// Never mix audio from different models or retry a lost stream on another engine.
export function tinyStreamSession(language: string, place: StreamPlace, publish: (text: string) => void, terms = true, hostId?: string) {
  const id = crypto.randomUUID();
  let worker: Worker | undefined;
  let socket: WebSocket | undefined;
  let connecting: ReturnType<typeof setTimeout>;
  let http = false;
  let closed = false;
  let finishing = false;
  let ready = false;
  let busy = false;
  let queued = 0;
  let last = "";
  let frames: Int16Array[] = [];
  let resolve!: (text: string | null) => void;
  const result = new Promise<string | null>(done => { resolve = done; });
  let timer: ReturnType<typeof setTimeout>;
  function close(text: string | null = null) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    frames = [];
    clearTimeout(connecting);
    worker?.terminate();
    socket?.close();
    if (http && text === null) void rpc("cancel", id, language, undefined, hostId).catch(() => {});
    resolve(text);
  }
  function preview(text: string) {
    if (!closed && !finishing && text && text !== last) publish(text);
    last = text;
  }
  async function flush() {
    if (closed || !ready || busy) return;
    busy = true;
    try {
      if (socket) {
        for (const frame of frames) {
          if (socket.readyState !== 1 || socket.bufferedAmount > 480000) return close();
          socket.send(frame);
        }
        queued = 0;
        frames = [];
        if (finishing) socket.send("finish");
      } else if (worker) {
        for (const frame of frames) worker.postMessage(frame);
        frames = [];
        queued = 0;
        if (finishing) worker.postMessage("finish");
      } else {
        // One ordered request at a time. Batch the tail even if it is shorter than 200 ms.
        while (!closed && (queued >= 3200 || (finishing && queued))) {
          const samples = new Int16Array(Math.min(queued, 48000));
          let count = 0;
          while (count < samples.length) {
            const frame = frames[0];
            const take = Math.min(samples.length - count, frame.length);
            samples.set(frame.subarray(0, take), count);
            if (take === frame.length) frames.shift();
            else frames[0] = frame.subarray(take);
            count += take;
          }
          queued -= count;
          const bytes = new Uint8Array(samples.buffer);
          let binary = "";
          for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
          preview(await rpc("push", id, language, btoa(binary), hostId));
        }
        if (!closed && finishing) close(await rpc("finish", id, language, undefined, hostId));
      }
    } catch { close(); }
    finally { busy = false; }
  }
  function started() {
    ready = true;
    void flush();
  }
  function fallback() {
    if (closed || http) return;
    // Once streaming, a lost connection must never replay or submit partial speech.
    if (ready) return close();
    http = true;
    clearTimeout(connecting);
    const previous = socket;
    socket = undefined;
    previous?.close();
    void rpc("start", id, language, undefined, hostId).then(started, () => close());
  }
  if (place === "server") {
    try {
      const url = new URL("/api/v1/plugins/kenzo-voice/http/tiny-stream", location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      url.searchParams.set("language", language);
      if (hostId) url.searchParams.set("hostId", hostId);
      const ws = socket = new WebSocket(url.href);
      connecting = setTimeout(fallback, 1800);
      ws.onerror = ws.onclose = fallback;
      ws.onmessage = ({ data }) => {
        if (closed || http) return;
        if (!ready) {
          if (data !== "ready") return fallback();
          clearTimeout(connecting);
          return started();
        }
        try {
          const message = JSON.parse(data);
          if (typeof message.text !== "string" || typeof message.final !== "boolean") return close();
          if (message.final) close(finishing ? message.text : null);
          else preview(message.text);
        } catch { close(); }
      };
    } catch { fallback(); }
  } else {
    try {
      worker = startTinyPreview(language, started, preview, () => close(), close, terms);
    } catch { close(); }
  }
  return {
    push(frame: Int16Array) {
      if (closed || finishing) return;
      queued += frame.length;
      if (queued > 16000 * 75) return close();
      frames.push(frame);
      void flush();
    },
    finish() {
      if (!closed && !finishing) {
        finishing = true;
        timer = setTimeout(() => close(), ready ? 15000 : 75000);
        void flush();
      }
      return result;
    },
    cancel: () => close(),
  };
}

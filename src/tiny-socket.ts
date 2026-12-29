import { randomUUID } from "node:crypto";
import type { ExperimentalPluginWebSocketHandler } from "@get-bb/plugin-sdk";
import type { tinyServer } from "./tiny-server.ts";
import { streamLanguages } from "./model-hub.ts";

// Each connection owns one session. Only the decoder waits for the previous frame.
export function tinySocket(server: Pick<ReturnType<typeof tinyServer>, "request">): ExperimentalPluginWebSocketHandler {
  return ({ url }) => {
    const id = randomUUID();
    const hostId = url.searchParams.get("hostId") ?? undefined;
    const language = streamLanguages.find(value => value === url.searchParams.get("language"));
    let pending = Promise.resolve();
    let queued = 0;
    let waiting: { chunks: Uint8Array[]; bytes: number } | undefined;
    let frames = 0;
    let finishing = false;
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    let previous = "";
    function cancel() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      void server.request({ action: "cancel", id, hostId }).catch(() => {});
    }
    return {
      onOpen(socket) {
        if (!language || (hostId !== undefined && (!hostId || hostId.length > 200))) return socket.close(1008);
        timer = setTimeout(() => { cancel(); socket.close(1001); }, 75000);
        pending = server.request({ action: "start", id, language, hostId }).then(result => {
          if (!result.ready) throw new Error("Session closed");
        }).catch(() => {
          if (!closed) { cancel(); socket.close(1011); }
        });
        socket.send("ready");
      },
      onMessage(socket, data) {
        if (closed) return;
        const final = data === "finish";
        const length = typeof data === "string" ? 0 : data.byteLength;
        if (finishing || (!final && (!length || length % 2 || length > 96000)) ||
            frames >= 1024 || queued + length > 2400000) {
          cancel();
          return socket.close(1008);
        }
        frames++;
        queued += length;
        finishing = final;
        clearTimeout(timer);
        timer = setTimeout(() => { cancel(); socket.close(1001); }, 75000);
        // Merge only frames already waiting for a machine round trip. The first
        // frame leaves immediately and the final marker always stays last.
        if (waiting && typeof data !== "string" && waiting.bytes + length <= 96000) {
          waiting.chunks.push(data);
          waiting.bytes += length;
          return;
        }
        const batch = hostId && typeof data !== "string" ? { chunks: [data], bytes: length } : undefined;
        waiting = batch;
        pending = pending.then(async () => {
          if (closed) return;
          if (waiting === batch) waiting = undefined;
          const result = await server.request(typeof data === "string"
            ? { action: "finish", id, hostId }
            : { action: "push", id, hostId, pcm: batch ? Buffer.concat(batch.chunks) : data });
          frames -= batch?.chunks.length ?? 1;
          queued -= batch?.bytes ?? length;
          if (closed) return;
          if (typeof result.text !== "string") throw new Error("Missing transcript");
          if (final || previous !== result.text) {
            socket.send(JSON.stringify({ text: result.text, final }));
            previous = result.text;
          }
          if (final) {
            cancel();
            socket.close(1000);
          }
        }).catch(() => {
          if (!closed) { cancel(); socket.close(1011); }
        });
        if (!hostId || final) return pending;
      },
      onClose: cancel,
      onError: cancel,
    };
  };
}

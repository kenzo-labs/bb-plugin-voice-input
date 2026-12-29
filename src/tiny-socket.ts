import { randomUUID } from "node:crypto";
import type { ExperimentalPluginWebSocketHandler } from "@get-bb/plugin-sdk";
import type { tinyServer } from "./tiny-server.ts";
import { streamLanguages } from "./model-hub.ts";

// Each connection owns one session. Only the decoder waits for the previous frame.
export function tinySocket(server: ReturnType<typeof tinyServer>): ExperimentalPluginWebSocketHandler {
  return ({ url }) => {
    const id = randomUUID();
    const language = streamLanguages.find(value => value === url.searchParams.get("language"));
    let pending = Promise.resolve();
    let queued = 0;
    let frames = 0;
    let finishing = false;
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    let previous = "";
    function cancel() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      void server.request({ action: "cancel", id });
    }
    return {
      onOpen(socket) {
        if (!language) return socket.close(1008);
        timer = setTimeout(() => { cancel(); socket.close(1001); }, 75000);
        pending = server.request({ action: "start", id, language }).then(result => {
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
        pending = pending.then(async () => {
          if (closed) return;
          const result = await server.request(typeof data === "string"
            ? { action: "finish", id }
            : { action: "push", id, pcm: data });
          frames--;
          queued -= length;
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
        return pending;
      },
      onClose: cancel,
      onError: cancel,
    };
  };
}

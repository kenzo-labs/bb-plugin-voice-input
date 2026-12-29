import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { tinyStreamSession } from "../src/frontend/tiny-stream.ts";

function setup(t: TestContext) {
  let socket!: FakeSocket;
  const sent: (Int16Array | string)[] = [];
  const preview: string[] = [];
  const http: string[] = [];
  class FakeSocket {
    readyState = 1;
    bufferedAmount = 0;
    onerror!: () => void;
    onclose!: () => void;
    onmessage!: (e: { data: string }) => void;
    readonly url: string;
    constructor(url: string) { this.url = url; socket = this; }
    send(frame: Int16Array | string) { sent.push(frame); }
    close() { this.readyState = 3; }
    receive(data: string) { this.onmessage({ data }); }
  }
  for (const [key, value] of Object.entries({
    WebSocket: FakeSocket,
    location: { href: "https://example.test/threads/123" },
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const { action, pcm } = JSON.parse(String(init?.body));
    http.push(action === "push" ? pcm : action);
    return Response.json({ ready: true, text: "ok" });
  });
  const session = tinyStreamSession("ru", "server", text => preview.push(text));
  t.after(() => session.cancel());
  return { session, socket, preview, sent, http };
}

test("binary frames travel over one same-origin socket without waiting for replies", async t => {
  const { session, socket, preview, sent, http } = setup(t);
  assert.equal(socket.url, "wss://example.test/api/v1/plugins/kenzo-voice/http/tiny-stream?language=ru");
  const a = new Int16Array([1, 2]);
  const b = new Int16Array([3]);
  session.push(a);
  assert.deepEqual(sent, []);
  socket.receive("ready");
  session.push(b);
  assert.deepEqual(sent, [a, b]);
  socket.receive(JSON.stringify({ text: "привет", final: false }));
  const result = session.finish();
  assert.deepEqual(sent, [a, b, "finish"]);
  socket.receive(JSON.stringify({ text: "ещё", final: false }));
  socket.receive(JSON.stringify({ text: "привет!", final: true }));
  assert.equal(await result, "привет!");
  assert.deepEqual(preview, ["привет"]);
  assert.deepEqual(http, []);
  assert.equal(socket.readyState, 3);
});

test("a blocked upgrade preserves the microphone prefix and uses HTTP exactly once", async t => {
  const { session, socket, http, sent } = setup(t);
  session.push(new Int16Array([1]));
  socket.onerror();
  socket.onclose();
  socket.receive("ready");
  assert.equal(await session.finish(), "ok");
  assert.deepEqual(http, ["start", "AQA=", "finish"]);
  assert.deepEqual(sent, []);
});

test("disconnect after speech never replays or submits provisional text", async t => {
  const { session, socket, http, preview } = setup(t);
  socket.receive("ready");
  session.push(new Int16Array([1]));
  socket.receive(JSON.stringify({ text: "начало", final: false }));
  socket.onclose();
  socket.receive(JSON.stringify({ text: "конец", final: true }));
  assert.equal(await session.finish(), null);
  assert.deepEqual(preview, ["начало"]);
  assert.deepEqual(http, []);
});

test("cancel while opening a socket drops pending frames and suppresses fallback", async t => {
  const { session, socket, http, sent } = setup(t);
  session.push(new Int16Array([1]));
  session.cancel();
  socket.onclose();
  socket.receive("ready");
  assert.equal(await session.finish(), null);
  assert.deepEqual(http, []);
  assert.deepEqual(sent, []);
});

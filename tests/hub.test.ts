import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { hubAction, layout, repoInput } from "../src/hub.ts";
import { catalog } from "../src/hub-catalog.ts";
import { parseBenchmarks } from "../src/benchmarks.ts";
import { hubRuntime } from "../src/hub-runtime.ts";
import { mergeSettings } from "../src/settings-store.ts";

test("official checkpoints resolve to INT8 builds and unrelated URLs are rejected", () => {
  assert.equal(repoInput("https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3/"), "csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8");
  assert.equal(repoInput("openai/whisper-large-v3-turbo"), "csukuangfj/sherpa-onnx-whisper-turbo");
  for (const bad of ["https://example.org/org/pkg","../abc","org/repo?x=1","hf.co/a/b","org/../model"]) assert.equal(repoInput(bad), undefined);
  const streamModel = "whisper:team/whisper-test";
  assert.equal(mergeSettings({ streamModel }).streamModel, streamModel);
  assert.equal(mergeSettings({ streamModel: "whisper:../foo" }).streamModel, "tinyasr");
});

const names = ["encoder.int8.onnx", "decoder.int8.onnx", "tokens.txt"];
test("layout accounts for external weights, missing joiners and incomplete packages", () => {
  const full = [...names, "joiner.int8.onnx", "encoder.int8.weights"];
  assert.equal(layout("x/parakeet", full).files.length, 5);
  assert.throws(() => layout("x/parakeet", names));
  assert.throws(() => layout("x/whisper", ["encoder.onnx","tokens.txt"]));
  assert.equal(layout("x/whisper", names.map(name => "base-" + name)).id, "whisper:x/whisper");
});

test("benchmark columns use model names, CER stays distinct and missing scores stay absent", () => {
  const scores = parseBenchmarks('<a class="mlink" href="#">Telegram (tinyasr)</a>' +
    'Speed (macOS)</td><td title="RTF=0.25 (4.0x realtime) · macOS M5 Pro">4x</td></tr>' +
    '<tr class="data-row" data-lang="ja" data-kind="fleurs" data-search="japanese ja cer fleurs fleurs">' +
    '<td data-m="tinyasr" data-wer="3" data-cer="7">7</td></tr>');
  assert.equal(scores.tinyasr.errors.ja, 7);
  assert.deepEqual(scores.tinyasr.cer, ["ja"]);
  assert.equal(scores.tinyasr.speed, 4);
  assert.equal(scores.tinyasr.errors.en, undefined);
  assert.throws(() => parseBenchmarks("changed source"));
});

test("catalog pins revisions, bounds re-fetches and keeps the last snapshot on failure", async t => {
  const sha = "a".repeat(40);
  const repo = "csukuangfj/sherpa-onnx-whisper-test";
  const siblings = names.map(rfilename => ({ rfilename, size: 12, lfs: { sha256: "b".repeat(64) } }));
  let failed = false;
  const fetcher = t.mock.method(globalThis, "fetch", async (url: string) => {
    if (failed || url.includes("benchmark")) throw new Error("offline");
    if (url.includes("?author")) return Response.json([{ id: repo, sha, siblings }]);
    assert.ok(url.includes("/revision/" + sha));
    return Response.json({ sha, siblings });
  });
  const browse = catalog();
  const first = await browse({});
  assert.deepEqual(first.models, [{ id: "whisper:" + repo, sha, bytes: 36 }]);
  const count = fetcher.mock.callCount();
  await browse({});
  assert.equal(fetcher.mock.callCount(), count);
  failed = true;
  const again = await browse({ refresh: true });
  assert.equal(again.stale, true);
  assert.deepEqual(again.models, first.models);
});

test("local file transfers reject reordered and oversized chunks before installing anything", async () => {
  const dir = await mkdtemp(join(tmpdir(), "kenzo-upload-"));
  const runtime = hubRuntime(dir, () => assert.fail());
  try {
    const upload = { key: crypto.randomUUID(), offset: 0, files: names.map(name => ({ name, size: 2 })), data: "QQ==" };
    assert.ok((await runtime.action({ upload })).busy);
    await assert.rejects(runtime.action({ upload }));
    await assert.rejects(runtime.action({ upload: { ...upload, offset: 1, data: "QUE=" } }));
    assert.equal((await runtime.action({})).busy, "");
    assert.equal(hubAction.input.safeParse({ upload: { ...upload, data: "a".repeat(700001) } }).success, false);
  } finally { runtime.dispose(); await rm(dir, { recursive: true, force: true }); }
});

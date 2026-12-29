import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { directorySize, modelFootprint } from "../src/model-store.ts";

test("shared Hugging Face weights count once in the UI and never as space freed", async (t) => {
  const hub = await mkdtemp(join(tmpdir(), "kenzo-weights-"));
  t.after(() => rm(hub, { recursive: true, force: true }));
  const model = join(hub, "models--whisper");
  const blobs = join(model, "blobs");
  const shared = join(hub, "blobs", "45", "weights");
  await mkdir(blobs, { recursive: true });
  await mkdir(join(hub, "blobs", "45"), { recursive: true });
  await writeFile(shared, "12345");
  await writeFile(join(blobs, "local"), "12");
  await symlink(shared, join(blobs, "a"));
  await symlink(shared, join(blobs, "b"));
  await symlink(join(hub, "missing"), join(blobs, "broken"));
  await symlink(join(blobs, "local"), join(model, "snapshot"));
  assert.equal(await modelFootprint(model), 7);
  assert.equal(await directorySize(model), 2);
});

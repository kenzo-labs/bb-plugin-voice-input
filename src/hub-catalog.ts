import { fetchBenchmarks } from "./benchmarks.ts";
import { z } from "zod";
import { entry, hubCatalog, layout, repository, revision, type Entry } from "./hub.ts";

async function query(path: string) {
  const r = await fetch("https://huggingface.co/api/models" + path, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error("Catalog unavailable");
  return r.json();
}

export async function inspectModel(repo: string, sha?: string) {
  const path = "/" + repository.parse(repo) + (sha ? "/revision/" + revision.parse(sha) : "");
  const data = z.object({
    sha: revision, siblings: z.array(z.object({
      rfilename: z.string(), size: z.number().optional(), lfs: z.object({ sha256: z.string() }).optional(),
    })),
  }).parse(await query(path + "?blobs=true"));
  if (sha && data.sha !== sha) throw new Error("Unexpected revision");
  const { id, files } = layout(repo, data.siblings.map(s => s.rfilename));
  const parts = files.map(name => {
    const file = data.siblings.find(s => s.rfilename === name)!;
    const hash = file.lfs?.sha256;
    if (!file.size || (!hash && (!name.endsWith(".txt") || file.size > 8000000))) throw new Error("Missing file metadata");
    return { name, size: file.size, hash };
  });
  const model = entry.parse({ id, sha: data.sha, bytes: parts.reduce((n, p) => n + p.size, 0) });
  return { model, parts };
}

// Refresh metadata only. Installed revisions move exclusively on explicit install.
export function catalog() {
  let snapshot: Entry[] = [];
  let time = 0;
  let benchmarkTime = 0;
  let scores = {};
  const current = (stale: boolean) => ({ models: snapshot, time, stale, scores, benchmarkTime });
  let pending: Promise<void> | undefined;
  async function refresh() {
    const results = await Promise.all(["nemo-parakeet-tdt-", "whisper-"].map(async prefix => {
      const rows = z.array(z.object({ id: repository, sha: revision, siblings: z.array(z.object({ rfilename: z.string() })) }))
        .parse(await query("?author=csukuangfj&search=sherpa-onnx-" + prefix + "&full=true&limit=50"));
      return rows.filter(r => {
        if (!r.id.startsWith("csukuangfj/sherpa-onnx-" + prefix)) return false;
        try { layout(r.id, r.siblings.map(s => s.rfilename)); return true; } catch { return false; }
      });
    }));
    const rows = results.flat();
    const next: Entry[] = [];
    while (rows.length) {
      await Promise.all(rows.splice(0, 5).map(async row => {
        const old = snapshot.find(m => m.id.endsWith(":" + row.id));
        if (old?.sha === row.sha) next.push(old);
        else {
          try { next.push((await inspectModel(row.id, row.sha)).model); }
          catch { if (old) next.push(old); }
        }
      }));
    }
    if (!next.length) throw new Error("No models");
    snapshot = next.sort((a,b) => a.bytes - b.bytes);
    time = Date.now();
  }
  return async ({ repo, refresh: force }: z.infer<typeof hubCatalog.input>) => {
    if (repo) return { models: [(await inspectModel(repo)).model], time: Date.now(), stale: false };
    if (force || Date.now() - time > 86400000) {
      pending ??= Promise.all([refresh(), fetchBenchmarks().then(value => {
        scores = value;
        benchmarkTime = Date.now();
      }).catch(() => {})]).then(() => {}).finally(() => { pending = undefined; });
      try { await pending; } catch { return current(true); }
    }
    return current(false);
  };
}

import { benchmarkUrl, sources, type Scores } from "./hub.ts";

// Extract only numeric measurements, by stable model key and named column.
// Never render remote markup or generalize an evaluation to a different checkpoint.
export function parseBenchmarks(html: string): Scores {
  const names = Array.from(html.matchAll(/<a class="mlink"[^>]*>([^<]+)<\/a>/g), m => m[1]);
  const speedRow = html.split("Speed (macOS)</td>")[1]?.split("</tr>")[0] ?? "";
  const speeds = Array.from(speedRow.matchAll(/<td ([^>]*)>/g), m =>
    Number(m[1].match(/\(([\d.]+)x realtime\) · macOS M5 Pro/)?.[1]));
  const scores: Scores = {};
  for (const [id, [key, name]] of Object.entries(sources)) {
    const speed = speeds[names.indexOf(name)];
    const errors: Record<string, number> = {};
    const cer: string[] = [];
    for (const row of html.split('<tr class="data-row" ')) {
      const match = row.match(/^data-lang="([a-z-]+)" data-kind="fleurs" data-search="[^"]* (wer|cer) fleurs /);
      if (!match) continue;
      const [, lang, metric] = match;
      const cell = row.split('data-m="' + key + '" ')[1]?.split(">")[0];
      const value = Number(cell?.match(new RegExp('data-' + metric + '="([0-9.]+)"'))?.[1]);
      if (!Number.isFinite(value)) continue;
      errors[lang] = value;
      if (metric === "cer") cer.push(lang);
    }
    if (Object.keys(errors).length) scores[id] = { errors, cer,
      ...(speeds.length === names.length && speed > 0 && Number.isFinite(speed) ? { speed } : {}) };
  }
  if (!scores.tinyasr) throw new Error("Missing benchmark");
  return scores;
}

export async function fetchBenchmarks() {
  const response = await fetch(benchmarkUrl, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error("No benchmark");
  return parseBenchmarks(await response.text());
}

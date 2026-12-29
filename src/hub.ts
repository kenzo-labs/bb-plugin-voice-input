import { z } from "zod";

// Only data files under a repository root are accepted. No remote code, URLs or custom ops.
const part = "[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}";
export const repository = z.string().regex(new RegExp(`^${part}/${part}$`));
export const hubId = z.string().regex(new RegExp(`^(parakeet|whisper):${part}/${part}$`));
export const revision = z.string().regex(/^[a-f0-9]{40}$/);
export const entry = z.object({ id: hubId, sha: revision, bytes: z.number().int().positive().max(4_000_000_000) });
export type Entry = z.infer<typeof entry>;
export const hubCatalog = {
  input: z.object({ refresh: z.boolean().optional(), repo: repository.optional() }).strict(),
  output: z.object({ models: z.array(entry), time: z.number(), stale: z.boolean(),
    scores: z.record(z.string(), z.object({
      speed: z.number().optional(), errors: z.record(z.string(), z.number()), cer: z.array(z.string()),
    })).optional(), benchmarkTime: z.number().optional() }),
};
export const hubAction = {
  input: z.object({
    hostId: z.string().min(1).max(200).optional(),
    install: entry.optional(),
    upload: z.object({
      key: z.string().uuid(), offset: z.number().int().nonnegative(),
      files: z.array(z.object({ name: z.string().regex(/^[\w.-]{1,100}$/), size: z.number().int().positive() })).min(3).max(5),
      data: z.string().min(1).max(700000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
    }).strict().optional(),
  }).strict(),
  output: z.object({
    models: z.array(entry), busy: z.string(), progress: z.number(),
    error: z.string(), failed: z.string(), times: z.record(z.string(), z.number()),
  }),
};
export function repoInput(input: string) {
  const clean = input.trim().replace(/^https:\/\/huggingface.co\//i, "").replace(/\/$/, "");
  const nvidia = clean.match(/^nvidia\/parakeet-tdt-0\.6b-(v2|v3)$/);
  if (nvidia) return "csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-" + nvidia[1] + "-int8";
  const openai = clean.match(/^openai\/whisper-(tiny|base|small|medium|large-v[123]|large-v3-turbo|turbo)(\.en)?$/);
  if (openai) return "csukuangfj/sherpa-onnx-whisper-" + clean.slice("openai/whisper-".length).replace("large-v3-turbo", "turbo");
  return repository.safeParse(clean).data;
}

export function modelName(id: string) {
  if (id === "tinyasr") return "TinyASR";
  if (id === "parakeet:tpmaerk/parakeet-ultra-sherpa-onnx-int8") return "Parakeet Ultra";
  const name = id.split("/").pop()!.replace(/^sherpa-onnx-(nemo-)?/i, "");
  return name.replace(/^parakeet-tdt-0.6b-(.+)-int8$/i, "Parakeet $1").replace(/^whisper-/i, "Whisper ");
}

export function selectStreamModel(streamModel: string, language: string): { streamModel: string; tinyLanguage?: string } {
  // Parakeet detects speech itself. Leave TinyASR's saved languages intact.
  if (streamModel.startsWith("whisper:") && !whisperOptions(streamModel).includes(language)) {
    return { streamModel, tinyLanguage: "auto" };
  }
  return { streamModel };
}

export function layout(repo: string, names: string[]) {
  const lower = repo.toLowerCase();
  if (lower.includes("parakeet") && !lower.includes("ctc")) {
    const files = ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt"];
    if (names.includes("encoder.int8.weights")) files.push("encoder.int8.weights");
    if (files.every(name => names.includes(name))) return { id: "parakeet:" + repo, files };
  }
  if (lower.includes("whisper")) {
    const prefix = names.find(n => /^(?:[\w.-]+-)?encoder\.int8\.onnx$/.test(n))?.split("encoder.")[0];
    if (prefix !== undefined) {
      const files = ["encoder.int8.onnx", "decoder.int8.onnx", "tokens.txt"].map(n => prefix + n);
      if (files.every(name => names.includes(name))) return { id: "whisper:" + repo, files };
    }
  }
  throw new Error("Unsupported sherpa-onnx package");
}

export type Scores = Record<string, { speed?: number; errors: Record<string, number>; cer: string[] }>;
export const benchmarkUrl = "https://dkaraush.github.io/tinyasr/benchmark.html";
export const sources: Record<string, [string, string]> = {
  tinyasr: ["tinyasr", "Telegram (tinyasr)"],
  "whisper:csukuangfj/sherpa-onnx-whisper-tiny": ["whisper_tiny", "Whisper Tiny"],
  "whisper:csukuangfj/sherpa-onnx-whisper-base": ["whisper_base", "Whisper Base"],
  "whisper:csukuangfj/sherpa-onnx-whisper-small": ["whisper_small", "Whisper Small"],
  "whisper:csukuangfj/sherpa-onnx-whisper-large-v3": ["whisper_large_v3", "Whisper Large v3"],
  "whisper:csukuangfj/sherpa-onnx-whisper-turbo": ["whisper_turbo", "Whisper Large v3 Turbo"],
  "parakeet:csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8": ["parakeet_v3", "Parakeet TDT 0.6B v3"],
};

const whisperLanguages = new Set("en zh de es ru ko fr ja pt tr pl ca nl ar sv it id hi fi vi he uk el ms cs ro da hu ta no th ur hr bg lt la mi ml cy sk te fa lv bn sr az sl kn et mk br eu is hy ne mn bs kk sq sw gl mr pa si km sn yo so af oc ka be tg sd gu am yi lo uz fo ht ps tk nn mt sa lb my bo tl mg as tt haw ln ha ba jw su yue".split(" "));
export function whisperOptions(id: string) {
  if (!id.startsWith("whisper:") || /\.en$|whisper-distil-/.test(id)) return [];
  return [...whisperLanguages];
}

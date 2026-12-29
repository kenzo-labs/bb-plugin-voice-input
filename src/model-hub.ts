import type { EngineId } from "./contract.ts";

// A stream owns the whole dictation. File services keep their own engine.
export const streamIds = ["tinyasr"] as const;
export const streamLanguages = ["auto", "ru", "en", "uk"] as const;
export const streamPlaces = ["device", "server"] as const;
export type StreamPlace = typeof streamPlaces[number];
export const tinyModel = {
  id: "tinyasr", kind: "stream", title: "TinyASR", places: streamPlaces, languages: streamLanguages,
} as const;
export const models = [
  tinyModel,
  { id: "whisper", kind: "machine" },
  { id: "gigaam", kind: "machine" },
  { id: "groq", kind: "cloud" },
  { id: "openai", kind: "cloud" },
  { id: "google", kind: "cloud" },
] as const satisfies readonly ({ id: EngineId; kind: "machine" | "cloud" } | {
  id: typeof streamIds[number]; kind: "stream"; title: string;
  places: readonly StreamPlace[]; languages: readonly string[];
})[];

export function modelPatch(id: typeof models[number]["id"]): Record<string, string | boolean> {
  const model = models.find(item => item.id === id)!;
  return model.kind === "stream" ? { streamModel: model.id, livePreview: true }
    : { streamModel: "", engine: model.id, livePreview: false };
}

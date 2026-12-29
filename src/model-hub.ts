// One entry per selectable deployment. The file transcription service is separate.
export const streamIds = ["tinyasr"] as const;
export const streamLanguages = ["auto", "ru", "en", "uk"] as const;
export const streamPlaces = ["device", "server"] as const;
export type StreamPlace = typeof streamPlaces[number];

export const models = streamPlaces.map(place => ({
  id: streamIds[0], title: "TinyASR", place, languages: streamLanguages,
}));

export function modelPatch(model: typeof models[number]) {
  return { streamModel: model.id, tinyPlace: model.place };
}

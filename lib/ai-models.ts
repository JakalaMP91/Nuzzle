// Which model answers which AI function. Each person chooses for themselves in the settings.
export const aiFunctions = {
  recipe: { label: "Rezeptimport", hint: "Links, die Nuzzle nicht selbst lesen kann, wertet immer Gemini aus." },
  meal: { label: "Mahlzeiten aus Foto, Text und Sprache", hint: "Mit Savant schreibt zuerst Whisper bei Cloudflare deine Aufnahme auf Deutsch mit. Links wertet immer Gemini aus." },
  nutrition: { label: "Nährwerte", hint: "" },
  analysis: { label: "Musteranalyse im Tagebuch", hint: "Übermittelt die ausgewählten Gesundheitsangaben an den gewählten Anbieter." },
} as const;
export const aiModelLabels = { savant: "Savant 1.5", gemini: "Gemini 3.5 Flash-Lite" } as const;
export type AiFunction = keyof typeof aiFunctions;
export type AiModel = keyof typeof aiModelLabels;
/** Gemini can listen itself ("direct"); Savant always needs the Whisper transcript. */
export type AiSpeech = "direct" | "whisper";
export type AiModels = Record<AiFunction, AiModel> & { speech: AiSpeech };

export function validAiModels(value: unknown): value is Partial<AiModels> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.entries(value).every(([key, model]) => key === "speech" ? model === "direct" || model === "whisper" : Object.hasOwn(aiFunctions, key) && typeof model === "string" && Object.hasOwn(aiModelLabels, model));
}

export function aiModels(value: unknown): AiModels {
  return { recipe: "savant", meal: "savant", nutrition: "savant", analysis: "savant", speech: "direct", ...(validAiModels(value) ? value : {}) };
}

/** Throws when the choice cannot be read, so data never goes to a provider the person has deselected. */
export async function readAiModels(db: D1Database | undefined, person: string): Promise<AiModels> {
  if (!db) throw new Error("Datenbank fehlt");
  const row = await db.prepare("SELECT data FROM diary_entry WHERE person = ? AND kind = 'profile' AND deleted = 0").bind(person).first<{ data: string }>();
  return aiModels(row ? (JSON.parse(row.data) as { aiModels?: unknown }).aiModels : undefined);
}

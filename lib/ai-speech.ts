export type SpeechBinding = { run(model: string, input: Record<string, unknown>): Promise<unknown> };

/** German speech to text on Cloudflare. Language and vocabulary are fixed, so dialect or pauses do not switch the language. */
export async function transcribeGerman(ai: SpeechBinding, audio: string): Promise<string> {
  const result = await ai.run("@cf/openai/whisper-large-v3-turbo", {
    audio, language: "de", task: "transcribe", vad_filter: true, condition_on_previous_text: false,
    initial_prompt: "Beschreibung einer Mahlzeit auf Deutsch mit Zutaten und Mengen, zum Beispiel Gramm, Esslöffel und Scheiben.",
  }) as { text?: unknown } | null;
  return typeof result?.text === "string" ? result.text.trim() : "";
}

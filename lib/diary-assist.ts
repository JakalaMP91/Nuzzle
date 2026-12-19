import type { Entry, Person } from "./diary-model";
import type { Ingredient } from "./diary-ingredient.ts";
import { mealPortionFactor, mealPortionLabel, portionIngredientQuantity } from "./diary-portion.ts";
export type { Ingredient } from "./diary-ingredient.ts";

export const analysisCategories = {
  meal: "Mahlzeiten", symptom: "Symptome", checkin: "Tagesabschlüsse",
  stress: "Stress", sleep: "Schlaf", medication: "Medikamente",
} as const;
export type AnalysisCategory = keyof typeof analysisCategories;
export type Selection = { from: string; to: string; categories: AnalysisCategory[]; symptom: string; notes: boolean };
export type Estimate = { min: number; max: number };
export type Nutrition = Partial<Record<"energyKcal" | "carbsG" | "fatG" | "proteinG", number | Estimate>> & { stale?: boolean };
export type Proposal = { title: string; ingredients: Ingredient[]; source: string; nutrition?: Nutrition };
export type Finding = { observation: string; evidence: string[]; interval: string; uncertainty: string; alternatives: string };

export function selectionEntries(entries: Entry[], person: Person, selection: Selection, today: string) {
  return entries.filter(entry => {
    if (entry.person !== person || !selection.categories.includes(entry.kind as AnalysisCategory)) return false;
    if (entry.kind === "symptom" && selection.symptom && entry.title !== selection.symptom) return false;
    const start = entry.at.slice(0, 10);
    const end = entry.kind === "symptom" ? String(entry.data.end || (entry.data.ongoing ? today : start)).slice(0, 10) : start;
    return start <= selection.to && end >= selection.from;
  }).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}

// Use a field allowlist so a future editor cannot silently add private text to Gemini requests.
const allowedFields: Partial<Record<Entry["kind"], string[]>> = {
  meal: ["portion"], symptom: ["severity", "end", "durationHours", "ongoing", "bristol", "stoolAt"], medication: ["dose", "unit"],
  stress: ["level"], sleep: ["hours", "quality"], checkin: ["status"],
};
export function analysisPayload(entries: Entry[], includeNotes: boolean) {
  return entries.map((entry, index) => {
    const fields: Record<string, unknown> = {};
    for (const key of allowedFields[entry.kind] ?? []) {
      if (["number", "string", "boolean"].includes(typeof entry.data[key])) fields[key] = entry.data[key];
    }
    const portion = entry.kind === "meal" ? mealPortionFactor(entry.data) : 1;
    const portionLabel = entry.kind === "meal" ? mealPortionLabel(entry.data) : "";
    if (portionLabel) fields.portion = portionLabel;
    if (entry.kind === "meal" && Array.isArray(entry.data.ingredients)) {
      fields.ingredients = entry.data.ingredients.filter(item => item && item.status === "confirmed")
        .map(item => {
          const quantity = portion === 1 ? item : portionIngredientQuantity(item, portion);
          return { name: String(item.name), amount: String(quantity.amount ?? ""),
            ...(typeof quantity.unit === "string" && { unit: quantity.unit }), ...(quantity.estimated === true && { estimated: true }) };
        });
      // Free-form deviations may negate the recipe ingredients and contain private notes.
      // Without explicit inclusion the base ingredients cannot establish personal exposure.
      if (entry.data.deviation) {
        fields.ingredients = [];
        fields.personalVariation = true;
        if (includeNotes) fields.deviation = entry.data.deviation;
      }
    }
    if (includeNotes) {
      for (const key of ["note", "reason"]) if (typeof entry.data[key] === "string") fields[key] = entry.data[key];
    }
    return { ref: String(index + 1), kind: entry.kind, title: entry.title,
      at: entry.kind === "symptom" && entry.data.dateOnly === true ? entry.at.slice(0, 10) : entry.at, fields };
  });
}

export function resolveEvidence(findings: Finding[], entries: Entry[]): Finding[] {
  return findings.flatMap(finding => {
    const indices = [...new Set(finding.evidence)];
    if (!indices.length || indices.some(ref => !/^[1-9]\d*$/.test(ref) || !entries[Number(ref) - 1])) return [];
    return [{ ...finding, evidence: indices.map(ref => entries[Number(ref) - 1].id) }];
  });
}

export function selectionVersion(entries: Entry[]) {
  return entries.map(entry => [entry.id, entry.revision]);
}

export function berlinNow(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date).replace(" ", "T");
}

export function daysBefore(day: string, days: number) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

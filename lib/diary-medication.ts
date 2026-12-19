import type { Entry } from "./diary-model.ts";

export const mealOccasions = { breakfast: "Frühstück", lunch: "Mittagessen", dinner: "Abendessen" } as const;
export const mealStarts = { breakfast: "06:00", lunch: "12:00", dinner: "17:00" } as const;
export const intakeRelations = { before: "Vor der Mahlzeit", with: "Zur Mahlzeit", after: "Nach der Mahlzeit" } as const;
export const maxMedicationPresets = 20;

export type MealOccasion = keyof typeof mealOccasions;
export type IntakeRelation = keyof typeof intakeRelations;
export type MedicationPreset = { id: string; name: string; dose: string; unit: string } & (
  { when: "manual" } | { when: "clock"; time: string } | { when: MealOccasion | "everyMeal"; relation: IntakeRelation; remindFrom?: string }
);

export function isMedicationPreset(value: unknown): value is MedicationPreset {
  if (!value || typeof value !== "object") return false;
  const { id, name, dose, unit, when, time, relation, remindFrom } = value as Record<string, unknown>;
  return typeof id === "string" && /^[a-zA-Z0-9-]{1,48}$/.test(id) &&
    typeof name === "string" && Boolean(name.trim()) && name.length <= 160 &&
    typeof dose === "string" && Boolean(dose.trim()) && dose.length <= 60 &&
    typeof unit === "string" && unit.length <= 40 &&
    (when === "manual" || (when === "clock" ? typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) :
      typeof when === "string" && (when === "everyMeal" || Object.hasOwn(mealOccasions, when)) &&
      typeof relation === "string" && Object.hasOwn(intakeRelations, relation) &&
      (remindFrom === undefined || typeof remindFrom === "string" && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(remindFrom))));
}

export function medicationPresets(value: unknown): MedicationPreset[] {
  return Array.isArray(value) ? value.filter(isMedicationPreset) : [];
}

export function mealOccasion(at: string): MealOccasion | undefined {
  const hour = Number(at.slice(11, 13));
  if (hour >= 6 && hour < 12) return "breakfast";
  if (hour >= 12 && hour < 17) return "lunch";
  if (hour >= 17 && hour < 24) return "dinner";
}

export function presetForOccasion(preset: MedicationPreset, occasion: MealOccasion) {
  return preset.when === occasion || preset.when === "everyMeal";
}

export function partnerMedicationPreset(preset: MedicationPreset): MedicationPreset {
  if (preset.when === "manual") return { id: preset.id, name: preset.name, dose: preset.dose, unit: preset.unit, when: "manual" };
  if (preset.when === "clock") return { id: preset.id, name: preset.name, dose: preset.dose, unit: preset.unit, when: "clock", time: preset.time };
  return { id: preset.id, name: preset.name, dose: preset.dose, unit: preset.unit, when: preset.when, relation: preset.relation };
}

export function medicationTiming(preset: MedicationPreset): string {
  if (preset.when === "manual") return "Ohne festen Zeitpunkt";
  if (preset.when === "clock") return preset.time + " Uhr";
  if (preset.when === "everyMeal") return { before: "Vor jeder Mahlzeit", with: "Zu jeder Mahlzeit", after: "Nach jeder Mahlzeit" }[preset.relation];
  const meal = mealOccasions[preset.when];
  if (preset.relation === "with") return "Zum " + meal;
  return (preset.relation === "before" ? "Vor dem " : "Nach dem ") + meal;
}

export function medicationPresetLabel(preset: MedicationPreset): string {
  return [preset.name, [preset.dose, preset.unit].filter(Boolean).join(" "), medicationTiming(preset)].join(" · ");
}

export function medicationForMeal(meal: Entry, preset: MedicationPreset): Entry {
  return {
    id: meal.id + ":med:" + preset.id, person: meal.person, at: meal.at, kind: "medication", title: preset.name, revision: 0,
    data: { dose: preset.dose, unit: preset.unit, reason: medicationTiming(preset), presetId: preset.id, mealId: meal.id },
  };
}

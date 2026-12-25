import { taskDueAt } from "./task-reminders.ts";
import { isMedicationPreset, maxMedicationPresets, type MedicationPreset } from "./diary-medication.ts";
import { validSymptomColors } from "./diary-symptom-colors.ts";
import { isPortionFraction, isPortionMultiplier } from "./diary-portion.ts";
import { mealTemplateFields } from "./diary-meal-favorites.ts";
import { isHeadacheDetails, isHeadacheTitle, isSymptomImpact } from "./diary-symptom-details.ts";
import { activityKinds, isActivityName, validActivityDetails, validActivityPresets } from "./diary-activity.ts";
import { validSymptomReminders } from "./diary-symptom-reminders.ts";
import { validHiddenDiaryKinds } from "./diary-tracking.ts";
import { validAiModels } from "./ai-models.ts";

export type Person = "PersonB" | "PersonA";
export const diaryKinds = ["meal", "symptom", "stress", "sleep", "medication", "stool", ...activityKinds, "checkin", "profile", "reminder", "analysis"] as const;
export type Kind = typeof diaryKinds[number];
export const shareableKinds: readonly Kind[] = ["meal", "symptom", "stress", "sleep", "medication", "stool", ...activityKinds, "checkin"];

export type Entry = {
  id: string;
  person: Person;
  kind: Kind;
  at: string;
  title: string;
  data: Record<string, unknown>;
  revision: number;
  editable?: boolean;
  pairedMeal?: boolean;
  symptomColor?: string;
};

export type DiaryState = {
  person: Person;
  partner: Person;
  entries: Entry[];
  shared: Kind[];
  partnerShared: Kind[];
  sharingRevision: number;
  allowPartnerMeals: boolean;
  canWritePartnerMeals: boolean;
  allowPartnerMedications: boolean;
  canWritePartnerMedications: boolean;
  allowPartnerSymptoms: boolean;
  canWritePartnerSymptoms: boolean;
  partnerMedicationPresets: MedicationPreset[];
};

export function partnerOf(person: Person): Person {
  return person === "PersonB" ? "PersonA" : "PersonB";
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function isDiaryTime(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return false;
  return taskDueAt({ dueDate: value.slice(0, 10), dueTime: value.slice(11) }) !== null;
}

function validFieldTree(value: unknown, depth = 0): boolean {
  if (depth > 10) return false;
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "string") return value.length <= 16000;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.length <= 2048 && value.every(item => validFieldTree(item, depth + 1));
  return object(value) && Object.entries(value).every(([key, item]) =>
    key.length <= 128 && !["__proto__", "constructor", "prototype"].includes(key) && validFieldTree(item, depth + 1));
}

function numberIn(value: unknown, min: number, max: number, whole = false): boolean {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max &&
    (!whole || Number.isInteger(value));
}

function optionalStrings(data: Record<string, unknown>, keys: string[]): boolean {
  return keys.every(key => data[key] == null || typeof data[key] === "string");
}

function validMeal(data: Record<string, unknown>): boolean {
  if (!optionalStrings(data, ["groupId", "source", "sourceUrl", "recipeId", "deviation", "portion", "note"])) return false;
  if (data.portionFraction != null && !isPortionFraction(data.portionFraction)) return false;
  if (data.portionMultiplier != null && (!isPortionMultiplier(data.portionMultiplier) || data.portionFraction != null)) return false;
  if (data.ingredients != null && (!Array.isArray(data.ingredients) || !data.ingredients.every(i =>
    object(i) && typeof i.name === "string" && i.name.trim() &&
    ["confirmed", "suspected", "unclear", "rejected"].includes(String(i.status)) && optionalStrings(i, ["amount", "unit", "detail"]) &&
    (i.estimated == null || typeof i.estimated === "boolean")))) return false;
  if (data.nutrition == null) return true;
  if (!object(data.nutrition)) return false;
  return Object.entries(data.nutrition).every(([key, range]) => key === "stale" ? typeof range === "boolean" :
    ["energyKcal", "proteinG", "fatG", "carbsG"].includes(key) &&
    (typeof range === "number" ? range >= 0 : object(range) &&
      typeof range.min === "number" && typeof range.max === "number" && range.min >= 0 && range.max >= range.min));
}

function validReminder(data: Record<string, unknown>): boolean {
  const clock = (v: unknown) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  return ["daily", "afterMeal", "medication"].includes(String(data.mode)) &&
    (data.mode === "afterMeal" ? numberIn(data.delayMinutes, 1, 1440, true) : clock(data.time)) &&
    [data.quietStart, data.quietEnd].every(v => v == null || v === "" || clock(v)) &&
    (data.paused == null || typeof data.paused === "boolean") &&
    (data.snoozeUntil == null || data.snoozeUntil === "" || isDiaryTime(data.snoozeUntil));
}

function validMealFavorites(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  for (const favorite of value) {
    if (!object(favorite) || typeof favorite.id !== "string" || !/^[a-zA-Z0-9-]{1,64}$/.test(favorite.id) ||
      typeof favorite.title !== "string" || !favorite.title.trim() || favorite.title.trim().length > 500 ||
      !object(favorite.data) || !Object.keys(favorite.data).every(key => mealTemplateFields.some(field => field === key)) ||
      !validMeal(favorite.data) || ids.has(favorite.id)) return false;
    ids.add(favorite.id);
  }
  return true;
}

function validKindData(kind: Kind, data: Record<string, unknown>, at: string, title: string): boolean {
  if (!optionalStrings(data, ["note"])) return false;
  switch (kind) {
    case "meal": return validMeal(data);
    case "checkin": return ["free", "symptoms", "incomplete"].includes(String(data.status));
    case "stress": return numberIn(data.level, 0, 10, true);
    case "sleep": return (data.hours != null || data.quality != null) &&
      (data.hours == null || numberIn(data.hours, 0, 24)) && (data.quality == null || numberIn(data.quality, 1, 5, true));
    case "medication": return optionalStrings(data, ["dose", "unit", "reason", "presetId", "mealId"]);
    case "stool": return numberIn(data.bristol, 1, 7, true);
    case "sport":
    case "treatment": return isActivityName(title) && validActivityDetails(kind, data);
    case "profile": return (data.focus == null || ["Magen", "Darm", "Beides"].includes(String(data.focus))) &&
      (data.symptomColors == null || validSymptomColors(data.symptomColors)) &&
      (data.symptomReminders === undefined || validSymptomReminders(data.symptomReminders)) &&
      (data.hiddenDiaryKinds === undefined || validHiddenDiaryKinds(data.hiddenDiaryKinds)) &&
      (data.aiModels === undefined || validAiModels(data.aiModels)) &&
      (data.mealFavorites == null || validMealFavorites(data.mealFavorites)) &&
      (data.activityPresets === undefined || validActivityPresets(data.activityPresets)) &&
      [data.favorites, data.medTemplates].every(items => items == null || (Array.isArray(items) && items.every(i => typeof i === "string"))) &&
      (data.medicationPresets == null || Array.isArray(data.medicationPresets) && data.medicationPresets.length <= maxMedicationPresets &&
        data.medicationPresets.every(isMedicationPreset) && new Set(data.medicationPresets.map(preset => preset.id)).size === data.medicationPresets.length);
    case "reminder": return validReminder(data);
    case "symptom": return numberIn(data.severity, 0, 10, true) &&
      (data.durationHours == null || data.ongoing !== true && numberIn(data.durationHours, 0, 24) && data.durationHours !== 0) &&
      (data.dateOnly == null || typeof data.dateOnly === "boolean" && (data.dateOnly === false || at.endsWith("T00:00"))) &&
      (data.ongoing == null || typeof data.ongoing === "boolean") &&
      (data.ongoingSince === undefined || numberIn(data.ongoingSince, 1, 8_640_000_000_000_000, true)) &&
      (data.end == null || data.end === "" || (isDiaryTime(data.end) && data.end >= at && data.ongoing !== true)) &&
      (data.bristol == null || numberIn(data.bristol, 1, 7, true)) &&
      (data.impact === undefined || isSymptomImpact(data.impact)) &&
      (data.headache === undefined || isHeadacheTitle(title) && isHeadacheDetails(data.headache)) &&
      (data.stoolAt == null || data.stoolAt === "" || isDiaryTime(data.stoolAt)) && optionalStrings(data, ["mealId"]);
    case "analysis": return true;
  }
}

export function parseDiaryEntry(value: unknown): Entry | null {
  if (!object(value)) return null;
  const { id, person, kind, at, title, data, revision } = value;
  if (typeof id !== "string" || !/^[a-zA-Z0-9._:-]{1,160}$/.test(id)
    || (person !== "PersonB" && person !== "PersonA") || !diaryKinds.includes(kind as Kind)
    || !isDiaryTime(at) || typeof title !== "string" || !title.trim() || title.trim().length > 500
    || !object(data) || !validFieldTree(data) || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) return null;
  if (!validKindData(kind as Kind, data, at, title)) return null;
  const parsedData = { ...data };
  if (kind === "symptom" && parsedData.ongoing !== true) delete parsedData.ongoingSince;
  return { id, person, kind: kind as Kind, at, title: title.trim(), data: parsedData, revision };
}

// Only these entries represent a single mutable state. A finished symptom can recur.
export function diaryUniqueKey(entry: Entry): string | null {
  if (entry.kind === "checkin") return entry.at.slice(0, 10);
  if (entry.kind === "profile") return "profile";
  if (entry.kind === "symptom" && entry.data.ongoing === true)
    return entry.title.normalize("NFKC").toLocaleLowerCase("de-DE").replace(/\s+/g, " ");
  return null;
}

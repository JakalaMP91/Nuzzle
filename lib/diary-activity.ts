export const activityKinds = ["sport", "treatment"] as const;
export type ActivityKind = typeof activityKinds[number];
export const activityTitleLimit = 160;
export const maxActivityPresets = 40;
export type ActivityDetails = {
  durationMinutes?: number;
  intensity?: number;
  effect?: number;
  improvedSymptom?: string;
};
export type ActivityPreset = ActivityDetails & { id: string; kind: ActivityKind; title: string };

export function isActivityKind(kind: unknown): kind is ActivityKind {
  return kind === "sport" || kind === "treatment";
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isActivityName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= activityTitleLimit;
}

const isDuration = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const isRating = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 10;

export function validActivityDetails(kind: ActivityKind, data: Record<string, unknown>, template = false) {
  if (!(template && data.durationMinutes === undefined) && !isDuration(data.durationMinutes)) return false;
  if (kind === "sport") {
    return (template && data.intensity === undefined || isRating(data.intensity)) && data.effect === undefined && data.improvedSymptom === undefined;
  }
  return data.intensity === undefined && (data.effect === undefined || isRating(data.effect)) &&
    (data.improvedSymptom === undefined || isActivityName(data.improvedSymptom));
}

function isActivityPreset(value: unknown): value is ActivityPreset {
  return isObject(value) && typeof value.id === "string" && /^[a-zA-Z0-9-]{1,48}$/.test(value.id) &&
    isActivityKind(value.kind) && isActivityName(value.title) && Object.keys(value).every(key =>
      ["id", "kind", "title", "durationMinutes", "intensity", "effect", "improvedSymptom"].includes(key)) &&
    validActivityDetails(value.kind, value, true);
}

export function validActivityPresets(value: unknown): boolean {
  return Array.isArray(value) && value.length <= maxActivityPresets && value.every(isActivityPreset) &&
    new Set(value.map(preset => preset.id)).size === value.length;
}

export function activityPresets(value: unknown): ActivityPreset[] {
  return Array.isArray(value) ? value.filter(isActivityPreset) : [];
}

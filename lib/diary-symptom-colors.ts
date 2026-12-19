import type { Entry, Person } from "./diary-model.ts";

export const symptomColorKey = (name: string) => name.normalize("NFKC").trim().toLocaleLowerCase("de-DE").replace(/\s+/g, " ");
export const isSymptomColor = (value: unknown): value is string => typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value);

export function validSymptomColors(value: unknown): value is Record<string, string> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length <= 100 &&
    Object.entries(value).every(([name, color]) => name.length > 0 && name.length <= 120 && name === symptomColorKey(name) && isSymptomColor(color)));
}

export function colorForSymptom(colors: unknown, title: string) {
  const key = symptomColorKey(title);
  return validSymptomColors(colors) && Object.hasOwn(colors, key) ? colors[key] : undefined;
}

// Assign a stable pseudo-random hue without writing to a profile on every new symptom.
export function automaticSymptomColor(person: Person, title: string) {
  let hash = 2166136261;
  for (const character of person + ":" + symptomColorKey(title)) {
    hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
  }
  const hue = (hash >>> 0) % 360;
  const lightness = 0.46;
  const chroma = 0.64 * lightness;
  const channels = [0, 8, 4].map(offset => {
    const position = (offset + hue / 30) % 12;
    const value = lightness - chroma * Math.max(-1, Math.min(position - 3, 9 - position, 1));
    return Math.round(value * 255).toString(16).padStart(2, "0");
  });
  return "#" + channels.join("");
}

function entryColor(entry: Entry) {
  return isSymptomColor(entry.symptomColor) ? entry.symptomColor.toLowerCase() : automaticSymptomColor(entry.person, entry.title);
}

function strength(entry: Entry) {
  return typeof entry.data.severity === "number" ? Math.max(0, Math.min(10, entry.data.severity)) : 0;
}
function tinted(color: string, severity: number) {
  return "color-mix(in srgb, " + color + " " + (17 + severity * 5) + "%, var(--card))";
}
export function symptomTint(entry: Entry) {
  return entry.kind === "symptom" ? tinted(entryColor(entry), strength(entry)) : undefined;
}
export function symptomDayBackground(entries: Entry[]) {
  const colors = new Map<string, number>();
  for (const entry of entries) {
    if (entry.kind !== "symptom") continue;
    const color = entryColor(entry);
    colors.set(color, Math.max(colors.get(color) ?? 0, strength(entry)));
  }
  const slices = [...colors];
  if (!slices.length) return undefined;
  if (slices.length === 1) {
    const solid = tinted(...slices[0]);
    return "linear-gradient(" + solid + ", " + solid + ")";
  }
  return "conic-gradient(" + slices.map(([color, severity], index) =>
    tinted(color, severity) + " " + (100 * index / slices.length) + "% " + (100 * (index + 1) / slices.length) + "%").join(", ") + ")";
}

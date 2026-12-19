import type { Person } from "./diary-model.ts";

export const cycleKinds = { period: "Menstruation", spotting: "Schmierblutung" } as const;
export const cycleFlows = { light: "Leicht", medium: "Mittel", heavy: "Stark" } as const;
export const cycleSymptoms = ["Krämpfe", "Bauchbeschwerden", "Brustspannen", "Müdigkeit", "Stimmungsschwankungen"] as const;

export type CycleEntry = {
  id: string;
  revision: number;
  kind: keyof typeof cycleKinds;
  start: string;
  flow: keyof typeof cycleFlows | null;
  symptoms: string[];
  note: string;
};

export type CycleSnapshot = { person: Person; enabled: boolean; revision: number; hasEntries: boolean; entries: CycleEntry[] };
export type CycleChange =
  | { action: "enabled"; enabled: boolean; revision: number }
  | { action: "save"; entry: CycleEntry; settingsRevision: number }
  | { action: "delete"; id: string; revision: number; settingsRevision: number }
  | { action: "erase"; revision: number };

export const cycleId = (value: unknown): value is string => typeof value === "string" && /^[a-zA-Z0-9-]{1,64}$/.test(value);
export const cycleRevision = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const timestamp = (day: string) => Date.parse(day + "T00:00:00Z");
export const cycleDay = (value: unknown): value is string => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= "0100-01-01" &&
  Number.isFinite(timestamp(value)) && new Date(timestamp(value)).toISOString().slice(0, 10) === value;

export function parseCycleEntry(value: unknown, today: string): CycleEntry | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { id, revision, kind, start, end, flow, symptoms, note } = value as Record<string, unknown>;
  if (!cycleId(id) || !cycleRevision(revision) || kind !== "period" && kind !== "spotting" ||
    !cycleDay(start) || start > today || end != null || kind === "spotting" && flow !== null ||
    flow !== null && (typeof flow !== "string" || !Object.hasOwn(cycleFlows, flow)) ||
    !Array.isArray(symptoms) || symptoms.length > cycleSymptoms.length ||
    !symptoms.every(symptom => cycleSymptoms.some(label => label === symptom)) ||
    typeof note !== "string" || note.length > 2000) return null;
  return { id, revision, kind, start, flow: flow as CycleEntry["flow"], symptoms: [...new Set<string>(symptoms)], note: note.trim() };
}

export function cycleDayLabel(entry: CycleEntry, begins = false) {
  if (entry.kind === "spotting") return cycleKinds.spotting;
  const name = begins ? "Menstruationsbeginn" : cycleKinds.period;
  return entry.flow ? name + " · " + cycleFlows[entry.flow] : name;
}

export const daysBetween = (start: string, end: string) => (timestamp(end) - timestamp(start)) / 86_400_000;
const plusDays = (day: string, amount: number) => new Date(timestamp(day) + amount * 86_400_000).toISOString().slice(0, 10);

export function cycleHistory(entries: CycleEntry[]) {
  const periods = entries.filter(entry => entry.kind === "period").sort((a, b) => a.start.localeCompare(b.start));
  const knownDays = new Set(entries.map(entry => entry.start));
  const groups: { entry: CycleEntry; last: string; bleedingDays: number; missing: string[] }[] = [];
  for (const entry of periods) {
    const previous = groups.at(-1);
    const gap = previous ? daysBetween(previous.last, entry.start) : Infinity;
    const missing = gap === 2 ? plusDays(entry.start, -1) : null;
    if (previous && (gap === 1 || missing && !knownDays.has(missing))) {
      previous.last = entry.start;
      previous.bleedingDays++;
      if (missing) previous.missing.push(missing);
    } else {
      groups.push({ entry, last: entry.start, bleedingDays: 1, missing: [] });
    }
  }
  return groups.map((group, index) => {
    const nextStart = groups[index + 1]?.entry.start;
    return { ...group, nextStart, cycleDays: nextStart ? daysBetween(group.entry.start, nextStart) : null };
  }).reverse();
}

export type CycleDayState = {
  period?: CycleEntry;
  spotting?: CycleEntry;
  begins?: boolean;
  missing?: boolean;
  expected?: boolean;
  fertile?: boolean;
  ovulation?: boolean;
};

export function cycleDayLabels(state: CycleDayState | undefined) {
  if (!state) return [];
  return [
    state.period && cycleDayLabel(state.period, state.begins),
    state.spotting && cycleKinds.spotting,
    state.missing && "Möglicher Blutungstag (Eintrag fehlt)",
    state.expected && "Erwarteter Blutungstag",
    state.ovulation && "Geschätzter Eisprung",
    state.fertile && "Geschätzte erhöhte Fruchtbarkeit",
  ].filter((label): label is string => typeof label === "string");
}

export function cycleDayNumber(day: string, today: string, startsNewestFirst: readonly string[]): number | undefined {
  if (day > today) return undefined;
  const start = startsNewestFirst.find(date => date <= day);
  return start ? daysBetween(start, day) + 1 : undefined;
}

export function cycleCalendar(entries: CycleEntry[], today: string) {
  const days = new Map<string, CycleDayState>();
  const history = cycleHistory(entries);
  const startsNewestFirst = history.map(period => period.entry.start);
  const mark = (date: string, patch: CycleDayState) => days.set(date, { ...days.get(date), ...patch });
  for (const entry of entries) mark(entry.start, { [entry.kind]: entry });
  for (const period of history) {
    mark(period.entry.start, { begins: true });
    for (const day of period.missing) mark(day, { missing: true });
  }

  const lengths = history.slice(1, 7).flatMap(period => period.cycleDays === null ? [] : [period.cycleDays]).sort((a, b) => a - b);
  const min = lengths[0];
  const max = lengths.at(-1) ?? 0;
  if (lengths.length < 3 || min < 21 || max > 45 || max - min > 7) return { days, startsNewestFirst, forecast: false };

  const last = history[0].entry.start;
  const median = Math.round((lengths[Math.floor(lengths.length / 2)] + lengths[Math.floor((lengths.length - 1) / 2)]) / 2);
  const project = (offset: number, patch: CycleDayState) => {
    const day = plusDays(last, offset);
    if (day >= today && !days.get(day)?.period && !days.get(day)?.missing) mark(day, patch);
  };
  for (let offset = min; offset <= max; offset++) project(offset, { expected: true });
  for (let offset = min - 19; offset <= max - 14; offset++) project(offset, { fertile: true });
  project(median - 14, { ovulation: true });
  return { days, startsNewestFirst, forecast: plusDays(last, max) >= today };
}

export function cycleReportRows(entries: CycleEntry[], from: string, to: string, includeNotes: boolean) {
  const headers = ["Datum", "Eintrag", "Stärke", "Beschwerden", ...(includeNotes ? ["Notiz"] : [])];
  const rows = entries.filter(entry => entry.start <= to && entry.start >= from)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map(entry => [entry.start, cycleKinds[entry.kind], entry.flow ? cycleFlows[entry.flow] : "",
      entry.symptoms.join(", "), ...(includeNotes ? [entry.note] : [])]);
  return { headers, rows };
}

export function cycleCsv({ headers, rows }: ReturnType<typeof cycleReportRows>) {
  const cell = (text: string) => {
    const safe = /^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + [headers, ...rows].map(row => row.map(cell).join(";")).join("\r\n");
}

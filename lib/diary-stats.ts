import type { Entry, Person } from "./diary-model";
import { taskDueAt } from "./task-reminders.ts";
import { activityKinds } from "./diary-activity.ts";

const dayMs = 86_400_000;
export type Period = { start: string; end: string };
export const kindLabels = {
  meal: "Mahlzeit", symptom: "Symptom", stress: "Stress", sleep: "Schlaf", medication: "Medikament", stool: "Stuhlgang",
  sport: "Sport", treatment: "Medizinische Behandlung",
  checkin: "Tagesabschluss", profile: "Profil", reminder: "Erinnerung", analysis: "Musteranalyse",
} as const;
export const recordKinds = ["meal", "symptom", "stress", "sleep", "medication", "stool", ...activityKinds, "checkin"] as const;
export const checkinLabels = { free: "Beschwerdefrei", symptoms: "Beschwerden erfasst", incomplete: "Unvollständig" } as const;

const dayStamp = (day: string) => Date.parse(day + "T12:00:00Z");
const isoDay = (stamp: number) => new Date(stamp).toISOString().slice(0, 10);
export const shiftDay = (day: string, count: number) => isoDay(dayStamp(day) + count * dayMs);
export const spanDays = ({ start, end }: Period) => Math.round((dayStamp(end) - dayStamp(start)) / dayMs) + 1;
export const germanDay = (day: string) => day.split("-").reverse().join(".");
export function berlinToday() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
}
export function calendarPeriod(day: string, unit: "week" | "month", step = 0): Period {
  const date = new Date(dayStamp(day));
  if (unit === "week") {
    const start = shiftDay(day, step * 7 - (date.getUTCDay() + 6) % 7);
    return { start, end: shiftDay(start, 6) };
  }
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + step);
  const start = isoDay(date.getTime());
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return { start, end: isoDay(date.getTime()) };
}
export function previousPeriod(period: Period): Period {
  return { start: shiftDay(period.start, -spanDays(period)), end: shiftDay(period.start, -1) };
}
export type DiaryDay = { date: string; entries: Entry[]; symptoms: Entry[]; started: Entry[]; meals: number; hasRecords: boolean };
export function lastSymptomDay(entry: Entry, today: string): string {
  const first = entry.at.slice(0, 10);
  if (typeof entry.data.end === "string" && entry.data.end > entry.at) {
    return entry.data.end.endsWith("T00:00") ? shiftDay(entry.data.end.slice(0, 10), -1) : entry.data.end.slice(0, 10);
  }
  return entry.data.ongoing === true && today > first ? today : first;
}
export function inPeriod(entry: Entry, period: Period, today: string) {
  const first = entry.at.slice(0, 10);
  return first <= period.end && (entry.kind === "symptom" ? lastSymptomDay(entry, today) : first) >= period.start;
}
export function daysForPerson(entries: Entry[], person: Person, period: Period, today: string, symptom = ""): DiaryDay[] {
  const days = new Map<string, DiaryDay>();
  const count = spanDays(period);
  for (let i = 0; i < count; i++) {
    const date = shiftDay(period.start, i);
    days.set(date, { date, entries: [], symptoms: [], started: [], meals: 0, hasRecords:false });
  }
  for (const entry of entries) {
    if (entry.person !== person || !(recordKinds as readonly string[]).includes(entry.kind) || !inPeriod(entry, period, today)) continue;
    const first = entry.at.slice(0, 10);
    const started = days.get(first);
    const matches = entry.kind !== "symptom" || !symptom || symptom === entry.title;
    if (started) started.hasRecords = true;
    if (started && matches) {
      started.entries.push(entry);
      if (entry.kind === "meal") started.meals++;
      if (entry.kind === "symptom") started.started.push(entry);
    }
    if (entry.kind === "symptom") {
      const last = lastSymptomDay(entry, today);
      for (let date = first < period.start ? period.start : first; date <= period.end && date <= last; date = shiftDay(date, 1)) {
        const day = days.get(date);
        if (day) { day.hasRecords = true; if (matches) day.symptoms.push(entry); }
      }
    }
  }
  return Array.from(days.values());
}
export function symptomStats(days: DiaryDay[]) {
  const started = days.flatMap(day => day.started);
  const strengths = started.flatMap(entry => typeof entry.data.severity === "number" ? [entry.data.severity] : []);
  const affected = days.filter(day => day.symptoms.length > 0);
  const durations: number[] = [];
  let running = 0;
  for (const entry of started) {
    if (entry.data.ongoing === true) { running++; continue; }
    if (typeof entry.data.durationHours === "number") { durations.push(entry.data.durationHours * 60); continue; }
    if (entry.data.dateOnly === true || typeof entry.data.end !== "string") continue;
    const instant = (at: string) => taskDueAt({ dueDate: at.slice(0, 10), dueTime: at.slice(11, 16) });
    const start = instant(entry.at);
    const end = instant(entry.data.end);
    if (start !== null && end !== null && end >= start) durations.push((end - start) / 60_000);
  }
  const average = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  return {
    events: started.length, affected: affected.length, documented: days.filter(day => day.hasRecords).length,
    missing: days.filter(day => !day.hasRecords).length,
    strengths, mean: average(strengths), max: strengths.length ? strengths.reduce((a, b) => Math.max(a, b)) : null,
    duration: average(durations), timed: durations.length, running, untimed: started.length - running - durations.length,
  };
}

import type { Entry } from "./diary-model.ts";

export const futureDiaryDateMessage = "Dieses Datum liegt in der Zukunft. Wähle heute oder ein früheres Datum.";

export function isFutureDiaryDate(value: string, today: string): boolean {
  return value.slice(0, 10) > today;
}
export function diaryEntryHasFutureDate(entry: Entry, today: string): boolean {
  return isFutureDiaryDate(entry.at, today) || entry.kind === "symptom" &&
    [entry.data.end, entry.data.stoolAt].some(value => typeof value === "string" && isFutureDiaryDate(value, today));
}

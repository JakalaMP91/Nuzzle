import { taskDueAt } from "./task-reminders.ts";
export type Recurrence = { count: number; unit: "days" | "weeks" | "months"; total?: number; completed?: number };
export type CompletableTask = { remindUndated?: boolean; dueDate?: string; dueTime?: string; done?: boolean; completedAt?: string; completedBy?: string; recurrence?: Recurrence; subtasks?: { id: string; title: string; done: boolean }[] };
export function completeTask<T extends CompletableTask>(task: T, at: number, author?: string): T {
  const recurrence = task.recurrence;
  if (!recurrence || !Number.isInteger(recurrence.count) || recurrence.count < 1 || recurrence.count > 365 || !["days", "weeks", "months"].includes(recurrence.unit)) return { ...task, done: true, completedAt: new Date(at).toISOString(), completedBy: author };
  const completed = (Number.isSafeInteger(recurrence.completed) && (recurrence.completed ?? 0) > 0 ? recurrence.completed! : 0) + 1;
  const nextRecurrence = { ...recurrence, completed };
  if (Number.isSafeInteger(recurrence.total) && recurrence.total! > 0 && completed >= recurrence.total!) return { ...task, recurrence: nextRecurrence, done: true, completedAt: new Date(at).toISOString(), completedBy: author };
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at).map(part => [part.type, part.value]));
  // Calendar months clamp the completion day to the target month's last day.
  const targetMonth = new Date(Date.UTC(+parts.year, +parts.month - 1 + recurrence.count, 1));
  const lastDay = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)).getUTCDate();
  const date = recurrence.unit === "months"
    ? new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth(), Math.min(+parts.day, lastDay)))
    : new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day + recurrence.count * (recurrence.unit === "weeks" ? 7 : 1)));
  let dueDate = date.toISOString().slice(0, 10);
  let dueTime = task.dueTime ? `${parts.hour}:${parts.minute}` : undefined;
  // A local wall time can disappear during the spring clock change.
  // Move forward to the first valid minute rather than losing the reminder.
  if (dueTime) {
    let localTime: string = dueTime;
    for (let i = 0; i < 180 && taskDueAt({ dueDate, dueTime: localTime }) === null; i++) {
      const [hour, minute]: number[] = localTime.split(":").map(Number);
      const wall: Date = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour, minute + 1));
      dueDate = wall.toISOString().slice(0, 10);
      localTime = wall.toISOString().slice(11, 16);
    }
    dueTime = localTime;
  }
  return { ...task, recurrence: nextRecurrence, done: false, dueDate, dueTime, completedAt: undefined, completedBy: undefined, subtasks: task.subtasks?.map(entry => ({ ...entry, done: false })) };
}

export function taskOccurrence(task: CompletableTask): string { return `${task.dueDate ?? ""}|${task.dueTime ?? ""}${!task.dueDate && task.remindUndated ? "|daily" : ""}`; }

type EditableTask = { recurrence?: unknown; subtasks?: unknown[]; title: string; status: string; assignee: string; dueDate?: string; dueTime?: string; reminderMinutes?: number; remindUndated?: boolean; description?: string; note?: string; priority?: string; images?: string[]; comments?: unknown[] };
const normalizedAssignee = (value: string) => value === "Ich" ? "PersonB" : value === "Partner" ? "PersonA" : value;
export function taskDraftChanged(before: EditableTask, after: EditableTask): boolean {
  return Boolean(before.remindUndated) !== Boolean(after.remindUndated) || JSON.stringify(before.recurrence ?? null) !== JSON.stringify(after.recurrence ?? null) || JSON.stringify(before.subtasks ?? []) !== JSON.stringify(after.subtasks ?? []) || before.title !== after.title || before.status !== after.status || normalizedAssignee(before.assignee) !== after.assignee ||
    (before.dueDate ?? "") !== (after.dueDate ?? "") || (before.dueTime ?? "") !== (after.dueTime ?? "") || (before.reminderMinutes ?? 0) !== (after.reminderMinutes ?? 0) ||
    (before.description ?? before.note ?? "").trim() !== (after.description ?? "").trim() || (before.priority ?? "") !== (after.priority ?? "") ||
    JSON.stringify(before.images ?? []) !== JSON.stringify(after.images ?? []) || JSON.stringify(before.comments ?? []) !== JSON.stringify(after.comments ?? []);
}

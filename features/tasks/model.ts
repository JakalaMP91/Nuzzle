import type { Recurrence } from "@/lib/task-completion";
import type { CommentAuthor } from "@/lib/household-identity";

export type TaskView = "board" | "calendar";
export type TaskLane = { id: string; title: string; color: string };

type TaskPerson = "PersonB" | "PersonA" | "Gemeinsam";
export type TaskComment = {
  id: string;
  author: "PersonB" | "PersonA";
  text: string;
  createdAt: string;
  pushEligible?: boolean;
};
export type Subtask = { id: string; title: string; done: boolean };
export type HouseholdTask = {
  recurrence?: Recurrence;
  subtasks?: Subtask[];
  id: number;
  title: string;
  status: string;
  assignee: TaskPerson | "Ich" | "Partner";
  dueDate?: string;
  dueTime?: string;
  reminderMinutes?: number;
  remindUndated?: boolean;
  createdAt?: number;
  note?: string;
  description?: string;
  priority?: "Niedrig" | "Mittel" | "Hoch";
  images?: string[];
  imageAuthors?: (CommentAuthor | null)[];
  comments?: TaskComment[];
  done?: boolean;
  completedAt?: string;
  createdBy?: CommentAuthor;
  completedBy?: CommentAuthor;
};
export const taskPerson = (person?: HouseholdTask["assignee"]): TaskPerson =>
  person === "Ich" ? "PersonB" : person === "Partner" ? "PersonA" : (person ?? "Gemeinsam");

export const recurrenceUnitLabels = {
  days: { full: "Tage", short: "Tg." },
  weeks: { full: "Wochen", short: "Wo." },
  months: { full: "Monate", short: "Mon." },
};

export const initialTasks: HouseholdTask[] = [
  { id: 1, title: "Spülmaschine ausräumen", status: "open", assignee: "Gemeinsam", dueDate: "2026-09-22" },
  { id: 2, title: "Kräuter gießen", status: "doing", assignee: "Ich", dueDate: "2026-09-23" },
  { id: 3, title: "Altglas wegbringen", status: "done", assignee: "Partner" },
];

export const defaultTaskLanes: TaskLane[] = [
  { id: "open", title: "Offen", color: "#7560df" },
  { id: "doing", title: "In Arbeit", color: "#2f8b75" },
  { id: "done", title: "Warten auf", color: "#d08a24" },
];
export const laneColors = ["#7560df", "#2f8b75", "#d08a24", "#c1507c", "#397eb8", "#70727c"];

import { Clock3, Image as ImageIcon, MessageCircle, Repeat2, ListChecks, Bell } from "lucide-react";
import type { CommentAuthor } from "@/lib/household-identity";
import { taskActivity } from "@/lib/task-activity";
import { taskReminderState } from "@/lib/task-reminders";
import { type HouseholdTask, recurrenceUnitLabels, taskPerson } from "./model";

export function TaskAssignee({ person }: { person: HouseholdTask["assignee"] }) {
  const name = taskPerson(person);
  return (
    <em className="task-assignee" data-person={name}>
      {name}
    </em>
  );
}

export function TaskReminderLabel({ task, now }: { task: HouseholdTask; now: number }) {
  const state = taskReminderState(task, now);
  return state === "none" ? null : (
    <span className={`task-reminder-label reminder-${state}`}>
      <Clock3 aria-hidden="true" />
      {state === "overdue" ? "Überfällig" : "Heute fällig"}
    </span>
  );
}

export function TaskActivity({
  task,
  readIds,
  author,
}: {
  task: HouseholdTask;
  readIds?: string[];
  author: CommentAuthor | null;
}) {
  const counts = taskActivity(task.comments, task.images, readIds, author);
  if (!counts.comments && !counts.images && !task.subtasks?.length && !task.recurrence && !task.remindUndated)
    return null;
  return (
    <span className="task-activity">
      {counts.comments > 0 && (
        <span className="task-activity-count" aria-label={`${counts.comments} Kommentare, ${counts.unread} ungelesen`}>
          <MessageCircle aria-hidden="true" />
          {counts.comments}
          {counts.unread > 0 && (
            <span className="task-activity-unread" aria-hidden="true">
              +{counts.unread}
            </span>
          )}
        </span>
      )}
      {counts.images > 0 && (
        <span className="task-activity-count" aria-label={`${counts.images} Fotos`}>
          <ImageIcon aria-hidden="true" />
          {counts.images}
        </span>
      )}
      {task.remindUndated && !task.dueDate && (
        <span className="task-activity-count" title="Tägliche Erinnerung" aria-label="Tägliche Erinnerung">
          <Bell aria-hidden="true" />
          Täglich
        </span>
      )}
      {Boolean(task.subtasks?.length) && (
        <span
          className="task-activity-count"
          title="Unteraufgaben"
          aria-label={`${task.subtasks!.filter((entry) => entry.done).length} von ${task.subtasks!.length} Unteraufgaben erledigt`}
        >
          <ListChecks aria-hidden="true" />
          {task.subtasks!.filter((entry) => entry.done).length}/{task.subtasks!.length}
        </span>
      )}
      {task.recurrence && (
        <span
          className="task-activity-count"
          title="Wiederkehrende Aufgabe"
          aria-label={`Wiederholung alle ${task.recurrence.count} ${recurrenceUnitLabels[task.recurrence.unit].full}`}
        >
          <Repeat2 aria-hidden="true" />
          <span>
            {task.recurrence.count} {recurrenceUnitLabels[task.recurrence.unit].short}
            {task.recurrence.total ? ` · ${(task.recurrence.completed ?? 0) + 1}/${task.recurrence.total}` : ""}
          </span>
        </span>
      )}
    </span>
  );
}

export function formatTaskDate(value?: string) {
  if (!value) return "Ohne Termin";
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "short" }).format(new Date(`${value}T12:00:00`));
}
export function ScheduledTaskCard({
  task,
  laneTitle,
  now,
  readIds,
  author,
  onOpen,
  onComplete,
}: {
  task: HouseholdTask;
  laneTitle?: string;
  now: number;
  readIds?: string[];
  author: CommentAuthor | null;
  onOpen: () => void;
  onComplete: () => void;
}) {
  const [day, ...month] = task.dueDate ? formatTaskDate(task.dueDate).split(" ") : [];
  const description = task.description ?? task.note;
  return (
    <article className={`calendar-task reminder-${taskReminderState(task, now)}`}>
      <button
        type="button"
        className={`calendar-task-main${task.dueDate ? "" : " calendar-task-main--undated"}`}
        onClick={onOpen}
      >
        {task.dueDate && (
          <time className="calendar-date" dateTime={task.dueDate}>
            <strong>{day}</strong>
            <small>{month.join(" ")}</small>
          </time>
        )}
        <span className="calendar-copy">
          <strong>{task.title}</strong>
          <small className="calendar-assignment">
            <TaskAssignee person={task.assignee} />
            <span>{[laneTitle, task.dueTime && `${task.dueTime} Uhr`].filter(Boolean).join(" · ")}</span>
          </small>
          <span className="task-card-meta">
            {task.priority && <em className={`task-priority task-priority--${task.priority}`}>{task.priority}</em>}
            <TaskReminderLabel task={task} now={now} />
          </span>
          {description && <span className="calendar-description">{description}</span>}
          <TaskActivity task={task} readIds={readIds} author={author} />
        </span>
      </button>
      <button
        type="button"
        className="task-check calendar-task-check"
        aria-label={`${task.title} erledigen`}
        onClick={onComplete}
      >
        <span className="task-check-mark" aria-hidden="true" />
      </button>
    </article>
  );
}

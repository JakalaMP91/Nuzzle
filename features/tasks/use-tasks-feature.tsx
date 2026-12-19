import { completeTask as completeTaskValue, type Recurrence } from "@/lib/task-completion";
import { useState, type CSSProperties } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Camera,
  Check,
  LayoutPanelTop,
  ImagePlus,
  Bell,
  Trash2,
  Undo2,
  UsersRound,
  X,
} from "lucide-react";
import { TaskAddMenu } from "@/components/task-add-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { resolveRestoreLane } from "@/lib/task-archive";
import type { CommentAuthor } from "@/lib/household-identity";
import { mergeReadCommentIds } from "@/lib/task-activity";
import { taskDraftChanged } from "@/lib/task-draft";
import { reminderOptions, taskDueAt } from "@/lib/task-reminders";
import { type HouseholdTask, type TaskLane, taskPerson, laneColors, type Subtask, type TaskComment } from "./model";
import { Shelf } from "@/features/shared/shelf";
import type { ActionToast } from "@/features/shared/action-toast";
import type { DetailRefresh } from "@/features/shared/use-detail-refresh";
import { ScheduledTaskCard } from "./task-cards";
import { TaskBoard, type TaskDropTarget } from "./task-board";
import type { useTasksState } from "./use-tasks-state";

export function useTasksFeature(
  state: ReturnType<typeof useTasksState>,
  {
    commentAuthor,
    identityChecking,
    setIdentityChecking,
    reminderNow,
    detailRefresh,
    toast,
    openSettings,
    pushDisabled,
    clock = Date.now,
  }: {
    commentAuthor: CommentAuthor | null;
    identityChecking: boolean;
    setIdentityChecking: (checking: boolean) => void;
    reminderNow: number;
    clock?: () => number;
    detailRefresh: DetailRefresh;
    toast: ActionToast;
    openSettings: () => void;
    pushDisabled: boolean;
  },
) {
  const { tasks, setTasks, taskLanes, setTaskLanes } = state.data;
  const { readTaskComments, setReadTaskComments, taskView, setTaskView } = state.preferences;
  const { taskDialog, setTaskDialog, laneDialog, setLaneDialog } = state.navigation;
  const [taskTitle, setTaskTitle] = useState("");
  const [taskRecurrenceTotal, setTaskRecurrenceTotal] = useState("");
  const [taskRecurrenceCount, setTaskRecurrenceCount] = useState("");
  const [taskRecurrenceUnit, setTaskRecurrenceUnit] = useState<Recurrence["unit"]>("weeks");
  const [taskSubtasks, setTaskSubtasks] = useState<Subtask[]>([]);
  const [newSubtask, setNewSubtask] = useState("");
  const [taskStatus, setTaskStatus] = useState("open");
  const [taskAssignee, setTaskAssignee] = useState<HouseholdTask["assignee"]>("Gemeinsam");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskDueTime, setTaskDueTime] = useState("");
  const [taskRemindUndated, setTaskRemindUndated] = useState(false);
  const [taskReminderMinutes, setTaskReminderMinutes] = useState(0);
  const [taskPriority, setTaskPriority] = useState<HouseholdTask["priority"]>();
  const [taskImages, setTaskImages] = useState<string[]>([]);
  const [taskComments, setTaskComments] = useState<TaskComment[]>([]);
  const [commentText, setCommentText] = useState("");
  const [taskCelebration, setTaskCelebration] = useState(0);
  const [taskArchiveOpen, setTaskArchiveOpen] = useState(false);
  const [taskNote, setTaskNote] = useState("");
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [taskBaseline, setTaskBaseline] = useState<HouseholdTask | null>(null);
  const [editingLaneId, setEditingLaneId] = useState<string | null>(null);
  const [laneTitle, setLaneTitle] = useState("");
  const [laneColor, setLaneColor] = useState(laneColors[0]);

  const { clearUndo, showUndo, showNotice } = toast;

  async function openTaskEditor(task?: HouseholdTask, laneId?: string) {
    if (!task) {
      detailRefresh.cancel();
      openTaskDraft(undefined, laneId);
      return;
    }
    await detailRefresh.check((latest) => {
      const fresh = latest ? (latest.tasks as HouseholdTask[]).find((entry) => entry.id === task.id) : task;
      if (!fresh) {
        showNotice("Diese Aufgabe wurde auf einem anderen Gerät entfernt.");
        return;
      }
      openTaskDraft(fresh, laneId);
    });
  }

  function openTaskDraft(task?: HouseholdTask, laneId?: string) {
    if (task?.comments?.length) markTaskCommentsRead(task.id, task.comments);
    setIdentityChecking(true);
    setTaskBaseline(task ?? null);
    setEditingTaskId(task?.id ?? null);
    setTaskTitle(task?.title ?? "");
    setTaskStatus(task?.status ?? laneId ?? taskLanes[0]?.id ?? "open");
    setTaskAssignee(taskPerson(task?.assignee));
    setTaskDueDate(task?.dueDate ?? "");
    setTaskDueTime(task?.dueTime ?? "");
    setTaskReminderMinutes(task?.reminderMinutes ?? 0);
    setTaskRemindUndated(task?.remindUndated === true);
    setTaskNote(task?.description ?? task?.note ?? "");
    setTaskRecurrenceTotal(task?.recurrence?.total ? String(task.recurrence.total) : "");
    setTaskRecurrenceCount(task?.recurrence ? String(task.recurrence.count) : "");
    setTaskRecurrenceUnit(task?.recurrence?.unit ?? "weeks");
    setTaskSubtasks(task?.subtasks ?? []);
    setNewSubtask("");
    setTaskPriority(task?.priority);
    setTaskImages(task?.images ?? []);
    setTaskComments(task?.comments ?? []);
    setCommentText("");
    setTaskDialog(true);
  }
  function markTaskCommentsRead(taskId: number, comments: TaskComment[]) {
    if (comments.length)
      setReadTaskComments((current) => ({ ...current, [taskId]: mergeReadCommentIds(current[taskId], comments) }));
  }
  function saveTask() {
    const previous = tasks.find((task) => task.id === editingTaskId);
    const title = taskTitle.trim() || previous?.title;
    if (!title) {
      setTaskDialog(false);
      return false;
    }
    if (taskDueDate && taskDueAt({ dueDate: taskDueDate, dueTime: taskDueTime || undefined }) === null) {
      showNotice("Bitte einen gültigen Termin wählen. Diese Uhrzeit existiert bei der Zeitumstellung nicht.");
      return false;
    }
    if (
      taskRecurrenceCount &&
      (!/^[0-9]+$/.test(taskRecurrenceCount) || Number(taskRecurrenceCount) < 1 || Number(taskRecurrenceCount) > 365)
    ) {
      showNotice("Bitte einen Wiederholungsabstand von 1 bis 365 wählen.");
      return false;
    }
    if (taskSubtasks.some((entry) => !entry.title.trim())) {
      showNotice("Bitte einen Namen für jede Unteraufgabe eintragen oder die leere Unteraufgabe entfernen.");
      return false;
    }
    const completedOccurrences = taskBaseline?.recurrence?.completed ?? 0;
    if (
      taskRecurrenceCount &&
      taskRecurrenceTotal &&
      (!/^\d+$/.test(taskRecurrenceTotal) ||
        Number(taskRecurrenceTotal) < completedOccurrences + 1 ||
        Number(taskRecurrenceTotal) > 10000)
    ) {
      showNotice(`Bitte eine Gesamtzahl zwischen ${completedOccurrences + 1} und 10000 wählen.`);
      return false;
    }
    const pendingComment =
      commentText.trim() && commentAuthor
        ? {
            id: crypto.randomUUID(),
            author: commentAuthor,
            text: commentText.trim(),
            createdAt: new Date().toISOString(),
            pushEligible: true,
          }
        : null;
    const imageAuthors = taskImages.map((image) => {
      const index = taskBaseline?.images?.indexOf(image) ?? -1;
      return index >= 0 ? (taskBaseline?.imageAuthors?.[index] ?? null) : commentAuthor;
    });
    const fields = {
      recurrence: taskRecurrenceCount
        ? {
            count: Number(taskRecurrenceCount),
            unit: taskRecurrenceUnit,
            total: taskRecurrenceTotal ? Number(taskRecurrenceTotal) : undefined,
            completed: completedOccurrences || undefined,
          }
        : undefined,
      subtasks: taskSubtasks.map((entry) => ({ ...entry, title: entry.title.trim() })),
      title,
      status: taskStatus,
      assignee: taskAssignee,
      dueDate: taskDueDate || undefined,
      dueTime: taskDueDate ? taskDueTime || undefined : undefined,
      reminderMinutes: taskReminderMinutes,
      remindUndated: taskRemindUndated || undefined,
      description: taskNote.trim() || undefined,
      note: undefined,
      priority: taskPriority,
      images: taskImages,
      imageAuthors,
      comments: pendingComment ? [...taskComments, pendingComment] : taskComments,
    };
    const id = editingTaskId ?? clock();
    markTaskCommentsRead(id, fields.comments);
    if (editingTaskId !== null && taskBaseline && !taskDraftChanged(taskBaseline, fields)) {
      setTaskDialog(false);
      return true;
    }
    setTasks((current) =>
      editingTaskId === null
        ? [{ id, ...fields, createdAt: id, createdBy: commentAuthor ?? undefined }, ...current]
        : current.map((task) => (task.id === editingTaskId ? { ...task, ...fields } : task)),
    );
    setTaskDialog(false);
    if (editingTaskId === null) showNotice("Aufgabe hinzugefügt");
    return true;
  }
  function completeTask(task: HouseholdTask) {
    const now = clock();
    setTasks((current) =>
      current.map((entry) =>
        entry.id === task.id ? completeTaskValue(entry, now, commentAuthor ?? undefined) : entry,
      ),
    );
    setTaskDialog(false);
    showUndo({ kind: "task", task });
    setTaskCelebration((value) => value + 1);
  }
  function restoreTask(task: HouseholdTask) {
    const { status, newLane } = resolveRestoreLane(task.status, taskLanes, `unknown-${clock()}`, laneColors[5]);
    if (newLane) setTaskLanes((current) => [...current, newLane]);
    setTasks((current) =>
      current.map((entry) =>
        entry.id === task.id
          ? {
              ...task,
              status,
              done: false,
              completedAt: undefined,
              recurrence:
                task.done && task.recurrence?.completed
                  ? { ...task.recurrence, completed: task.recurrence.completed - 1 }
                  : task.recurrence,
            }
          : entry,
      ),
    );
    clearUndo("task");
  }
  function addTaskComment() {
    const text = commentText.trim();
    if (!text || !commentAuthor || identityChecking) return;
    const comment = {
      id: crypto.randomUUID(),
      author: commentAuthor,
      text,
      createdAt: new Date().toISOString(),
      pushEligible: true,
    };
    setTaskComments((current) => [...current, comment]);
    setCommentText("");
  }
  function loadTaskImage(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 20_000_000) {
      showNotice("Bitte ein Bild bis 20 MB wählen");
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => showNotice("Bild konnte nicht gelesen werden");
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => showNotice("Bild konnte nicht gelesen werden");
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext("2d");
        if (!context) {
          showNotice("Bild konnte nicht verarbeitet werden");
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        setTaskImages((current) => [...current, canvas.toDataURL("image/jpeg", 0.78)]);
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }
  function reorderTask(taskId: number, target: TaskDropTarget) {
    setTasks((current) => {
      const dragged = current.find((task) => task.id === taskId);
      if (!dragged) return current;
      const remaining = current.filter((task) => task.id !== taskId);
      const laneTasks = remaining.filter((task) => task.status === target.laneId);
      const targetIndex =
        target.taskId === null ? laneTasks.length : laneTasks.findIndex((task) => task.id === target.taskId);
      const insertAt =
        target.taskId === null || targetIndex < 0
          ? laneTasks.length
          : targetIndex + (target.position === "after" ? 1 : 0);
      laneTasks.splice(insertAt, 0, { ...dragged, status: target.laneId });
      const orderedLaneIds = new Set(taskLanes.map((lane) => lane.id));
      const result: HouseholdTask[] = [];
      taskLanes.forEach((lane) =>
        result.push(...(lane.id === target.laneId ? laneTasks : remaining.filter((task) => task.status === lane.id))),
      );
      result.push(...remaining.filter((task) => !orderedLaneIds.has(task.status)));
      return result;
    });
  }
  function openLaneEditor(lane?: TaskLane) {
    setEditingLaneId(lane?.id ?? null);
    setLaneTitle(lane?.title ?? "");
    setLaneColor(lane?.color ?? laneColors[taskLanes.length % laneColors.length]);
    setLaneDialog(true);
  }
  function saveLaneTitle() {
    const title = laneTitle.trim();
    if (!title) return;
    if (editingLaneId)
      setTaskLanes((current) =>
        current.map((lane) => (lane.id === editingLaneId ? { ...lane, title, color: laneColor } : lane)),
      );
    else setTaskLanes((current) => [...current, { id: `lane-${clock()}`, title, color: laneColor }]);
    setLaneDialog(false);
    showNotice(editingLaneId ? "Bereich aktualisiert" : "Bereich hinzugefügt");
  }
  function moveLane(laneId: string, offset: -1 | 1) {
    setTaskLanes((current) => {
      const index = current.findIndex((lane) => lane.id === laneId);
      const nextIndex = index + offset;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const reordered = [...current];
      const [lane] = reordered.splice(index, 1);
      reordered.splice(nextIndex, 0, lane);
      return reordered;
    });
  }
  function deleteLane() {
    if (!editingLaneId || taskLanes.length < 2) return;
    const fallback = taskLanes.find((lane) => lane.id !== editingLaneId);
    if (!fallback) return;
    setTasks((current) =>
      current.map((task) => (task.status === editingLaneId && !task.done ? { ...task, status: fallback.id } : task)),
    );
    setTaskLanes((current) => current.filter((lane) => lane.id !== editingLaneId));
    setLaneDialog(false);
    showNotice("Bereich gelöscht");
  }
  function deleteTask() {
    if (editingTaskId === null) return;
    setTasks((current) => current.filter((task) => task.id !== editingTaskId));
    setTaskDialog(false);
    showNotice("Aufgabe gelöscht");
  }

  const openScheduledTasks = tasks.filter((task) => !task.done);
  function scheduledTaskCard(task: HouseholdTask) {
    return (
      <ScheduledTaskCard
        key={task.id}
        task={task}
        laneTitle={taskLanes.find((lane) => lane.id === task.status)?.title}
        now={reminderNow}
        readIds={readTaskComments[task.id]}
        author={commentAuthor}
        onOpen={() => void openTaskEditor(task)}
        onComplete={() => completeTask(task)}
      />
    );
  }

  const surface = (
    <section className="tasks-surface" aria-labelledby="tasks-title">
      <div className="tasks-heading">
        <div>
          <p className="eyebrow">Gemeinsam im Blick</p>
          <h1 id="tasks-title">Aufgaben</h1>
          <p>
            {tasks.filter((task) => !task.done).length} Aufgaben · {taskLanes.length} Bereiche
          </p>
        </div>
        <div className="task-view-switch" aria-label="Aufgabenansicht">
          <button type="button" className={taskView === "board" ? "active" : ""} onClick={() => setTaskView("board")}>
            <LayoutPanelTop />
            Board
          </button>
          <button
            type="button"
            className={taskView === "calendar" ? "active" : ""}
            onClick={() => setTaskView("calendar")}
          >
            <CalendarDays />
            Termine
          </button>
        </div>
      </div>
      {pushDisabled && (
        <div className="push-settings">
          <div>
            <strong>
              <Bell aria-hidden="true" />
              Aufgaben-Erinnerungen
            </strong>
            <p>Erinnerungen lassen sich für dieses Gerät in den Einstellungen aktivieren.</p>
          </div>
          <Button variant="outline" onClick={openSettings}>
            Einstellungen öffnen
          </Button>
        </div>
      )}

      {taskView === "board" ? (
        <TaskBoard
          tasks={tasks}
          taskLanes={taskLanes}
          activity={{ reminderNow, readTaskComments, commentAuthor }}
          actions={{ reorderTask, openLaneEditor, moveLane, openTaskEditor, completeTask, showNotice }}
        />
      ) : (
        <div className="task-calendar">
          {openScheduledTasks
            .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
            .map((task) => scheduledTaskCard(task))}
        </div>
      )}
      <div className="task-archive">
        <Shelf
          title="Erledigte Aufgaben"
          count={tasks.filter((task) => task.done).length}
          open={taskArchiveOpen}
          onOpenChange={setTaskArchiveOpen}
        >
          {tasks.filter((task) => task.done).length === 0 ? (
            <p className="task-archive-empty">Noch keine erledigten Aufgaben.</p>
          ) : (
            tasks
              .filter((task) => task.done)
              .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
              .map((task) => (
                <div className="task-archive-row" key={task.id}>
                  <span>
                    <strong>{task.title}</strong>
                    <small>
                      {taskLanes.find((lane) => lane.id === task.status)?.title ?? "Unbekannt"}
                      {task.completedAt && ` · ${new Date(task.completedAt).toLocaleDateString("de-DE")}`}
                    </small>
                  </span>
                  <button type="button" onClick={() => restoreTask(task)} aria-label={`${task.title} zurückschieben`}>
                    <Undo2 />
                    Zurück
                  </button>
                </div>
              ))
          )}
        </Shelf>
      </div>
    </section>
  );

  const addButton = (
    <TaskAddMenu
      onTask={() => {
        void openTaskEditor();
      }}
      onLane={() => openLaneEditor()}
    />
  );
  const dialogs = (
    <>
      <Sheet
        open={taskDialog}
        onOpenChange={(open) => {
          if (open) setTaskDialog(true);
          else saveTask();
        }}
      >
        <SheetContent className="editor-sheet task-editor-sheet" side="right" showCloseButton={false}>
          <SheetHeader className="editor-sheet-header">
            <button className="editor-back" type="button" onClick={saveTask}>
              <ArrowLeft />
              Aufgaben
            </button>
            <SheetTitle>{editingTaskId === null ? "Neue Aufgabe" : "Aufgabe bearbeiten"}</SheetTitle>
            <SheetDescription className="sr-only">
              Aufgabe zuweisen, terminieren und einem Bereich zuordnen.
            </SheetDescription>
          </SheetHeader>
          <div className="editor-sheet-scroll">
            <div className="touch-form">
              <div className="field-block task-title-field">
                <Label htmlFor="task-title">Aufgabe</Label>
                <Input
                  id="task-title"
                  value={taskTitle}
                  onChange={(event) => setTaskTitle(event.target.value)}
                  placeholder="z. B. Vorratsschrank aufräumen"
                  autoFocus={!taskTitle.trim()}
                />
              </div>
              <div className="field-block">
                <Label>Bereich</Label>
                <div className="task-choice-grid task-lane-choices">
                  {taskLanes.map((lane) => (
                    <button
                      type="button"
                      className={taskStatus === lane.id ? "active" : ""}
                      aria-pressed={taskStatus === lane.id}
                      onClick={() => setTaskStatus(lane.id)}
                      key={lane.id}
                    >
                      {lane.title}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field-block">
                <Label>Zugewiesen an</Label>
                <div className="task-choice-grid task-assignee-choices">
                  {(commentAuthor === "PersonA"
                    ? (["PersonA", "PersonB", "Gemeinsam"] as const)
                    : (["PersonB", "PersonA", "Gemeinsam"] as const)
                  ).map((person) => (
                    <button
                      type="button"
                      className={taskAssignee === person ? "active" : ""}
                      data-person={person}
                      aria-pressed={taskAssignee === person}
                      onClick={() => setTaskAssignee(person)}
                      key={person}
                    >
                      <UsersRound />
                      {person}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field-block">
                <Label>
                  Priorität <span className="task-optional">(optional)</span>
                </Label>
                <div className="task-choice-grid">
                  {(["Niedrig", "Mittel", "Hoch"] as const).map((priority) => (
                    <button
                      type="button"
                      className={taskPriority === priority ? `active priority-choice--${priority}` : ""}
                      aria-pressed={taskPriority === priority}
                      onClick={() => setTaskPriority(taskPriority === priority ? undefined : priority)}
                      key={priority}
                    >
                      {priority}
                    </button>
                  ))}
                </div>
              </div>
              <div className="task-date-fields">
                <div className="field-block">
                  <Label htmlFor="task-date">Datum</Label>
                  <div className="task-clearable-input">
                    <Input
                      id="task-date"
                      type="date"
                      value={taskDueDate}
                      onChange={(event) => {
                        setTaskDueDate(event.target.value);
                        if (!event.target.value) setTaskDueTime("");
                      }}
                    />
                    {taskDueDate && (
                      <button
                        type="button"
                        aria-label="Datum entfernen"
                        onClick={() => {
                          setTaskDueDate("");
                          setTaskDueTime("");
                        }}
                      >
                        <X />
                      </button>
                    )}
                  </div>
                </div>
                <div className="field-block">
                  <Label htmlFor="task-time">Uhrzeit</Label>
                  <div className="task-clearable-input">
                    <Input
                      id="task-time"
                      type="time"
                      value={taskDueTime}
                      disabled={!taskDueDate}
                      onChange={(event) => setTaskDueTime(event.target.value)}
                    />
                    {taskDueTime && taskDueDate && (
                      <button type="button" aria-label="Uhrzeit entfernen" onClick={() => setTaskDueTime("")}>
                        <X />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="field-block">
                <Label htmlFor="task-repeat">Wiederholen</Label>
                <div className="task-repeat-fields">
                  <Input
                    id="task-repeat"
                    type="number"
                    min="1"
                    max="365"
                    value={taskRecurrenceCount}
                    onChange={(event) => setTaskRecurrenceCount(event.target.value)}
                    placeholder="Keine Wiederholung"
                  />
                  <select
                    aria-label="Einheit des Wiederholungsabstands"
                    value={taskRecurrenceUnit}
                    onChange={(event) => setTaskRecurrenceUnit(event.target.value as Recurrence["unit"])}
                  >
                    <option value="days">Tage</option>
                    <option value="weeks">Wochen</option>
                    <option value="months">Monate</option>
                  </select>
                </div>
                <small>Der nächste Termin wird ab dem Erledigungszeitpunkt berechnet.</small>
                {taskRecurrenceCount && (
                  <>
                    <Label htmlFor="task-repeat-total">Wie häufig?</Label>
                    <Input
                      id="task-repeat-total"
                      type="number"
                      min={(taskBaseline?.recurrence?.completed ?? 0) + 1}
                      max="10000"
                      value={taskRecurrenceTotal}
                      onChange={(event) => setTaskRecurrenceTotal(event.target.value)}
                      placeholder="Unbegrenzt"
                    />
                    <small>
                      Gesamtzahl einschließlich der aktuellen Aufgabe. Leer lassen für unbegrenzte Wiederholung.
                      {Boolean(taskBaseline?.recurrence?.completed) &&
                        ` Bereits ${taskBaseline!.recurrence!.completed}× erledigt.`}
                    </small>
                  </>
                )}
              </div>
              {taskDueDate ? (
                <div className="field-block">
                  <Label htmlFor="task-reminder">Erinnerung</Label>
                  <select
                    id="task-reminder"
                    value={taskReminderMinutes}
                    onChange={(event) => setTaskReminderMinutes(Number(event.target.value))}
                  >
                    {reminderOptions.map((entry) => (
                      <option value={entry.value} key={entry.value}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="field-block">
                  <label className="task-daily-reminder">
                    <input
                      type="checkbox"
                      checked={taskRemindUndated}
                      onChange={(event) => setTaskRemindUndated(event.target.checked)}
                    />
                    Täglich erinnern
                  </label>
                  <p className="task-optional">
                    Solange die Aufgabe offen ist, zur Benachrichtigungszeit aus den Geräteeinstellungen.
                  </p>
                </div>
              )}
              <div className="field-block task-subtasks">
                <Label>Unteraufgaben</Label>
                {taskSubtasks.map((subtask, index) => (
                  <div className="task-subtask" key={subtask.id}>
                    <input
                      type="checkbox"
                      aria-label={`${subtask.title || `Unteraufgabe ${index + 1}`} erledigt`}
                      checked={subtask.done}
                      onChange={(event) =>
                        setTaskSubtasks((current) =>
                          current.map((entry) =>
                            entry.id === subtask.id ? { ...entry, done: event.target.checked } : entry,
                          ),
                        )
                      }
                    />
                    <Input
                      className="task-subtask-title"
                      aria-label={`Unteraufgabe ${index + 1} bearbeiten`}
                      value={subtask.title}
                      onChange={(event) =>
                        setTaskSubtasks((current) =>
                          current.map((entry) =>
                            entry.id === subtask.id ? { ...entry, title: event.target.value } : entry,
                          ),
                        )
                      }
                    />
                    <button
                      type="button"
                      aria-label={`${subtask.title} entfernen`}
                      onClick={() => setTaskSubtasks((current) => current.filter((entry) => entry.id !== subtask.id))}
                    >
                      <X />
                    </button>
                  </div>
                ))}
                <div className="task-subtask-add">
                  <Input
                    aria-label="Neue Unteraufgabe"
                    value={newSubtask}
                    onChange={(event) => setNewSubtask(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && newSubtask.trim()) {
                        event.preventDefault();
                        setTaskSubtasks((current) => [
                          ...current,
                          { id: crypto.randomUUID(), title: newSubtask.trim(), done: false },
                        ]);
                        setNewSubtask("");
                      }
                    }}
                    placeholder="Unteraufgabe hinzufügen"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!newSubtask.trim()}
                    onClick={() => {
                      setTaskSubtasks((current) => [
                        ...current,
                        { id: crypto.randomUUID(), title: newSubtask.trim(), done: false },
                      ]);
                      setNewSubtask("");
                    }}
                  >
                    Hinzufügen
                  </Button>
                </div>
              </div>
              <div className="field-block">
                <Label htmlFor="task-note">Beschreibung</Label>
                <textarea
                  id="task-note"
                  value={taskNote}
                  onChange={(event) => setTaskNote(event.target.value)}
                  placeholder="Optional: eine Beschreibung"
                  rows={3}
                />
              </div>
              <div className="field-block">
                <Label>Bilder</Label>
                <div className="task-images">
                  {taskImages.map((image, index) => (
                    <div className="task-image" key={`${image.slice(-40)}-${index}`}>
                      <img src={image} alt={`Aufgabenbild ${index + 1}`} />
                      <button
                        type="button"
                        aria-label={`Bild ${index + 1} entfernen`}
                        onClick={() => setTaskImages((current) => current.filter((_, i) => i !== index))}
                      >
                        <X />
                      </button>
                    </div>
                  ))}
                  <label className="task-image-add">
                    <Camera />
                    <span>Kamera</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      aria-label="Foto mit Kamera aufnehmen"
                      onChange={(event) => {
                        loadTaskImage(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  <label className="task-image-add">
                    <ImagePlus />
                    <span>Galerie</span>
                    <input
                      type="file"
                      accept="image/*"
                      aria-label="Bild aus Galerie auswählen"
                      onChange={(event) => {
                        loadTaskImage(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>
              <div className="field-block task-comments">
                <Label>Kommentare</Label>
                {taskComments.length === 0 && <p className="task-comment-empty">Noch keine Kommentare.</p>}
                {taskComments.map((comment) => (
                  <article className="task-comment" key={comment.id}>
                    <strong>{comment.author}</strong>
                    <time dateTime={comment.createdAt}>
                      {new Date(comment.createdAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}
                    </time>
                    <p>{comment.text}</p>
                  </article>
                ))}
                {identityChecking ? (
                  <small>Anmeldung wird geprüft.</small>
                ) : !commentAuthor ? (
                  <small>Für Kommentare muss dein angemeldetes Konto erkannt werden.</small>
                ) : null}
                <textarea
                  aria-label="Kommentar"
                  value={commentText}
                  onChange={(event) => setCommentText(event.target.value)}
                  placeholder="Kommentar schreiben"
                  disabled={!commentAuthor || identityChecking}
                  rows={2}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={addTaskComment}
                  disabled={!commentText.trim() || !commentAuthor || identityChecking}
                >
                  Kommentar hinzufügen
                </Button>
                <small>Der Kommentar wird beim Verlassen automatisch übernommen.</small>
              </div>
            </div>
          </div>
          <SheetFooter className="editor-sheet-footer item-dialog-footer task-sheet-footer">
            {editingTaskId !== null && (
              <Button className="delete-button" variant="outline" onClick={deleteTask}>
                <Trash2 />
                Löschen
              </Button>
            )}
            {editingTaskId !== null && (
              <Button
                className="complete-button"
                type="button"
                variant="outline"
                disabled={!taskTitle.trim()}
                onClick={() => {
                  const task = tasks.find((entry) => entry.id === editingTaskId);
                  if (task && saveTask()) completeTask({ ...task, title: taskTitle.trim(), status: taskStatus });
                }}
              >
                <Check />
                Erledigt
              </Button>
            )}
            <Button type="button" onClick={saveTask} disabled={editingTaskId === null && !taskTitle.trim()}>
              {editingTaskId === null ? "Aufgabe anlegen" : "Schließen"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={laneDialog} onOpenChange={setLaneDialog}>
        <SheetContent className="editor-sheet lane-editor-sheet" side="right" showCloseButton={false}>
          <SheetHeader className="editor-sheet-header">
            <button className="editor-back" type="button" onClick={() => setLaneDialog(false)}>
              <ArrowLeft />
              Aufgaben
            </button>
            <SheetTitle>{editingLaneId ? "Bereich bearbeiten" : "Neuer Bereich"}</SheetTitle>
            <SheetDescription className="sr-only">Name und Farbe des Aufgabenbereiches bearbeiten.</SheetDescription>
          </SheetHeader>
          <div className="editor-sheet-scroll">
            <div className="lane-editor-fields">
              <div className="field-block">
                <Label htmlFor="lane-title">Name</Label>
                <Input
                  id="lane-title"
                  value={laneTitle}
                  onChange={(event) => setLaneTitle(event.target.value)}
                  placeholder="z. B. Diese Woche"
                  autoFocus
                />
              </div>
              <div className="field-block">
                <Label>Farbe</Label>
                <div className="lane-color-picker">
                  {laneColors.map((color) => (
                    <button
                      type="button"
                      className={laneColor === color ? "active" : ""}
                      style={{ "--swatch-color": color } as CSSProperties}
                      onClick={() => setLaneColor(color)}
                      aria-label={`Farbe ${color} wählen`}
                      key={color}
                    >
                      <Check />
                    </button>
                  ))}
                </div>
              </div>
              {editingLaneId && (
                <div className="lane-danger-zone">
                  <div>
                    <strong>Bereich löschen</strong>
                    <span>
                      {taskLanes.length > 1
                        ? `Enthaltene Aufgaben wechseln zu „${taskLanes.find((lane) => lane.id !== editingLaneId)?.title}“.`
                        : "Mindestens ein Bereich muss erhalten bleiben."}
                    </span>
                  </div>
                  <Button variant="outline" onClick={deleteLane} disabled={taskLanes.length < 2}>
                    <Trash2 />
                    Löschen
                  </Button>
                </div>
              )}
            </div>
          </div>
          <SheetFooter className="editor-sheet-footer">
            <Button onClick={saveLaneTitle} disabled={!laneTitle.trim()}>
              {editingLaneId ? "Änderungen speichern" : "Bereich anlegen"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );

  const celebration = taskCelebration > 0 && (
    <div
      key={taskCelebration}
      className="task-confetti"
      aria-hidden="true"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setTaskCelebration(0);
      }}
    >
      {Array.from({ length: 14 }).map((_, index) => (
        <i key={index} />
      ))}
    </div>
  );

  return { surface, addButton, dialogs, celebration, openTaskEditor, completeTask, saveTask, restoreTask };
}

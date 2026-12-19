import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { ArrowLeft, ArrowRight, GripVertical, Pencil, Plus } from "lucide-react";
import type { CommentAuthor } from "@/lib/household-identity";
import { taskReminderState } from "@/lib/task-reminders";
import type { HouseholdTask, TaskLane } from "./model";
import { formatTaskDate, TaskActivity, TaskAssignee, TaskReminderLabel } from "./task-cards";

export type TaskDropTarget = {
  laneId: string;
  taskId: number | null;
  position: "before" | "after";
};

function targetFromPoint(x: number, y: number): TaskDropTarget | null {
  const element = document.elementFromPoint(x, y);
  const lane = element?.closest<HTMLElement>("[data-lane-id]");
  if (!lane?.dataset.laneId) return null;
  const card = element?.closest<HTMLElement>("[data-task-id]");
  if (!card?.dataset.taskId) return { laneId: lane.dataset.laneId, taskId: null, position: "after" };
  const rect = card.getBoundingClientRect();
  return {
    laneId: lane.dataset.laneId,
    taskId: Number(card.dataset.taskId),
    position: y < rect.top + rect.height / 2 ? "before" : "after",
  };
}

type BoardActions = {
  reorderTask: (taskId: number, target: TaskDropTarget) => void;
  openLaneEditor: (lane: TaskLane) => void;
  moveLane: (laneId: string, direction: -1 | 1) => void;
  openTaskEditor: (task?: HouseholdTask, laneId?: string) => void;
  completeTask: (task: HouseholdTask) => void;
  showNotice: (message: string) => void;
};

export function TaskBoard({
  tasks,
  taskLanes,
  activity,
  actions,
}: {
  tasks: HouseholdTask[];
  taskLanes: TaskLane[];
  activity: { reminderNow: number; readTaskComments: Record<string, string[]>; commentAuthor: CommentAuthor | null };
  actions: BoardActions;
}) {
  const { reminderNow, readTaskComments, commentAuthor } = activity;
  const { reorderTask, openLaneEditor, moveLane, openTaskEditor, completeTask, showNotice } = actions;
  const [draggingTaskId, setDraggingTaskId] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<TaskDropTarget | null>(null);
  const taskPointer = useRef<{ pointerId: number; x: number; y: number; dragging: boolean; touch: boolean } | null>(
    null,
  );
  const dragPoint = useRef<{ x: number; y: number } | null>(null);
  const dragScrollFrame = useRef<number | null>(null);
  const taskBoardRef = useRef<HTMLDivElement | null>(null);
  const suppressTaskClick = useRef(false);

  function cancelFrame() {
    if (dragScrollFrame.current !== null) window.cancelAnimationFrame(dragScrollFrame.current);
    dragScrollFrame.current = null;
  }

  useEffect(() => cancelFrame, []);

  function finishTaskDrag(taskId: number | null, target: TaskDropTarget | null) {
    if (taskId !== null && target && target.taskId !== taskId) reorderTask(taskId, target);
    cancelFrame();
    dragPoint.current = null;
    taskPointer.current = null;
    setDraggingTaskId(null);
    setDropTarget(null);
  }

  function startTaskAutoScroll() {
    if (dragScrollFrame.current !== null) return;
    const tick = () => {
      const point = dragPoint.current;
      if (!point) {
        dragScrollFrame.current = null;
        return;
      }
      const edge = 110;
      const amount =
        point.y < edge
          ? -Math.ceil((edge - point.y) / 7)
          : point.y > window.innerHeight - edge
            ? Math.ceil((point.y - (window.innerHeight - edge)) / 7)
            : 0;
      if (amount) {
        window.scrollBy(0, amount);
        setDropTarget(targetFromPoint(point.x, point.y));
      }
      const board = taskBoardRef.current;
      if (board && board.scrollWidth > board.clientWidth) {
        const rect = board.getBoundingClientRect();
        if (point.y >= rect.top && point.y <= rect.bottom) {
          const scrollEdge = 80;
          const horizontal =
            point.x < rect.left + scrollEdge
              ? -Math.ceil((rect.left + scrollEdge - point.x) / 5)
              : point.x > rect.right - scrollEdge
                ? Math.ceil((point.x - (rect.right - scrollEdge)) / 5)
                : 0;
          if (horizontal) {
            board.scrollLeft += horizontal;
            setDropTarget(targetFromPoint(point.x, point.y));
          }
        }
      }
      dragScrollFrame.current = window.requestAnimationFrame(tick);
    };
    dragScrollFrame.current = window.requestAnimationFrame(tick);
  }

  function beginDrag(event: PointerEvent<HTMLElement>) {
    const touch = event.pointerType === "touch";
    if (event.button !== 0 || (touch && !(event.target as HTMLElement).closest(".task-drag-handle"))) return;
    taskPointer.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, dragging: false, touch };
  }

  function dragTask(event: PointerEvent<HTMLElement>, taskId: number) {
    const gesture = taskPointer.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    dragPoint.current = { x: event.clientX, y: event.clientY };
    if (!gesture.dragging && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8) {
      gesture.dragging = true;
      suppressTaskClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDraggingTaskId(taskId);
      startTaskAutoScroll();
    }
    if (gesture.dragging) {
      event.preventDefault();
      setDropTarget(targetFromPoint(event.clientX, event.clientY));
    }
  }

  function dropTask(event: PointerEvent<HTMLElement>, taskId: number) {
    const gesture = taskPointer.current;
    if (gesture?.dragging) {
      event.preventDefault();
      finishTaskDrag(taskId, targetFromPoint(event.clientX, event.clientY));
      window.setTimeout(
        () => {
          suppressTaskClick.current = false;
        },
        gesture.touch ? 400 : 0,
      );
    }
    taskPointer.current = null;
  }

  function cancelDrag() {
    finishTaskDrag(null, null);
    window.setTimeout(() => {
      suppressTaskClick.current = false;
    }, 0);
  }

  function moveTaskByKey(event: KeyboardEvent<HTMLButtonElement>, task: HouseholdTask, laneTasks: HouseholdTask[]) {
    if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const index = laneTasks.findIndex((entry) => entry.id === task.id);
    const direction = event.key === "ArrowUp" ? -1 : 1;
    const target = laneTasks[index + direction];
    if (!target) return;
    reorderTask(task.id, { laneId: task.status, taskId: target.id, position: direction < 0 ? "before" : "after" });
    showNotice(`${task.title} verschoben`);
  }

  return (
    <div ref={taskBoardRef} className={`task-board ${draggingTaskId !== null ? "is-dragging" : ""}`}>
      {taskLanes.map((lane, laneIndex) => {
        const laneTasks = tasks.filter((task) => !task.done && task.status === lane.id);
        const laneDrop = dropTarget?.laneId === lane.id && dropTarget.taskId === null;
        return (
          <section
            className={`task-column ${laneDrop ? "is-drag-over" : ""}`}
            style={{ "--lane-color": lane.color } as CSSProperties}
            data-lane-id={lane.id}
            key={lane.id}
          >
            <div className="task-column-title">
              <button
                className="lane-name-button"
                type="button"
                onClick={() => openLaneEditor(lane)}
                aria-label={`${lane.title} bearbeiten`}
              >
                <h2>{lane.title}</h2>
                <Pencil />
              </button>
              <div className="lane-order-buttons" aria-label={`Aktionen für ${lane.title}`}>
                <button
                  type="button"
                  onClick={() => moveLane(lane.id, -1)}
                  disabled={laneIndex === 0}
                  aria-label={`${lane.title} nach links oder oben verschieben`}
                >
                  <ArrowLeft />
                </button>
                <button
                  type="button"
                  onClick={() => moveLane(lane.id, 1)}
                  disabled={laneIndex === taskLanes.length - 1}
                  aria-label={`${lane.title} nach rechts oder unten verschieben`}
                >
                  <ArrowRight />
                </button>
                <button
                  className="lane-task-add"
                  type="button"
                  aria-label={`Aufgabe in ${lane.title} hinzufügen`}
                  title="Aufgabe hinzufügen"
                  onClick={() => openTaskEditor(undefined, lane.id)}
                >
                  <Plus />
                </button>
              </div>
            </div>
            <div className="task-card-list">
              {laneTasks.map((task) => {
                const reminder = taskReminderState(task, reminderNow);
                const dragging = draggingTaskId === task.id ? "is-dragging" : "";
                const target = dropTarget?.taskId === task.id ? `drop-${dropTarget.position}` : "";
                return (
                  <article
                    key={task.id}
                    data-task-id={task.id}
                    className={`task-card reminder-${reminder} ${dragging} ${target}`}
                    onContextMenu={(event) => event.preventDefault()}
                    onPointerDown={beginDrag}
                    onPointerMove={(event) => dragTask(event, task.id)}
                    onPointerUp={(event) => dropTask(event, task.id)}
                    onPointerCancel={cancelDrag}
                  >
                    <span
                      className="task-drag-handle"
                      title="Am Griff ziehen, um die Aufgabe zu verschieben"
                      aria-hidden="true"
                    >
                      <GripVertical />
                    </span>
                    <button
                      type="button"
                      className="task-check task-card-check"
                      aria-label={`${task.title} erledigen`}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => completeTask(task)}
                    >
                      <span className="task-check-mark" aria-hidden="true" />
                    </button>
                    <button
                      className="task-card-main"
                      type="button"
                      aria-describedby={`task-move-${task.id}`}
                      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                      onKeyDown={(event) => moveTaskByKey(event, task, laneTasks)}
                      onClick={() => {
                        if (!suppressTaskClick.current) openTaskEditor(task);
                      }}
                    >
                      <span hidden id={`task-move-${task.id}`}>
                        Mit Alt und Pfeiltasten oder über den Griff verschieben
                      </span>
                      <strong>{task.title}</strong>
                      {(task.description ?? task.note) && <p>{task.description ?? task.note}</p>}
                      <span className="task-card-meta">
                        <TaskAssignee person={task.assignee} />
                        {task.dueDate && (
                          <time dateTime={task.dueDate}>
                            {formatTaskDate(task.dueDate)}
                            {task.dueTime && ` · ${task.dueTime}`}
                          </time>
                        )}
                        <TaskReminderLabel task={task} now={reminderNow} />
                        {task.priority && (
                          <em className={`task-priority task-priority--${task.priority}`}>{task.priority}</em>
                        )}
                      </span>
                      <TaskActivity task={task} readIds={readTaskComments[task.id]} author={commentAuthor} />
                    </button>
                  </article>
                );
              })}
              {laneTasks.length === 0 && <div className="task-column-empty">Keine Aufgaben</div>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

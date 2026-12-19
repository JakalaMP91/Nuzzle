import { useEffect, useState } from "react";
import { Undo2, X } from "lucide-react";
import type { ShoppingItem } from "@/features/shopping/model";
import type { HouseholdTask } from "@/features/tasks/model";

type UndoAction = { kind: "purchase" | "item-delete"; item: ShoppingItem } | { kind: "task"; task: HouseholdTask };

type UndoKind = UndoAction["kind"];

export function useActionToast() {
  const [action, setUndo] = useState<UndoAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function clearUndo(kind?: UndoKind) {
    setUndo((current) => (!kind || current?.kind === kind ? null : current));
  }

  function showUndo(next: UndoAction) {
    setNotice(null);
    setUndo(next);
  }

  function showNotice(message: string) {
    setUndo(null);
    setNotice(message);
  }

  useEffect(() => {
    if (!action && !notice) return;
    const timeout = window.setTimeout(() => {
      setUndo(null);
      setNotice(null);
    }, 4200);
    return () => window.clearTimeout(timeout);
  }, [action, notice]);

  return { action, notice, showUndo, showNotice, setNotice, clearUndo };
}

export type ActionToast = Pick<
  ReturnType<typeof useActionToast>,
  "showUndo" | "showNotice" | "setNotice" | "clearUndo"
>;

export function ActionToastView({
  toast,
  undoPurchase,
  undoDeletion,
  undoTask,
}: {
  toast: ReturnType<typeof useActionToast>;
  undoPurchase: (item: ShoppingItem) => void;
  undoDeletion: (item: ShoppingItem) => void;
  undoTask: (task: HouseholdTask) => void;
}) {
  const { action, notice, clearUndo, setNotice } = toast;
  if (!action && !notice) return null;

  function undo() {
    if (!action) return;
    if (action.kind === "task") undoTask(action.task);
    else if (action.kind === "purchase") undoPurchase(action.item);
    else undoDeletion(action.item);
  }

  return (
    <div className="undo-toast" role="status">
      <span>
        {action ? (
          <>
            <strong>{action.kind === "task" ? action.task.title : action.item.name}</strong>{" "}
            {action.kind === "item-delete" ? "gelöscht" : "erledigt"}
          </>
        ) : (
          notice
        )}
      </span>
      {action && (
        <button onClick={undo} type="button">
          <Undo2 />
          Rückgängig
        </button>
      )}
      <button
        className="toast-close"
        onClick={() => {
          clearUndo();
          setNotice(null);
        }}
        type="button"
        aria-label="Hinweis schließen"
      >
        <X />
      </button>
    </div>
  );
}

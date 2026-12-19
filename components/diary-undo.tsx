"use client";

import type { useDiaryData } from "@/lib/use-diary-data";

export function DiaryUndo({ undo, restore, working }: Pick<ReturnType<typeof useDiaryData>, "undo" | "restore" | "working">) {
  if (!undo) return null;
  return <div className="undo-toast" role="status"><span>{undo.error || "Eintrag gelöscht."}</span>
    <button type="button" disabled={working} onClick={() => void restore()}>Rückgängig</button>
  </div>;
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { useDiaryCycle } from "@/lib/use-diary-cycle";

export function DiaryCycleSettings({ cycle }: { cycle: ReturnType<typeof useDiaryCycle> }) {
  const { snapshot, error, refresh, change } = cycle;
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");

  async function save(erase: boolean, enabled: boolean) {
    if (!snapshot) return;
    setBusy(true);
    setMessage("");
    try {
      await change(erase ? { action: "erase", revision: snapshot.revision }
        : { action: "enabled", enabled, revision: snapshot.revision });
      setConfirm(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Die Änderung konnte nicht gespeichert werden.");
    } finally { setBusy(false); }
  }

  return <details>
    <summary>Zyklus-Tracking</summary>
    <p>Deine Zykluseinträge sind nur in deinem persönlichen Tagebuch sichtbar.</p>
    {snapshot ? <>
      <label className="diary-check"><input type="checkbox" checked={snapshot.enabled} disabled={busy}
        onChange={event => void save(false, event.target.checked)} />Zyklus-Tracking aktivieren</label>
      {snapshot.hasEntries && <>
        <p>Beim Ausschalten werden deine Einträge ausgeblendet. Du kannst sie hier separat löschen.</p>
        {confirm ? <div className="diary-cycle-confirm" role="group" aria-label="Alle Zykluseinträge löschen">
          <p>Alle deine Zykluseinträge werden endgültig gelöscht.</p>
          <div className="diary-actions">
            <Button type="button" variant="destructive" disabled={busy} onClick={() => void save(true, snapshot.enabled)}>Endgültig löschen</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(false)}>Abbrechen</Button>
          </div>
        </div> : <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(true)}>Alle Zykluseinträge löschen</Button>}
      </>}
    </> : error ? <div className="diary-actions"><p role="status">{error}</p>
      <Button type="button" variant="outline" onClick={() => void refresh()}>Erneut versuchen</Button></div>
      : <p role="status">Einstellung wird geladen …</p>}
    {message && <p role="alert">{message}</p>}
  </details>;
}

"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cycleFlows, cycleKinds, cycleSymptoms, parseCycleEntry, type CycleEntry } from "@/lib/diary-cycle";
import { futureDiaryDateMessage, isFutureDiaryDate } from "@/lib/diary-date";
import { SyncConflictReview } from "./sync-conflict-review";

const previewEntry = ({ start, kind, flow, symptoms, note }: CycleEntry) => ({ start, kind: cycleKinds[kind], flow: flow ? cycleFlows[flow] : null, symptoms, note });

export function DiaryCycleEditor({ initial, today, entries, onEdit, onSave, onDelete, onClose }: {
  initial: CycleEntry;
  today: string;
  entries: CycleEntry[];
  onEdit: (entry: CycleEntry) => void;
  onSave: (entry: CycleEntry) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const update = (patch: Partial<CycleEntry>) => setDraft(current => ({ ...current, ...patch }));
  const title = initial.revision ? "Zykluseintrag bearbeiten" : "Blutung erfassen";
  const occupied = entries.find(entry => entry.start === draft.start && entry.id !== draft.id);
  const saved = initial.revision ? entries.find(entry => entry.id === initial.id) : undefined;
  const outdated = saved && saved.revision !== initial.revision ? saved : undefined;
  const missing = initial.revision > 0 && !saved;
  const future = isFutureDiaryDate(draft.start, today);
  const dateError = future ? futureDiaryDateMessage : occupied ? "Für dieses Datum gibt es bereits einen Zykluseintrag." : "";

  async function save(remove: boolean, acceptedRevision?: number) {
    if (busy || missing || (outdated && acceptedRevision !== outdated.revision) || (!remove && dateError)) return;
    const parsed = parseCycleEntry({ ...draft, revision: acceptedRevision ?? draft.revision }, today);
    if (!remove && !parsed) { setError("Bitte prüfe das Datum des Eintrags."); return; }
    setBusy(true);
    setError("");
    try {
      if (remove) await onDelete();
      else if (parsed) await onSave(parsed);
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Die Änderung konnte nicht gespeichert werden.");
    } finally { setBusy(false); }
  }

  return <Sheet open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <SheetContent side="right" showCloseButton={false} className="editor-sheet diary-sheet">
      <SheetHeader className="editor-sheet-header">
        <button className="editor-back" type="button" disabled={busy} onClick={onClose}><ArrowLeft />Tagebuch</button>
        <SheetTitle>{title}</SheetTitle>
        <SheetDescription>Privater Zykluseintrag</SheetDescription>
      </SheetHeader>
      <form className="diary-form editor-sheet-scroll" onSubmit={event => { event.preventDefault(); void save(false); }}>
        <fieldset disabled={busy}>
          <div>
            <strong>Art der Blutung</strong>
            <div className="diary-chips" role="group" aria-label="Art der Blutung">
              {(Object.keys(cycleKinds) as CycleEntry["kind"][]).map(kind => <button key={kind} type="button" aria-pressed={draft.kind === kind}
                onClick={() => update({ kind, ...(kind === "spotting" && { flow: null }) })}>{cycleKinds[kind]}</button>)}
            </div>
          </div>
          <label>Datum<input type="date" required min="0100-01-01" aria-invalid={Boolean(dateError)}
            aria-describedby={dateError ? "diary-cycle-date-error" : undefined}
            value={draft.start} onChange={event => { setError(""); update({ start: event.target.value }); }} /></label>
          {dateError && <p className="diary-field-error" id="diary-cycle-date-error" role="alert">{dateError}</p>}
          {occupied && <Button type="button" variant="outline" onClick={() => onEdit(occupied)}>Vorhandenen Eintrag öffnen</Button>}
          {draft.kind === "period" &&
            <div>
              <strong>Blutungsstärke (optional)</strong>
              <div className="diary-chips" role="group" aria-label="Blutungsstärke">
                {(Object.keys(cycleFlows) as NonNullable<CycleEntry["flow"]>[]).map(flow => <button key={flow} type="button"
                  aria-pressed={draft.flow === flow} onClick={() => update({ flow: draft.flow === flow ? null : flow })}>{cycleFlows[flow]}</button>)}
              </div>
            </div>
          }
          <details>
            <summary>Beschwerden ergänzen{draft.symptoms.length > 0 && " (" + draft.symptoms.length + ")"}</summary>
            <div className="diary-chips" role="group" aria-label="Zyklusbeschwerden">
              {cycleSymptoms.map(symptom => <button type="button" key={symptom} aria-pressed={draft.symptoms.includes(symptom)}
                onClick={() => update({ symptoms: draft.symptoms.includes(symptom)
                  ? draft.symptoms.filter(value => value !== symptom) : [...draft.symptoms, symptom] })}>{symptom}</button>)}
            </div>
          </details>
          <label>Notiz (optional)<textarea maxLength={2000} rows={3} value={draft.note}
            onChange={event => update({ note: event.target.value })} /></label>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {missing && <p role="status">Dieser Zykluseintrag ist im gespeicherten Stand nicht mehr verfügbar. Deine Eingaben bleiben hier sichtbar.</p>}
        {outdated && <SyncConflictReview key={outdated.revision} busy={busy} canKeepLocal={!dateError}
          cloudLabel="Gespeicherter Stand" submitLabel="Auswahl übernehmen"
          description="Dieser Zykluseintrag wurde inzwischen geändert. Wähle, welche Fassung du behalten möchtest."
          conflicts={[{ key: draft.id, label: "Zykluseintrag", local: previewEntry(draft), cloud: previewEntry(outdated) }]}
          onResolve={(choices) => { if (choices.get(draft.id) === "cloud") onClose(); else void save(false, outdated.revision); }} />}
        <div className="diary-actions">
          <Button type="submit" disabled={busy || confirmDelete || missing || Boolean(dateError || outdated)}>{busy ? "Wird gespeichert …" : "Speichern"}</Button>
          {initial.revision > 0 && !confirmDelete && <Button type="button" variant="outline" disabled={busy || missing || Boolean(outdated)}
            onClick={() => setConfirmDelete(true)}>Eintrag löschen</Button>}
        </div>
        {confirmDelete && <div className="diary-cycle-confirm" role="group" aria-label="Zykluseintrag löschen">
          <p>Diesen Zykluseintrag endgültig löschen?</p>
          <div className="diary-actions">
            <Button type="button" variant="destructive" disabled={busy || missing || Boolean(outdated)} onClick={() => void save(true)}>Endgültig löschen</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmDelete(false)}>Abbrechen</Button>
          </div>
        </div>}
      </form>
    </SheetContent>
  </Sheet>;
}

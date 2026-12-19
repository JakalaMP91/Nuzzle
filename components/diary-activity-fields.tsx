"use client";

import { useId, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  activityKinds, activityTitleLimit, isActivityName, maxActivityPresets, validActivityDetails,
  type ActivityDetails, type ActivityKind, type ActivityPreset,
} from "@/lib/diary-activity";
import { diaryLabels } from "@/lib/diary-display";
import type { Entry } from "@/lib/diary-model";
import { DiaryNumberScale } from "./diary-number-scale";

const scale = Array.from({ length: 11 }, (_, i) => i);

function Details({ kind, data, symptomNames, onChange, template = false }: {
  kind: ActivityKind; data: Record<string, unknown>; symptomNames: string[];
  onChange: (patch: ActivityDetails) => void; template?: boolean;
}) {
  const suggestionsId = useId();
  return <>
    <label>Dauer in Minuten{template && " (optional)"}<input type="number" inputMode="numeric" min="1" step="1" required={!template}
      value={typeof data.durationMinutes === "number" ? data.durationMinutes : ""}
      onChange={event => onChange({ durationMinutes: event.target.value ? event.target.valueAsNumber : undefined })} /></label>
    {kind === "sport" ? <div>
      <DiaryNumberScale label={template ? "Intensität (optional)" : "Intensität"} values={scale} value={data.intensity}
        onSelect={value => onChange({ intensity: template && data.intensity === value ? undefined : value })} />
      <small>0 = sehr leicht · 10 = maximal</small>
    </div> : <>
      <div>
        <DiaryNumberScale label="Stärke der Besserung (optional)" values={scale} value={data.effect}
          onSelect={value => onChange({ effect: data.effect === value ? undefined : value })} />
        <small>0 = keine Besserung · 10 = vollständig gebessert</small>
      </div>
      <label>Gebessertes Symptom (optional)<input list={suggestionsId} maxLength={activityTitleLimit} placeholder="Wählen oder selbst benennen"
        value={typeof data.improvedSymptom === "string" ? data.improvedSymptom : ""}
        onChange={event => onChange({ improvedSymptom: event.target.value || undefined })} /></label>
      <datalist id={suggestionsId}>{symptomNames.map(name => <option key={name} value={name} />)}</datalist>
    </>}
  </>;
}

export function DiaryActivityFields({ entry, kind, presets, symptomNames, onChange }: {
  entry: Entry; kind: ActivityKind; presets: ActivityPreset[]; symptomNames: string[];
  onChange: (update: (entry: Entry) => Entry) => void;
}) {
  const choices = presets.filter(preset => preset.kind === kind);
  return <>
    {choices.length > 0 && <label>Vorlage<select value="" onChange={event => {
      const preset = choices.find(item => item.id === event.target.value);
      if (!preset) return;
      const { title, durationMinutes, intensity, effect, improvedSymptom } = preset;
      onChange(current => ({ ...current, title, data: { ...current.data, durationMinutes, intensity, effect, improvedSymptom } }));
    }}>
      <option value="">Vorlage auswählen</option>
      {choices.map(preset => <option key={preset.id} value={preset.id}>{preset.title}</option>)}
    </select></label>}
    <label>{kind === "sport" ? "Sportart" : "Art der Behandlung"}<input required maxLength={activityTitleLimit}
      value={entry.title} onChange={event => {
        const title = event.target.value;
        onChange(current => ({ ...current, title }));
      }} /></label>
    <Details kind={kind} data={entry.data} symptomNames={symptomNames}
      onChange={patch => onChange(current => ({ ...current, data: { ...current.data, ...patch } }))} />
  </>;
}

export function DiaryActivityPresets({ presets, symptomNames, onSave }: {
  presets: ActivityPreset[]; symptomNames: string[]; onSave: (presets: ActivityPreset[]) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<ActivityPreset | null>(null);
  const [error, setError] = useState("");

  function edit(preset: ActivityPreset) {
    setError("");
    setDraft(preset);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const preset = { ...draft, title: draft.title.trim(), improvedSymptom: draft.improvedSymptom?.trim() || undefined };
    if (!isActivityName(preset.title) || !validActivityDetails(preset.kind, preset, true)) {
      setError("Bitte Art und Angaben der Vorlage prüfen.");
      return;
    }
    const next = presets.some(item => item.id === preset.id)
      ? presets.map(item => item.id === preset.id ? preset : item) : [...presets, preset];
    if (await onSave(next)) setDraft(null);
  }

  return <details>
    <summary>Sport- und Behandlungsvorlagen ({presets.length})</summary>
    {presets.length > 0 && <ul className="diary-medication-list">{presets.map(preset => <li key={preset.id}>
      <span>{preset.title}<small> · {diaryLabels[preset.kind]}</small></span>
      <Button type="button" variant="ghost" size="icon" aria-label={preset.title + " bearbeiten"} onClick={() => edit(preset)}><Pencil /></Button>
      <Button type="button" variant="ghost" size="icon" aria-label={preset.title + " entfernen"}
        onClick={() => void onSave(presets.filter(item => item.id !== preset.id)).then(ok => { if (ok && draft?.id === preset.id) setDraft(null); })}><Trash2 /></Button>
    </li>)}</ul>}
    {draft ? <form onSubmit={event => void submit(event)}>
      <label>{draft.kind === "sport" ? "Sportart" : "Art der Behandlung"}<input required maxLength={activityTitleLimit} value={draft.title}
        onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
      <Details kind={draft.kind} data={draft} symptomNames={symptomNames} template onChange={patch => setDraft({ ...draft, ...patch })} />
      {error && <p role="alert" className="diary-field-error">{error}</p>}
      <div className="diary-actions"><Button type="submit">Vorlage speichern</Button>
        <Button type="button" variant="outline" onClick={() => setDraft(null)}>Abbrechen</Button></div>
    </form> : <div className="diary-actions">{activityKinds.map(kind => <Button key={kind} type="button" variant="outline"
      disabled={presets.length >= maxActivityPresets} onClick={() => edit({ id: crypto.randomUUID(), kind, title: "" })}>
      <Plus />{kind === "sport" ? "Sportvorlage" : "Behandlungsvorlage"}
    </Button>)}</div>}
  </details>;
}

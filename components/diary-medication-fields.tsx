"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { intakeRelations, maxMedicationPresets, mealOccasions, medicationPresetLabel, medicationTiming,
  type IntakeRelation, type MedicationPreset } from "@/lib/diary-medication";
import { berlinNow, stringList } from "@/lib/diary-display";
import type { Entry } from "@/lib/diary-model";

type PresetDraft = { id: string; name: string; dose: string; unit: string; when: MedicationPreset["when"]; relation: IntakeRelation; time: string; remindFrom?: string };
const emptyDraft = (): PresetDraft => ({ id: crypto.randomUUID(), name: "", dose: "", unit: "", when: "manual", relation: "before", time: "12:00" });
const everyMealRelations = { before: "Vor jeder Mahlzeit", with: "Zu jeder Mahlzeit", after: "Nach jeder Mahlzeit" };

export function DiaryMedicationPresets({ presets, onSave }: {
  presets: MedicationPreset[];
  onSave: (presets: MedicationPreset[]) => Promise<void>;
}) {
  const [draft, setDraft] = useState<PresetDraft | null>(null);
  const update = (patch: Partial<PresetDraft>) => setDraft(current => current && { ...current, ...patch });
  const mealTiming = draft && draft.when !== "clock" && draft.when !== "manual";

  function edit(preset: MedicationPreset) {
    setDraft({ ...emptyDraft(), ...preset });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft || !draft.name.trim() || !draft.dose.trim()) return;
    const base = { id: draft.id, name: draft.name.trim(), dose: draft.dose.trim(), unit: draft.unit.trim() };
    const preset: MedicationPreset = draft.when === "clock"
      ? { ...base, when: "clock", time: draft.time }
      : draft.when === "manual" ? { ...base, when: "manual" }
        : { ...base, when: draft.when, relation: draft.relation, ...(draft.remindFrom && { remindFrom: draft.remindFrom }) };
    const next = presets.some(item => item.id === preset.id)
      ? presets.map(item => item.id === preset.id ? preset : item) : [...presets, preset];
    try { await onSave(next); setDraft(null); } catch { /* The settings panel shows the error. */ }
  }

  return <details>
    <summary>Medikamentenvorlagen ({presets.length})</summary>
    {presets.length > 0 && <ul className="diary-medication-list">{presets.map(preset => <li key={preset.id}>
      <span>{medicationPresetLabel(preset)}{"remindFrom" in preset && preset.remindFrom && <small> · Erinnerung aktiv</small>}</span>
      <Button type="button" variant="ghost" size="icon" aria-label={preset.name + " bearbeiten"} onClick={() => edit(preset)}><Pencil /></Button>
      <Button type="button" variant="ghost" size="icon" aria-label={preset.name + " Vorlage entfernen"} onClick={() => void onSave(presets.filter(item => item.id !== preset.id))
        .then(() => { if (draft?.id === preset.id) setDraft(null); }).catch(() => {})}><Trash2 /></Button>
    </li>)}</ul>}
    {draft ? <form onSubmit={event => void submit(event)}>
      <label>Medikament<input required maxLength={160} value={draft.name} onChange={event => update({ name: event.target.value })} /></label>
      <div className="diary-pair">
        <label>Dosis<input required maxLength={60} value={draft.dose} placeholder="z. B. 10" onChange={event => update({ dose: event.target.value })} /></label>
        <label>Einheit<input maxLength={40} value={draft.unit} placeholder="z. B. g" onChange={event => update({ unit: event.target.value })} /></label>
      </div>
      <div className="diary-pair">
        <label>Einnahmezeitpunkt<select value={draft.when} onChange={event => {
          const when = event.target.value as MedicationPreset["when"];
          update({ when, remindFrom: when !== "clock" && when !== "manual" && draft.remindFrom ? berlinNow() : undefined });
        }}>
          <option value="manual">Ohne festen Zeitpunkt</option>
          <option value="everyMeal">Jede Mahlzeit</option>
          {Object.entries(mealOccasions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          <option value="clock">Feste Uhrzeit</option>
        </select></label>
        {draft.when === "clock" && <label>Uhrzeit<input type="time" required value={draft.time} onChange={event => update({ time: event.target.value })} /></label>}
        {mealTiming && <label>Bezug zur Mahlzeit<select value={draft.relation} onChange={event => update({ relation: event.target.value as IntakeRelation })}>
            {Object.entries(draft.when === "everyMeal" ? everyMealRelations : intakeRelations).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>}
      </div>
      {mealTiming && <label className="diary-check"><input type="checkbox" checked={Boolean(draft.remindFrom)}
        onChange={event => update({ remindFrom: event.target.checked ? berlinNow() : undefined })} />Zu Beginn des Mahlzeitenfensters erinnern</label>}
      <div className="diary-actions"><Button type="submit">Vorlage speichern</Button>
        <Button type="button" variant="outline" onClick={() => setDraft(null)}>Abbrechen</Button></div>
    </form> : <Button type="button" variant="outline" disabled={presets.length >= maxMedicationPresets} onClick={() => setDraft(emptyDraft())}><Plus />Vorlage hinzufügen</Button>}
  </details>;
}

export function DiaryMedicationFields({ entry, profile, presets, onChange }: {
  entry: Entry;
  profile?: Entry;
  presets: MedicationPreset[];
  onChange: (update: (entry: Entry) => Entry) => void;
}) {
  const [selected, setSelected] = useState(String(entry.data.presetId ?? ""));
  const update = (patch: Record<string, unknown>) => onChange(current => ({ ...current, data: { ...current.data, ...patch } }));
  function choose(id: string) {
    setSelected(id);
    const preset = presets.find(item => item.id === id);
    if (!preset) { update({ presetId: undefined }); return; }
    onChange(current => ({ ...current, title: preset.name,
      at: preset.when === "clock" ? current.at.slice(0, 10) + "T" + preset.time : current.at,
      data: { ...current.data, dose: preset.dose, unit: preset.unit,
        reason: preset.when === "manual" && current.data.presetId === undefined ? current.data.reason : preset.when === "manual" ? undefined : medicationTiming(preset), presetId: preset.id },
    }));
  }
  return <>
    {presets.length > 0 && <label>Medikamentenvorlage<select value={selected} onChange={event => choose(event.target.value)}>
      <option value="">Manuell eingeben</option>
      {presets.map(item => <option key={item.id} value={item.id}>{medicationPresetLabel(item)}</option>)}
    </select></label>}
    <label>Medikament<input required list="diary-meds" value={entry.title} onChange={event => {
      const title = event.target.value;
      setSelected("");
      onChange(current => ({ ...current, title, data: { ...current.data, presetId: undefined } }));
    }} /></label>
    <datalist id="diary-meds">{stringList(profile?.data.medTemplates).map(value => <option key={value}>{value}</option>)}</datalist>
    <div className="diary-pair">
      <label>Dosis<input value={String(entry.data.dose ?? "")} onChange={event => update({ dose: event.target.value })} /></label>
      <label>Einheit<input placeholder="z. B. mg" value={String(entry.data.unit ?? "")} onChange={event => update({ unit: event.target.value })} /></label>
    </div>
    <label>Anlass (optional)<input value={String(entry.data.reason ?? "")} onChange={event => update({ reason: event.target.value })} /></label>
  </>;
}

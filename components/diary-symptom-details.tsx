"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { maxMedicationPresets, type MedicationPreset } from "@/lib/diary-medication";
import {
  headacheQuestions, isHeadacheDetails, isHeadacheTitle, isSymptomImpact, medicationEffects, symptomImpactQuestions,
  type HeadacheDetails, type HeadacheMedication, type MedicationEffect,
} from "@/lib/diary-symptom-details";

function YesNo({ label, value, onChange }: { label: string; value?: boolean; onChange: (value?: boolean) => void }) {
  return <div className="diary-answer" role="group" aria-label={label}>
    <span>{label}</span>
    <div className="diary-chips">
      <button type="button" aria-pressed={value === true} onClick={() => onChange(value === true ? undefined : true)}>Ja</button>
      <button type="button" aria-pressed={value === false} onClick={() => onChange(value === false ? undefined : false)}>Nein</button>
    </div>
  </div>;
}

export function DiarySymptomDetails({ title, data, presets, onChange }: {
  title: string; data: Record<string, unknown>; presets: MedicationPreset[]; onChange: (patch: Record<string, unknown>) => void;
}) {
  const impact = isSymptomImpact(data.impact) ? data.impact : {};
  const headache = isHeadacheDetails(data.headache) ? data.headache : {};
  return <>
    <details>
      <summary>Auswirkungen (optional)</summary>
      {symptomImpactQuestions.map(([key, label]) => <YesNo key={key} label={label} value={impact[key]} onChange={value => {
        const next = { ...impact };
        if (value === undefined) delete next[key];
        else next[key] = value;
        onChange({ impact: Object.keys(next).length ? next : undefined });
      }} />)}
    </details>
    {isHeadacheTitle(title) && <details>
      <summary>Kopfschmerzen beschreiben (optional)</summary>
      {headacheQuestions.map(({ title, questions }) => <section key={title} className="diary-symptom-questions" aria-label={title}>
        <h3>{title}</h3>
        {questions.map(([key, label]) => <YesNo key={key} label={label} value={headache.answers?.[key]} onChange={value => {
          const answers = { ...headache.answers };
          if (value === undefined) delete answers[key];
          else answers[key] = value;
          onChange({ headache: { ...headache, answers } });
        }} />)}
      </section>)}
      <section className="diary-symptom-questions" aria-label="Akutmedikation">
        <h3>Akutmedikation</h3>
        <YesNo label="Medikamente eingenommen?" value={headache.medicationTaken} onChange={value => {
          onChange({ headache: { ...headache, medicationTaken: value, medications: value === true ? headache.medications : undefined } });
        }} />
        {headache.medicationTaken === true && <HeadacheMedications headache={headache} presets={presets}
          onChange={medications => onChange({ headache: { ...headache, medications } })} />}
      </section>
    </details>}
  </>;
}

function HeadacheMedications({ headache, presets, onChange }: {
  headache: HeadacheDetails; presets: MedicationPreset[]; onChange: (items: HeadacheMedication[]) => void;
}) {
  const medications = headache.medications ?? [];
  const available = medications.length < maxMedicationPresets ? presets.filter(preset => !medications.some(item => item.presetId === preset.id)) : [];
  const update = (id: string, patch: Partial<HeadacheMedication>) => {
    onChange(medications.map(item => item.presetId === id ? { ...item, ...patch } : item));
  };
  return <>
    {available.length > 0 && <label>Medikament hinzufügen<select value="" onChange={event => {
      const preset = available.find(item => item.id === event.target.value);
      if (preset) onChange([...medications, { presetId: preset.id, name: preset.name, dose: preset.dose, unit: preset.unit }]);
    }}>
      <option value="">Vorlage auswählen</option>
      {available.map(preset => <option key={preset.id} value={preset.id}>{[preset.name, preset.dose, preset.unit].filter(Boolean).join(" ")}</option>)}
    </select></label>}
    {presets.length === 0 && medications.length === 0 && <small>Unter Tagebuch → Einstellungen kannst du Medikamentenvorlagen anlegen.</small>}
    {medications.map(item => <section key={item.presetId} className="diary-headache-medication" aria-label={item.name}>
      <div className="diary-duration-heading">
        <strong>{item.name}</strong>
        <Button type="button" variant="ghost" size="icon" aria-label={item.name + " entfernen"}
          onClick={() => onChange(medications.filter(medication => medication.presetId !== item.presetId))}><X /></Button>
      </div>
      <div className="diary-pair">
        <label>Menge pro Einnahme<input inputMode="decimal" maxLength={60} value={item.dose ?? ""}
          onChange={event => update(item.presetId, { dose: event.target.value })} /></label>
        <label>Einheit<input maxLength={40} value={item.unit ?? ""}
          onChange={event => update(item.presetId, { unit: event.target.value })} /></label>
      </div>
      <div className="diary-pair">
        <label>Einnahmen pro Tag<input type="number" inputMode="numeric" min="1" step="1" value={item.timesPerDay ?? ""}
          onChange={event => {
            const count = event.target.valueAsNumber;
            if (!event.target.value || Number.isSafeInteger(count) && count > 0) {
              update(item.presetId, { timesPerDay: event.target.value ? count : undefined });
            }
          }} /></label>
        <label>Wirkung<select value={item.effect ?? ""} onChange={event =>
          update(item.presetId, { effect: (event.target.value || undefined) as MedicationEffect | undefined })}>
          <option value="">Keine Angabe</option>
          {Object.entries(medicationEffects).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>
    </section>)}
  </>;
}

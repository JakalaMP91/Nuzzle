"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { berlinNow, stringList, symptoms } from "@/lib/diary-display";
import type { Entry } from "@/lib/diary-model";
import { DiaryNumberScale } from "./diary-number-scale";
import { DiarySymptomDetails } from "./diary-symptom-details";
import type { MedicationPreset } from "@/lib/diary-medication";

const durationChoices = [0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 24];

export function DiarySymptomFields({ entry, profile, entries, presets, onChange }: {
  entry: Entry;
  profile?: Entry;
  entries: Entry[];
  presets: MedicationPreset[];
  onChange: (update: (entry: Entry) => Entry) => void;
}) {
  const data = entry.data;
  const date = entry.at.slice(0, 10);
  const duration = typeof data.durationHours === "number" ? data.durationHours : undefined;
  const [customDuration, setCustomDuration] = useState(duration !== undefined && !durationChoices.includes(duration) ? String(duration) : "");
  const end = typeof data.end === "string" ? data.end : "";
  const hasTime = data.dateOnly !== true;
  const focus = profile?.data.focus;
  const defaults = focus === "Darm" ? symptoms.Darm : focus === "Magen" ? symptoms.Magen : [...symptoms.Magen, ...symptoms.Darm];
  const favorites = stringList(profile?.data.favorites);
  const recorded = entries.filter(item => item.kind === "symptom" && item.person === entry.person).map(item => item.title);
  const choices = [...new Set([...favorites, "Kopfschmerz", ...defaults, ...recorded])];
  const offers = [...new Set(favorites.length ? favorites : ["Kopfschmerz", ...defaults])].slice(0, 5);
  const setData = (patch: Record<string, unknown>) => onChange(current => ({ ...current, data: { ...current.data, ...patch } }));
  const setTitle = (title: string) => onChange(current => ({ ...current, title }));

  function setDuration(value?: number) {
    setData({ durationHours: value, ...(value !== undefined && { ongoing: false, ongoingSince: undefined }) });
  }

  return <>
    <label>Symptom<input required list="diary-symptoms" placeholder="Wählen oder selbst benennen" value={entry.title} onChange={event => setTitle(event.target.value)} /></label>
    <datalist id="diary-symptoms">{choices.map(choice => <option key={choice}>{choice}</option>)}</datalist>
    <div className="diary-chips">{offers.map(choice => <button type="button" key={choice} aria-pressed={entry.title === choice} onClick={() => setTitle(choice)}>{choice}</button>)}</div>
    <div><DiaryNumberScale label="Stärke" values={Array.from({length:11}, (_, value) => value)} value={data.severity}
      onSelect={severity => setData({ severity })} />
      <small>0 = keine Beschwerden · 10 = stärkste Beschwerden</small></div>
    <div role="group" aria-label="Dauer in Stunden">
      <div className="diary-duration-heading"><strong>Dauer (optional){duration !== undefined ? " · " + duration.toLocaleString("de-DE") + " h" : ""}</strong>
        {duration !== undefined && <Button variant="ghost" type="button" onClick={() => { setCustomDuration(""); setDuration(); }}>Zurücksetzen</Button>}
      </div>
      <div className="diary-scale diary-duration-scale">{durationChoices.map(value => <button type="button" key={value} aria-pressed={!customDuration && duration === value}
        onClick={() => { setCustomDuration(""); setDuration(value); }}>{value.toLocaleString("de-DE")}</button>)}
        <input aria-label="Andere Dauer in Stunden" type="number" inputMode="decimal" min="0.01" max="24" step="any"
          placeholder="Andere" value={customDuration}
          onChange={event => { setCustomDuration(event.target.value); setDuration(event.target.value ? Number(event.target.value) : undefined); }} />
      </div>
    </div>
    <label className="diary-check"><input type="checkbox" checked={data.ongoing === true}
      onChange={event => {
        if (event.target.checked) setCustomDuration("");
        setData({ ongoing: event.target.checked, ongoingSince: event.target.checked ? Math.floor(Date.now() / 60_000) * 60_000 : undefined,
          ...(event.target.checked && { end: undefined, durationHours: undefined }) });
      }} />Dauert an</label>
    {data.ongoing === true && entry.revision > 0 && <Button variant="outline" type="button" onClick={() => setData({ ongoing: false, ongoingSince: undefined, end: berlinNow() })}>Jetzt beenden</Button>}
    <DiarySymptomDetails title={entry.title} data={data} presets={presets} onChange={setData} />
    <details>
      <summary>Ende oder Mahlzeit ergänzen</summary>
      {!data.ongoing && <label>Ende (optional)<input type="datetime-local" min={entry.at} value={end} onChange={event => setData({ end: event.target.value || undefined })} /></label>}
      <label>Mahlzeit zur Orientierung<select value={String(data.mealId ?? "")} onChange={event => setData({ mealId: event.target.value || undefined })}>
        <option value="">Keine Verknüpfung</option>
        {entries.filter(item => item.kind === "meal" && item.person === entry.person && (hasTime ? item.at <= entry.at : item.at.slice(0, 10) <= date))
          .sort((a,b) => b.at.localeCompare(a.at)).map(item => <option key={item.id} value={item.id}>{item.at.replace("T"," ")} · {item.title}</option>)}
      </select></label>
    </details>
  </>;
}

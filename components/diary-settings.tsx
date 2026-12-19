"use client";

import { useState } from "react";
import { ChevronDown, NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Entry, Kind } from "@/lib/diary-model";
import { berlinNow, diaryLabels, newEntry, sharingLabels, stringList, symptoms, type Snapshot } from "@/lib/diary-display";
import { medicationPresets } from "@/lib/diary-medication";
import { symptomColorKey } from "@/lib/diary-symptom-colors";
import { DiaryMedicationPresets } from "./diary-medication-fields";
import { DiarySymptomColorSettings } from "./diary-symptom-color-settings";
import { useDiaryCycle } from "@/lib/use-diary-cycle";
import { DiaryCycleSettings } from "./diary-cycle-settings";
import { activityPresets } from "@/lib/diary-activity";
import { DiaryActivityPresets } from "./diary-activity-fields";
import { symptomReminders } from "@/lib/diary-symptom-reminders";
import { hiddenDiaryKinds, optionalDiaryKinds, type OptionalDiaryKind } from "@/lib/diary-tracking";
import { useDiaryData } from "@/lib/use-diary-data";
import { DiaryUndo } from "./diary-undo";
import "@/app/diary.css";

export function DiarySettingsSection({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <details className="settings-card settings-diary" open={open} onToggle={event => {
    if (event.target === event.currentTarget) onOpenChange(event.currentTarget.open);
  }}>
    <summary><NotebookPen aria-hidden="true" /><span>Tagebuch</span><ChevronDown aria-hidden="true" /></summary>
    {open && <DiarySettingsContent />}
  </details>;
}

function DiarySettingsContent() {
  const { state, loadError, refresh, mutate, save, remove, undo, restore, working } = useDiaryData();
  const cycle = useDiaryCycle(state?.person);
  return <div className="settings-diary-content">
    {loadError && <p role="status">{loadError} <Button type="button" variant="outline" onClick={() => void refresh()}>Erneut versuchen</Button></p>}
    {state ? <DiarySettings key={state.person + state.sharingRevision} state={state} cycle={cycle} save={save} remove={remove}
      share={async (shared, meals, medications, symptoms) => {
        await mutate({ action: "sharing", revision: state.sharingRevision, shared, allowPartnerMeals: meals,
          allowPartnerMedications: medications, allowPartnerSymptoms: symptoms });
      }} /> : !loadError && <p role="status">Persönliche Tagebuch-Einstellungen werden geladen …</p>}
    <DiaryUndo undo={undo} restore={restore} working={working} />
  </div>;
}

type Props={state:Snapshot; save:(entries:Entry[])=>Promise<void>;remove:(entry:Entry)=>Promise<void>;share:(shared:Kind[],meals:boolean,medications:boolean,symptoms:boolean)=>Promise<void>;
  cycle: ReturnType<typeof useDiaryCycle>};
function DiarySettings({state,save,remove,share,cycle}:Props) {
  const profile=state.entries.find(e=>e.kind==="profile" && e.person===state.person);
  const [focus,setFocus]=useState(String(profile?.data.focus||"Beides"));
  const [favorites,setFavorites]=useState(stringList(profile?.data.favorites).join(", "));
  const [shared,setShared]=useState(state.shared);
  const [allowed,setAllowed]=useState(state.allowPartnerMeals);
  const [medicationsAllowed,setMedicationsAllowed]=useState(state.allowPartnerMedications);
  const [symptomsAllowed,setSymptomsAllowed]=useState(state.allowPartnerSymptoms);
  const [mode,setMode]=useState("daily");
  const [time,setTime]=useState("20:00");
  const [delay,setDelay]=useState(60);
  const [med,setMed]=useState("");
  const [quietStart,setQuietStart]=useState("22:00");
  const [quietEnd,setQuietEnd]=useState("07:00");
  const [symptomSchedule, setSymptomSchedule] = useState(() => symptomReminders(profile?.data.symptomReminders));
  const [trackingDraft, setTrackingDraft] = useState<OptionalDiaryKind[] | null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const today=berlinNow().slice(0,10);
  const reminders=state.entries.filter(e=>e.kind==="reminder"&&e.person===state.person);
  const run=async(action:()=>Promise<void>)=>{setBusy(true);setMessage("");try{await action();setMessage("Gespeichert.");return true;}catch(e){setMessage(e instanceof Error?e.message:"Speichern fehlgeschlagen.");return false;}finally{setBusy(false);}};
  const saveProfile = (data: Record<string, unknown>) => save([{ ...(profile || newEntry("profile",state.person,today)),
    title:"Persönliche Auswahl", data: { ...profile?.data, ...data } }]);
  const allSymptoms = [...symptoms.Magen, ...symptoms.Darm, ...stringList(profile?.data.favorites),
    ...state.entries.filter(entry => entry.person === state.person && entry.kind === "symptom").map(entry => entry.title)];
  const knownSymptoms = new Map<string, string>();
  for (const name of allSymptoms) {
    const key = symptomColorKey(name);
    if (key && key.length <= 120 && !knownSymptoms.has(key)) knownSymptoms.set(key, name.trim());
  }
  const symptomNames = [...knownSymptoms.values()].sort((a,b) => a.localeCompare(b,"de"));
  const list=(text:string)=>[...new Set(text.split(",").map(s=>s.trim()).filter(Boolean))];
  const hidden = trackingDraft ?? hiddenDiaryKinds(profile?.data.hiddenDiaryKinds);
  return <section aria-label="Persönliche Tagebuch-Einstellungen" className="diary-form"><p>Einstellungen für {state.person}</p><fieldset disabled={busy}>
    <details><summary>Erfassung</summary>
      <form onSubmit={async event => {
        event.preventDefault();
        if (trackingDraft && await run(() => saveProfile({ hiddenDiaryKinds: trackingDraft }))) setTrackingDraft(null);
      }}>
        <p>Wähle, welche Ereignisse du im Tagebuch erfassen und sehen möchtest. Vorhandene Einträge bleiben gespeichert.</p>
        <fieldset aria-label="Ereignisarten" className="diary-tracking">
          {optionalDiaryKinds.map(kind => <label key={kind} className="diary-check">
            <input type="checkbox" checked={!hidden.includes(kind)} onChange={event => setTrackingDraft(event.target.checked
              ? hidden.filter(value => value !== kind) : [...hidden, kind])} />
            {diaryLabels[kind]}
          </label>)}
        </fieldset>
        <Button type="submit" disabled={trackingDraft === null}>Erfassung speichern</Button>
      </form>
    </details>
    <details><summary>Häufige Symptome</summary>
      <label>Mein Schwerpunkt<select value={focus} onChange={e=>setFocus(e.target.value)}>{["Magen","Darm","Beides"].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Häufige Symptome (mit Komma trennen)<input value={favorites} onChange={e=>setFavorites(e.target.value)} /></label>
      <Button type="button" onClick={()=>void run(()=>saveProfile({focus,favorites:list(favorites)}))}>Auswahl speichern</Button>
    </details>
    <DiarySymptomColorSettings person={state.person} names={symptomNames} saved={profile?.data.symptomColors}
      onSave={symptomColors => run(() => saveProfile({ symptomColors }))} />
    <DiaryCycleSettings key={state.person} cycle={cycle} />
    <DiaryMedicationPresets presets={medicationPresets(profile?.data.medicationPresets)} onSave={async next => {
      if (!await run(() => saveProfile({ medicationPresets: next }))) throw new Error("Vorlage konnte nicht gespeichert werden");
    }} />
    <DiaryActivityPresets presets={activityPresets(profile?.data.activityPresets)} symptomNames={symptomNames}
      onSave={next => run(() => saveProfile({ activityPresets: next }))} />
    <details><summary>Freigaben für {state.partner}</summary><p>Wähle die Kategorien, die {state.partner} sehen und exportieren darf. Du kannst die Freigabe hier widerrufen.</p>
    {Object.entries(sharingLabels).map(([k,label])=><label key={k} className="diary-check"><input type="checkbox" checked={shared.includes(k as Kind)} onChange={e=>setShared(e.target.checked?[...shared,k as Kind]:shared.filter(s=>s!==k))}/>{label}</label>)}
    <label className="diary-check"><input type="checkbox" checked={allowed} onChange={e=>setAllowed(e.target.checked)}/>{state.partner} darf Mahlzeiten für mich eintragen</label>
    <label className="diary-check"><input type="checkbox" checked={medicationsAllowed} onChange={e=>setMedicationsAllowed(e.target.checked)}/>{state.partner} darf Einnahmen für mich eintragen und meine Medikamentenvorlagen sehen</label>
    <label className="diary-check"><input type="checkbox" checked={symptomsAllowed}
      onChange={event=>setSymptomsAllowed(event.target.checked)}/>{state.partner} darf Symptome für mich eintragen</label>
    <Button type="button" onClick={()=>void run(()=>share(shared,allowed,medicationsAllowed,symptomsAllowed))}>Freigaben speichern</Button></details>
    <details><summary>Andauernde Symptome</summary>
      <form onSubmit={event => {
        event.preventDefault();
        void run(() => saveProfile({ symptomReminders: symptomSchedule }));
      }}>
        <p>Nuzzle fragt nach, solange ein Symptom als „Dauert an“ eingetragen ist.</p>
        <label className="diary-check"><input type="checkbox" checked={symptomSchedule.afterEnabled}
          onChange={event => setSymptomSchedule(current => ({ ...current, afterEnabled: event.target.checked }))} />Einmal nach einer festgelegten Dauer erinnern</label>
        <label>Stunden bis zur Erinnerung<input required type="number" min="1" max="24" step="1" value={symptomSchedule.afterHours || ""}
          onChange={event => setSymptomSchedule(current => ({ ...current, afterHours: Number(event.target.value) }))} /></label>
        <label className="diary-check"><input type="checkbox" checked={symptomSchedule.eveningEnabled}
          onChange={event => setSymptomSchedule(current => ({ ...current, eveningEnabled: event.target.checked }))} />Abends erinnern</label>
        <label>Uhrzeit am Abend<input type="time" required value={symptomSchedule.eveningTime}
          onChange={event => setSymptomSchedule(current => ({ ...current, eveningTime: event.target.value }))} /></label>
        <Button type="submit">Symptomerinnerungen speichern</Button>
      </form>
    </details>
    <details><summary>Erinnerungen ({reminders.length})</summary><p>Aktiviere Benachrichtigungen in den Nuzzle-Einstellungen. Medikamentennamen können auf dem Sperrbildschirm erscheinen.</p>
    {reminders.map(r=><div key={r.id} className="diary-reminder-row"><strong>{r.data.mode === "daily" && r.title === "Tagesabschluss" ? "Tagebuch" : r.title}</strong><span>{r.data.paused?"Pausiert":r.data.mode==="afterMeal"?String(r.data.delayMinutes)+" Min. nach dem Essen":String(r.data.time)+" Uhr"}{r.data.snoozeUntil && String(r.data.snoozeUntil)>berlinNow()?" · Verschoben bis "+String(r.data.snoozeUntil).replace("T"," "):""}</span><div className="diary-chips">
    <button type="button" onClick={()=>void run(()=>save([{...r,data:{...r.data,paused:!r.data.paused}}]))}>{r.data.paused?"Fortsetzen":"Pausieren"}</button>
    <button type="button" onClick={()=>void run(()=>save([{...r,data:{...r.data,snoozeUntil:berlinNow(Date.now()+3600_000)}}]))}>1 Stunde verschieben</button><button type="button" onClick={()=>void run(()=>remove(r))}>Entfernen</button></div></div>)}
    <form onSubmit={e=>{e.preventDefault();void run(()=>save([{...newEntry("reminder",state.person,today),title:mode==="medication"?med.trim():mode==="daily"?"Tagebuch":"Nach dem Essen",data:{mode,time,delayMinutes:delay,quietStart,quietEnd,paused:false}}]));}}>
      <label>Neue Erinnerung<select value={mode} onChange={e=>setMode(e.target.value)}><option value="daily">Täglich ans Tagebuch erinnern</option><option value="afterMeal">Nach dem Essen</option><option value="medication">Medikament</option></select></label>
      {mode==="medication" && <label>Medikament<input required value={med} onChange={e=>setMed(e.target.value)}/></label>}
      {mode==="afterMeal"?<label>Abstand in Minuten<input type="number" min="1" max="1440" required value={delay} onChange={e=>setDelay(Number(e.target.value))}/></label>:<label>Uhrzeit<input type="time" required value={time} onChange={e=>setTime(e.target.value)}/></label>}
      <div className="diary-pair"><label>Ruhezeit ab<input type="time" required value={quietStart} onChange={e=>setQuietStart(e.target.value)}/></label><label>Ruhezeit bis<input type="time" required value={quietEnd} onChange={e=>setQuietEnd(e.target.value)}/></label></div>
      <Button type="submit">Erinnerung hinzufügen</Button></form>
    </details></fieldset>{message && <p role="status">{message}</p>}</section>;
}

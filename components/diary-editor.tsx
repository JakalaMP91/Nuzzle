"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, GitBranch, Star, Trash2, UserRound, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useDiaryOperation } from "./diary-assist";
import { DiaryMealFields } from "./diary-meal-fields";
import { DiarySymptomFields } from "./diary-symptom-fields";
import { DiaryMedicationFields } from "./diary-medication-fields";
import { mealOccasion, medicationForMeal, medicationPresetLabel, medicationPresets, presetForOccasion } from "@/lib/diary-medication";
import { AddActionMenu } from "./task-add-menu";
import { DiaryNumberScale } from "./diary-number-scale";
import { isDiaryTime, partnerOf, type Entry, type Person } from "@/lib/diary-model";
import { berlinNow, diaryLabels, stringList, symptoms, type DiaryRecipe, type Snapshot } from "@/lib/diary-display";
import { bristolLabels } from "@/lib/diary-bristol";
import { matchingMealFavorite, mealFavorites, mealTemplate, type MealFavorite } from "@/lib/diary-meal-favorites";
import { isHeadacheDetails, isHeadacheTitle } from "@/lib/diary-symptom-details";
import { activityPresets, isActivityKind, validActivityDetails } from "@/lib/diary-activity";
import { diaryEntryHasFutureDate, futureDiaryDateMessage, isFutureDiaryDate } from "@/lib/diary-date";
import { DiaryActivityFields } from "./diary-activity-fields";
import { SyncConflictReview } from "./sync-conflict-review";

type Props = {initial:Entry; state:Snapshot; recipes:DiaryRecipe[]; onClose:()=>void;
  onSave:(entries:Entry[], preparingDeviation?:boolean)=>Promise<void>;onDelete:(entry:Entry)=>Promise<void>;onEdit:(entry:Entry)=>void;onRecipe:(id:string)=>void;
  onSaveMealFavorites: (favorites: MealFavorite[]) => Promise<void>};
const strengthValues = Array.from({ length: 11 }, (_, i) => i);
const sleepHours = Array.from({ length: 12 }, (_, i) => i + 1);
const sleepQuality = ["Sehr schlecht", "Schlecht", "Mittel", "Gut", "Sehr gut"];
const intakeKey = (person: Person, id: string) => person + ":" + id;
const previewEntry = (entry: Entry) => ({ title: entry.title, at: entry.at, data: entry.data });

export function DiaryEditor({initial,state,recipes,onClose,onSave,onDelete,onEdit,onRecipe,onSaveMealFavorites}:Props) {
  const [entry,setEntry]=useState(initial);
  const [recipient, setRecipient] = useState<Person | "both">(initial.person);
  const [otherEntryId] = useState(() => crypto.randomUUID());
  const [savedBaseFor, setSavedBaseFor] = useState<Person | null>(null);
  const [intakes, setIntakes] = useState<string[]>([]);
  const [recording, setRecording] = useState(false);
  const [portionValid, setPortionValid] = useState(true);
  const mealOperation = useDiaryOperation();
  const form = useRef<HTMLFormElement>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [confirmDelete,setConfirmDelete]=useState(false);
  const [confirmedDuplicate, setConfirmedDuplicate] = useState("");
  const today = berlinNow().slice(0, 10);
  const future = diaryEntryHasFutureDate(entry, today);
  const futureStart = isFutureDiaryDate(entry.at, today);
  const locked = busy || mealOperation.busy || recording || !portionValid || future;
  useEffect(() => {
    if (savedBaseFor) form.current?.scrollTo({ top: 0 });
  }, [savedBaseFor]);
  const d=entry.data;
  const readOnly=initial.revision>0 && initial.person!==state.person && state.entries.find(row=>row.id===initial.id)?.editable!==true;
  const savedEntry = entry.revision > 0 ? state.entries.find(row => row.id === entry.id && row.person === entry.person) : undefined;
  const outdated = savedEntry && savedEntry.revision !== entry.revision ? savedEntry : undefined;
  const missing = entry.revision > 0 && !savedEntry;
  const profile=state.entries.find(e=>e.kind==="profile" && e.person===state.person);
  const favorites = mealFavorites(profile);
  const favorite = entry.kind === "meal" ? matchingMealFavorite(favorites, entry) : undefined;
  const presets = { [state.person]: medicationPresets(profile?.data.medicationPresets),
    [state.partner]: state.canWritePartnerMedications ? state.partnerMedicationPresets ?? [] : [] };
  const canChoosePeople = entry.kind === "meal" ? (!initial.revision || initial.person === state.person) && !initial.pairedMeal && !savedBaseFor && !outdated
    : initial.revision === 0 && (entry.kind === "medication" || entry.kind === "symptom");
  const canWritePartner = entry.kind === "meal" ? state.canWritePartnerMeals : entry.kind === "medication" ? state.canWritePartnerMedications : state.canWritePartnerSymptoms;
  const sharingEntry = canChoosePeople && recipient === "both";
  const sharingMeal = entry.kind === "meal" && sharingEntry;
  const primaryPerson = canChoosePeople && recipient !== "both" ? recipient : entry.person;
  const occasion = mealOccasion(entry.at);
  const recipients = sharingEntry ? [entry.person, partnerOf(entry.person)] : [primaryPerson];
  const mealPresets = (person: Person) => occasion ? presets[person].filter(preset => presetForOccasion(preset, occasion)) : [];
  const intakeRecorded = (person: Person, id: string) => state.entries.some(item => item.kind === "medication" &&
    item.person === person && item.at.slice(0, 10) === entry.at.slice(0, 10) && mealOccasion(item.at) === occasion && item.data.presetId === id);
  const text=(key:string)=>d[key]==null?"":String(d[key]);
  const patch=(part:Partial<Entry>)=>setEntry(prev=>({...prev,...part}));
  const field=(key:string,value:unknown)=>setEntry(prev=>({...prev,data:{...prev.data,[key]:value}}));
  const openSymptom=entry.kind==="symptom" && state.entries.find(e=>e.kind==="symptom" && recipients.includes(e.person) && e.id!==entry.id && e.data.ongoing===true && e.title.trim().toLocaleLowerCase("de")===entry.title.trim().toLocaleLowerCase("de") && (d.ongoing===true || (entry.at>=e.at && !d.end)));
  function chooseRecipient(next: Person | "both") {
    setRecipient(next);
    if (next !== "both") setIntakes(selected => selected.filter(key => key.startsWith(next + ":")));
    if ((next === "both" ? entry.person : next) === primaryPerson) return;
    if (entry.kind === "medication" && d.presetId) {
      setEntry(current => ({ ...current, title: "", data: { note: current.data.note } }));
    }
    if (entry.kind === "symptom") {
      setEntry(current => ({ ...current, data: { ...current.data, mealId: undefined,
        headache: isHeadacheDetails(current.data.headache) ? { answers: current.data.headache.answers } : undefined } }));
    }
  }
  async function submit(deviationFor?: Person, acceptedRevision?: number) {
    if (locked || readOnly || missing || (outdated && acceptedRevision !== outdated.revision)) return;
    setError("");
    if (!isDiaryTime(entry.at)) { setError("Bitte Datum und Uhrzeit prüfen."); return; }
    if (["meal","medication","symptom"].includes(entry.kind) && !entry.title.trim()) {
      setError(entry.kind === "meal" ? "Bitte eine kurze Beschreibung eingeben." : "Bitte einen Namen angeben."); return;
    }
    if (entry.kind==="symptom" && (d.severity==null || (d.end && String(d.end)<entry.at))) {setError("Bitte Stärke und zeitliche Reihenfolge prüfen.");return;}
    if (entry.kind==="stress" && d.level==null) {setError("Bitte Anspannung auswählen.");return;}
    if (entry.kind==="stool" && d.bristol==null) {setError("Bitte den Bristol-Typ auswählen.");return;}
    if (entry.kind==="sleep" && d.hours==null && d.quality==null) {setError("Bitte Schlafdauer oder Schlafqualität angeben.");return;}
    if (isActivityKind(entry.kind) && !entry.title.trim()) { setError("Bitte gib die Art an."); return; }

    const clean = { ...entry, revision: acceptedRevision ?? entry.revision, person: primaryPerson, title: entry.title.trim() || diaryLabels[entry.kind], data: { ...d } };
    if (isActivityKind(clean.kind)) {
      if (typeof clean.data.improvedSymptom === "string") clean.data.improvedSymptom = clean.data.improvedSymptom.trim() || undefined;
      if (!validActivityDetails(clean.kind, clean.data)) { setError("Bitte Dauer und Angaben zur Aktivität prüfen."); return; }
    }
    if (entry.kind === "symptom" && !isHeadacheTitle(clean.title)) delete clean.data.headache;
    if (recipients.includes(state.partner) && !canWritePartner) {
      setError("Zum Eintragen für " + state.partner + " ist die entsprechende Tagebuchfreigabe nötig.");
      return;
    }
    const groupId = String(d.groupId || entry.id);
    const mealFor = (person: Person): Entry => person === entry.person
      ? { ...clean, data: { ...d, groupId } }
      : { ...clean, id: otherEntryId, person, revision: 0, data: { ...d, groupId, note: undefined } };
    const baseFor = deviationFor ? partnerOf(deviationFor) : undefined;
    const rows = baseFor ? [mealFor(baseFor)] : sharingMeal ? recipients.map(mealFor) : [clean];
    if (sharingEntry && !sharingMeal) {
      const otherData: Entry["data"] = { ...clean.data, note: undefined };
      if (entry.kind === "medication") {
        delete otherData.presetId;
        if (clean.data.presetId) delete otherData.reason;
      } else {
        delete otherData.mealId;
        if (isHeadacheDetails(otherData.headache)) otherData.headache = { answers: otherData.headache.answers };
      }
      rows.push({ ...clean, id: otherEntryId, person: partnerOf(primaryPerson), data: otherData });
    }
    if (rows.some(row => row.kind === "meal" && row.person === state.partner && !state.canWritePartnerMedications &&
      intakes.some(key => key.startsWith(row.person + ":")))) {
      setError("Die ausgewählten Einnahmen für " + state.partner + " können wegen der geänderten Freigabe nicht gespeichert werden.");
      return;
    }
    const titleKey = (title: string) => title.trim().toLocaleLowerCase("de");
    const duplicates = rows.filter(row => row.kind === "meal" && !row.revision && state.entries.some(e => e.id !== row.id && e.kind === "meal" &&
      e.person === row.person && e.at === row.at && titleKey(e.title) === titleKey(row.title)));
    if (duplicates.length) {
      const signature = JSON.stringify(duplicates.map(row => [row.id, row.person, row.at, titleKey(row.title)]));
      if (confirmedDuplicate !== signature) {
        setConfirmedDuplicate(signature);
        setError("Für " + duplicates.map(row => row.person).join(" und ") + " ist zu dieser Zeit bereits eine gleichnamige Mahlzeit erfasst. Zum separaten Speichern erneut bestätigen.");
        return;
      }
    }

    setBusy(true);
    try {
      const selectedIntakes = rows.flatMap(row => row.kind === "meal" && (!row.revision || sharingMeal || savedBaseFor)
        ? mealPresets(row.person).filter(preset => intakes.includes(intakeKey(row.person, preset.id)) && !intakeRecorded(row.person, preset.id))
          .map(preset => medicationForMeal(row, preset)) : []);
      await onSave([...rows, ...selectedIntakes], Boolean(deviationFor));
      if (!deviationFor || !baseFor) {
        onClose();
        return;
      }
      setSavedBaseFor(baseFor);
      setRecipient(deviationFor);
      setIntakes(selected => selected.filter(key => !key.startsWith(baseFor + ":")));
      setConfirmedDuplicate("");
      setEntry(mealFor(deviationFor));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Speichern fehlgeschlagen. Die Eingaben sind noch hier.");
    } finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try {await onDelete(initial);onClose();} catch(e) {setError(e instanceof Error?e.message:"Löschen fehlgeschlagen.");} finally {setBusy(false);}
  }
  async function changeFavorites(next: MealFavorite[]) {
    if (locked || readOnly) return;
    setBusy(true);
    setError("");
    try { await onSaveMealFavorites(next); }
    catch (error) { setError(error instanceof Error ? error.message : "Favoriten konnten nicht gespeichert werden."); }
    finally { setBusy(false); }
  }
  return <Sheet open onOpenChange={open=>{if(!open && !busy)onClose();}}>
    <SheetContent side="right" showCloseButton={false} className="editor-sheet diary-sheet">
      <SheetHeader className="editor-sheet-header"><button className="editor-back" type="button" disabled={busy} onClick={onClose}><ArrowLeft/>Tagebuch</button>
        <SheetTitle>{savedBaseFor ? "Abweichungen für " + entry.person : diaryLabels[entry.kind] + " " + (readOnly ? "ansehen" : initial.revision ? "bearbeiten" : "erfassen")}</SheetTitle>
        <SheetDescription aria-live="polite">{savedBaseFor ? "Mahlzeit für " + savedBaseFor + " gespeichert." : (sharingEntry ? "Beide" : primaryPerson) + " · " + entry.at.slice(0,10).split("-").reverse().join(".")}</SheetDescription>
      </SheetHeader>
      <form ref={form} className="diary-form editor-sheet-scroll" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <fieldset disabled={busy||readOnly}>
          {canChoosePeople && <div role="group" aria-label="Eintragen für">
            <label>Eintragen für</label>
            <div className="diary-chips">
              <button type="button" aria-pressed={recipient === state.person} onClick={() => chooseRecipient(state.person)}>Mich</button>
              {!initial.revision && <button type="button" disabled={!canWritePartner} aria-pressed={recipient === state.partner}
                onClick={() => chooseRecipient(state.partner)}>{state.partner}</button>}
              <button type="button" disabled={!canWritePartner} aria-pressed={sharingEntry} onClick={() => chooseRecipient("both")}><UsersRound />Beide</button>
            </div>
            {!canWritePartner && <small>{state.partner} kann das Eintragen in den Tagebuch-Einstellungen freigeben.</small>}
          </div>}
          {initial.pairedMeal && !savedBaseFor && <small>Bereits für beide Personen erfasst</small>}
          {entry.kind === "symptom" ? <div className="diary-pair">
            <label>Datum<input required type="date" value={entry.at.slice(0, 10)} aria-invalid={futureStart}
              aria-describedby={futureStart ? "diary-date-error" : undefined}
              onChange={event => patch({ at: event.target.value && event.target.value + "T" + (d.dateOnly ? "00:00" : entry.at.slice(11) || berlinNow().slice(11)) })} /></label>
            <label>Beginn (optional)<input type="time" value={d.dateOnly === true ? "" : entry.at.slice(11)}
              onChange={event => {
                const time = event.target.value;
                setEntry(current => ({ ...current, at: current.at.slice(0, 10) + "T" + (time || "00:00"),
                  data: { ...current.data, dateOnly: time ? undefined : true } }));
              }} /></label>
          </div>
            : <label>Datum und Uhrzeit<input required type="datetime-local" value={entry.at} aria-invalid={futureStart}
              aria-describedby={futureStart ? "diary-date-error" : undefined} onChange={event => {
              const at = event.target.value;
              if (entry.at.slice(0, 10) !== at.slice(0, 10) || occasion !== mealOccasion(at)) setIntakes([]);
              patch({ at });
            }} /></label>}
          {future && <p className="diary-field-error" id="diary-date-error" role="alert">{futureDiaryDateMessage}</p>}
          {entry.kind === "meal" && <DiaryMealFields key={entry.id} entry={entry} recipes={recipes} readOnly={readOnly} isDeviation={Boolean(savedBaseFor)}
            favorites={favorites} onRemoveFavorite={id => void changeFavorites(favorites.filter(item => item.id !== id))}
            operation={mealOperation} onRecordingChange={setRecording} onPortionValidityChange={setPortionValid} onChange={setEntry} />}
          {entry.kind === "meal" && (!entry.revision || sharingMeal || savedBaseFor) &&
            (sharingMeal || mealPresets(primaryPerson).length > 0) && <section className="diary-meal-intakes" aria-label="Medikamente zur Mahlzeit">
            <h2>Medikamente zur Mahlzeit</h2>
            {recipients.map(person => <div className="diary-intake-person" role="group" aria-label={"Medikamente für " + person} key={person}>
              <strong>{person}</strong>
              {mealPresets(person).length ? mealPresets(person).map(preset => {
                const recorded = intakeRecorded(person, preset.id);
                const key = intakeKey(person, preset.id);
                return <label className="diary-check" key={key}><input type="checkbox" disabled={recorded}
                  checked={recorded || intakes.includes(key)}
                  onChange={event => setIntakes(selected => event.target.checked ? [...selected, key] : selected.filter(id => id !== key))} />
                  <span>{medicationPresetLabel(preset)}{recorded && <small> · Bereits eingetragen</small>}</span>
                </label>;
              }) : <small>{person === state.partner && !state.canWritePartnerMedications ? "Eingabe nicht freigegeben" : "Keine passende Vorlage"}</small>}
            </div>)}
          </section>}
          {entry.kind === "symptom" && <DiarySymptomFields entry={{ ...entry, person: primaryPerson }}
            profile={primaryPerson === state.person ? profile : undefined} entries={state.entries}
            presets={readOnly ? [] : presets[primaryPerson]} onChange={setEntry} />}
          {entry.kind === "symptom" && sharingEntry && <small>Akutmedikation und verknüpfte Mahlzeit gelten für {primaryPerson}.</small>}
          {entry.kind==="stress" && <div><DiaryNumberScale label="Anspannung" values={strengthValues} value={d.level} onSelect={value => field("level",value)} />
            <small>0 = entspannt · 10 = sehr angespannt</small></div>}
          {entry.kind === "stool" && <div role="group" aria-label="Bristol-Typ" className="diary-bristol">
            <strong>Bristol-Typ</strong>
            {bristolLabels.map((label, index) => <button key={label} type="button" aria-pressed={d.bristol === index + 1}
              onClick={() => field("bristol", index + 1)}><b>Typ {index + 1}</b><span>{label}</span></button>)}
          </div>}
          {entry.kind==="sleep" && <>
            <DiaryNumberScale label="Schlafdauer in Stunden" values={sleepHours} value={d.hours} onSelect={value => field("hours",value)} />
            <label>Eigene Dauer<input type="number" step="0.1" min="0" max="24" value={text("hours")} onChange={e=>field("hours",e.target.value?Number(e.target.value):undefined)}/></label>
            <DiaryNumberScale label="Schlafqualität" values={[1,2,3,4,5]} value={d.quality}
              describe={value => value + " · " + sleepQuality[value - 1]} onSelect={value => field("quality",d.quality === value ? undefined : value)} />
            <small>1 = sehr schlecht · 5 = sehr gut</small>
          </>}
          {entry.kind === "medication" && <DiaryMedicationFields key={primaryPerson} entry={{ ...entry, person: primaryPerson }}
            profile={primaryPerson === state.person ? profile : undefined} presets={readOnly ? [] : presets[primaryPerson]} onChange={setEntry} />}
          {isActivityKind(entry.kind) && <DiaryActivityFields entry={entry} kind={entry.kind} onChange={setEntry}
            presets={entry.person === state.person ? activityPresets(profile?.data.activityPresets) : []}
            symptomNames={[...new Set(["Kopfschmerz", ...symptoms.Magen, ...symptoms.Darm, ...stringList(profile?.data.favorites),
              ...state.entries.filter(row => row.kind === "symptom" && row.person === entry.person).map(row => row.title)])]} />}
          {entry.kind==="checkin" && <label>Tagesabschluss<select required value={text("status")} onChange={e=>field("status",e.target.value)}><option value="">Bitte wählen</option><option value="free">Beschwerdefrei</option><option value="symptoms">Beschwerden erfasst</option><option value="incomplete">Nicht vollständig erfasst</option></select></label>}
          <label>{entry.kind === "meal" ? "Notizen" : "Notiz"} für {primaryPerson} (optional)<textarea rows={2} maxLength={16000} value={text("note")} onChange={e=>field("note",e.target.value)}/></label>
        </fieldset>
        {entry.kind==="meal" && initial.revision > 0 && recipes.some(v=>v.id===d.recipeId) && <Button type="button" variant="outline" onClick={()=>onRecipe(String(d.recipeId))}>Ursprungsrezept öffnen</Button>}
        {readOnly && <p>Für dich zum Lesen freigegeben.</p>}
        {openSymptom && <p>Dieses Symptom dauert bereits an. <button type="button" onClick={()=>onEdit(openSymptom)}>Bestehendes Ereignis aktualisieren</button></p>}
        {error && <p role="alert">{error}</p>}
        {!readOnly && missing && <p role="status">Dieser Eintrag ist im gespeicherten Stand nicht mehr verfügbar. Deine Eingaben bleiben hier sichtbar.</p>}
        {!readOnly && outdated && <SyncConflictReview key={outdated.revision} busy={busy} canKeepLocal={!locked && !openSymptom}
          cloudLabel="Gespeicherter Stand" submitLabel="Auswahl übernehmen"
          description="Dieser Eintrag wurde inzwischen geändert. Vergleiche die Stände und wähle, welche Fassung du behalten möchtest."
          conflicts={[{ key: entry.id, label: diaryLabels[entry.kind], local: previewEntry(entry), cloud: previewEntry(outdated) }]}
          onResolve={(choices) => { if (choices.get(entry.id) === "cloud") onClose(); else void submit(undefined, outdated.revision); }} />}
        {!readOnly && <div className={entry.kind === "meal" ? "diary-meal-actions" : "diary-save-action"}>
          <Button type="submit" disabled={locked || missing || Boolean(outdated || openSymptom)}>{busy ? "Wird gespeichert …" : "Speichern"}</Button>
          {entry.kind === "meal" && <Button type="button" variant="outline" aria-pressed={!!favorite} disabled={locked || !entry.title.trim()}
            aria-label={favorite ? "Mahlzeitenfavorit entfernen" : "Mahlzeit als Favorit speichern"}
            onClick={() => void changeFavorites(favorite ? favorites.filter(item => item.id !== favorite.id)
              : [{ id: crypto.randomUUID(), ...mealTemplate(entry) }, ...favorites])}>
            <Star fill={favorite ? "currentColor" : "none"} />{favorite ? "Favorit" : "Als Favorit"}
          </Button>}
          {sharingMeal && <AddActionMenu label="Abweichungen" icon={<GitBranch />} disabled={locked || missing || Boolean(outdated) || !state.canWritePartnerMeals}
            options={([state.person, state.partner]).map(person => ({
              label: "für " + person, icon: <UserRound />, onSelect: () => { void submit(person); },
            }))} />}
        </div>}
        {!readOnly && initial.revision>0 && !savedBaseFor && <Button type="button" variant="outline" disabled={busy || missing || Boolean(outdated)} onClick={()=>confirmDelete?void remove():setConfirmDelete(true)}><Trash2/>{confirmDelete?"Für "+initial.person+" endgültig bestätigen":"Eintrag für "+initial.person+" löschen"}</Button>}
      </form>
    </SheetContent>
  </Sheet>;
}

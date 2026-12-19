"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowLeft, CalendarDays, ChartNoAxesColumn, ChevronRight, ClipboardList, Droplet, Dumbbell, List, Moon, Plus, Settings2, Stethoscope, Utensils, Waves } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Entry, Kind, Person } from "@/lib/diary-model";
import { berlinNow, diaryEntryTime, diaryLabels, entryText, formatDay, fromRecipe, newEntry, sharingLabels, type DiaryRecipe } from "@/lib/diary-display";
import { lastSymptomDay } from "@/lib/diary-stats";
import { symptomTint } from "@/lib/diary-symptom-colors";
import { cycleCalendar, type CycleEntry } from "@/lib/diary-cycle";
import { useDiaryCycle } from "@/lib/use-diary-cycle";
import { requestDiary, useDiaryData } from "@/lib/use-diary-data";
import { hiddenDiaryKinds, optionalDiaryKinds } from "@/lib/diary-tracking";
import { AddActionMenu } from "./task-add-menu";
import { DiaryEditor } from "./diary-editor";
import { DiaryUndo } from "./diary-undo";
import { DiaryCalendar, DiaryHistory, type DiaryReport } from "./diary-history";
import { DiaryAnalysis } from "./diary-assist";
import { DiaryCycleEditor } from "./diary-cycle-editor";
import { DiaryCycleDay, DiaryCycleOverview } from "./diary-cycle-overview";
import { DiaryMealCopyButton } from "./diary-meal-copy-button";
import { applyMealTemplate, type MealFavorite } from "@/lib/diary-meal-favorites";
import { medicationIconAsset } from "@/lib/product-icon";
import "@/app/diary.css";

type Panel = DiaryReport | "Zyklus";
type CycleDraft = { entry: CycleEntry; person: Person; settingsRevision: number };
type Props={recipes:DiaryRecipe[]; initialMeal:DiaryRecipe|"new-meal"|null; onInitialMealUsed:()=>void; onRecipe:(id:string)=>void;
  editorOpen:boolean; setEditorOpen:(open:boolean)=>void; symptomNotice:string|null; setSymptomNotice:(id:null)=>void; onSettings:()=>void};
const optionalDiaryIcons = { stress: Waves, sleep: Moon, stool: ClipboardList, sport: Dumbbell, treatment: Stethoscope };

export function DiaryArea({recipes,initialMeal,onInitialMealUsed,onRecipe,editorOpen,setEditorOpen,symptomNotice,setSymptomNotice,onSettings}:Props) {
  const [panel,setPanel]=useState<Panel|null>(null);
  const [day,setDay]=useState(()=>berlinNow().slice(0,10));
  const [filter,setFilter]=useState<Person|"Beide"|null>(null);
  const [editor,setEditor]=useState<Entry|null>(null);
  const [cycleEditor, setCycleEditor] = useState<CycleDraft | null>(null);
  const [symptomStatus, setSymptomStatus] = useState("");
  const reset = useCallback(() => {
    setEditor(null); setCycleEditor(null); setPanel(null); setFilter(null); setSymptomStatus(""); setEditorOpen(false);
  }, [setEditorOpen]);
  const { state, setState, loadError, refresh, save, remove, undo, restore, working } = useDiaryData(reset);
  const cycle = useDiaryCycle(state?.person);
  useEffect(()=>{
    if(!state||!initialMeal)return;
    const frame=requestAnimationFrame(()=>{
      const draft=newEntry("meal",state.person);
      setCycleEditor(null);setPanel(null);setEditor(initialMeal === "new-meal" ? draft : {...draft,...fromRecipe(initialMeal)});setEditorOpen(true);onInitialMealUsed();
    });
    return ()=>cancelAnimationFrame(frame);
  },[state,initialMeal,setEditorOpen,onInitialMealUsed]);
  const person = state?.person;
  useEffect(() => {
    if (!symptomNotice || !person || editorOpen || initialMeal) return;
    let active = true;
    void requestDiary().then(latest => {
      if (!active) return;
      const entry = latest.person === person && latest.entries.find(row =>
        row.id === symptomNotice && row.person === person && row.kind === "symptom" && row.data.ongoing === true);
      setSymptomNotice(null);
      if (!entry) {
        setSymptomStatus("Dieses Symptom ist nicht mehr als andauernd eingetragen.");
        return;
      }
      setSymptomStatus("");
      setState(latest);
      setFilter(person);
      setPanel(null);
      setCycleEditor(null);
      setEditor(entry);
      setEditorOpen(true);
    }).catch(() => {
      if (!active) return;
      setSymptomNotice(null);
      setSymptomStatus("Die Symptomerinnerung konnte gerade nicht geöffnet werden.");
    });
    return () => { active = false; };
  }, [symptomNotice, person, editorOpen, initialMeal, setSymptomNotice, setEditorOpen, setState]);
  const profile = state?.entries.find(entry => entry.kind === "profile" && entry.person === state.person);
  const hidden = new Set<Kind>(hiddenDiaryKinds(profile?.data.hiddenDiaryKinds));
  const tracked = (kind: Kind) => !hidden.has(kind);
  const visibleEntries = state?.entries.filter(entry => tracked(entry.kind)) ?? [];
  const saveMealFavorites = (favorites: MealFavorite[]) => {
    if (!state) return Promise.reject(new Error("Das Tagebuch ist momentan nicht erreichbar."));
    return save([{ ...(profile ?? newEntry("profile", state.person)), title: "Persönliche Auswahl",
      data: { ...profile?.data, mealFavorites: favorites } }]);
  };
  const active=filter??state?.person;
  const people:Person[]=!state?[]:active==="Beide"?[state.person,state.partner]:[active as Person];
  const open=(entry:Entry)=>{setCycleEditor(null);setPanel(null);setEditor(entry);setEditorOpen(true);};
  const openPanel=(next:Panel)=>{setEditor(null);setCycleEditor(null);setPanel(next);setEditorOpen(true);};
  const close=()=>{setEditorOpen(false);setEditor(null);setCycleEditor(null);setPanel(null);};
  const today = berlinNow().slice(0,10);
  const daily=visibleEntries.filter(e=>people.includes(e.person) && !["profile","reminder","analysis"].includes(e.kind) && (e.at.startsWith(day)||(e.kind==="symptom" && e.at<day && lastSymptomDay(e,today)>=day))).sort((a,b)=>a.at.localeCompare(b.at));
  const privateCycle = cycle.snapshot?.enabled && active !== state?.partner ? cycle.snapshot : null;
  const calendarCycle = privateCycle ? cycleCalendar(privateCycle.entries, today) : null;
  const dailyCycle = calendarCycle?.days.get(day);
  const shownPanel = editorOpen && (panel !== "Zyklus" || privateCycle) ? panel : null;
  const editingCycle = !!cycleEditor && cycle.snapshot?.enabled && cycle.snapshot.person === cycleEditor.person &&
    cycle.snapshot.revision === cycleEditor.settingsRevision;
  useEffect(() => {
    if (!cycleEditor || editorOpen && editingCycle) return;
    const frame = requestAnimationFrame(() => { setCycleEditor(null); if (editorOpen) setEditorOpen(false); });
    return () => cancelAnimationFrame(frame);
  }, [cycleEditor, editorOpen, editingCycle, setEditorOpen]);

  function openCycle(entry?: CycleEntry, date = berlinNow().slice(0, 10)) {
    const snapshot = cycle.snapshot;
    if (!snapshot?.enabled) return;
    setEditor(null);
    setPanel(null);
    setCycleEditor({
      person: snapshot.person, settingsRevision: snapshot.revision,
      entry: entry ?? { id: crypto.randomUUID(), revision: 0, kind: "period", start: date,
        flow: null, symptoms: [], note: "" },
    });
    setEditorOpen(true);
  }
  const editorAllowed=editor&&state&&(editor.person===state.person || !editor.revision&&["meal","medication","symptom"].includes(editor.kind) || state.entries.some(e=>e.id===editor.id));
  const start=(kind:Kind)=>{
    if (state) open(newEntry(kind, state.person));
  };
  function copyMeal(entry: Entry) {
    if (!state || entry.kind !== "meal") return;
    open(applyMealTemplate(newEntry("meal", state.person), entry));
  }
  const visiblePartnerKinds = state?.partnerShared.filter(tracked) ?? [];
  const coverage = state && { [state.person]: ([...Object.keys(sharingLabels), "analysis"] as Kind[]).filter(tracked),
    [state.partner]: visiblePartnerKinds };
  return <section className="diary-area" aria-label="Ernährungstagebuch"><header className="diary-heading"><h1>Tagebuch</h1>
    <Button variant="outline" onClick={onSettings}><Settings2/>Einstellungen</Button></header>
    {symptomStatus && <p className="diary-notice" role="status">{symptomStatus}</p>}
    {!state ? <div className="diary-card" role="status"><p>{loadError||"Persönliches Tagebuch wird geladen …"}</p>{loadError && <Button onClick={()=>void refresh()}>Erneut versuchen</Button>}</div> : <>
    <div className="diary-person" role="group" aria-label="Personenfilter">
      {([state.person,state.partner,"Beide"] as const).map(person=><button type="button" key={person}
        aria-pressed={active===person} onClick={()=>setFilter(person)}>{person}</button>)}
    </div>
    {loadError && <p className="diary-notice" role="status">Der Tagebuchstand konnte nicht aktualisiert werden. <button onClick={()=>void refresh()}>Erneut versuchen</button></p>}
    {active!==state.person && <p className="diary-caption">{state.partner} · {visiblePartnerKinds.length
      ? "Freigegeben: " + visiblePartnerKinds.map(kind => sharingLabels[kind as keyof typeof sharingLabels]).filter(Boolean).join(", ")
      : "Keine freigegebenen Kategorien sichtbar."}</p>}
    <DiaryCalendar entries={visibleEntries} people={people} day={day} onDay={setDay}
      cycle={calendarCycle && privateCycle ? { person: privateCycle.person, ...calendarCycle } : null}
      onCycleDay={(date, entry) => openCycle(entry, date)}
      coverage={coverage ?? undefined}/>
    <section className="diary-card diary-day" aria-label="Tagesverlauf">
      <h2>Tagesverlauf</h2><p className="diary-date" aria-live="polite"><CalendarDays size={18}/>{formatDay(day)}</p>
      {dailyCycle && <DiaryCycleDay cycle={dailyCycle} onAdd={() => openCycle(undefined, day)} onEdit={openCycle} />}
      {!daily.length ? !dailyCycle && <p>{active===state.partner?"Keine freigegebenen Einträge für diesen Tag.":"Für diesen Tag ist noch nichts erfasst."}</p> :
        <ul className="diary-timeline">{daily.map(e=><li key={e.id} className={e.kind === "meal" ? "diary-record-with-action" : undefined}><button type="button" onClick={()=>open(e)}>
          <time dateTime={diaryEntryTime(e) ? e.at : e.at.slice(0,10)}>{e.at.startsWith(day)?diaryEntryTime(e)||"Ohne Uhrzeit":"Seit "+e.at.slice(5,10).split("-").reverse().join(".")}</time>
          <span><small>{diaryLabels[e.kind]} · {e.person}</small><strong>{e.kind === "symptom" && <i className="diary-symptom-dot" aria-hidden="true" style={{backgroundColor:symptomTint(e)}} />}{e.title}</strong><em>{entryText(e)}</em></span><ChevronRight size={18}/>
        </button>{e.kind === "meal" && <DiaryMealCopyButton title={e.title} onCopy={() => copyMeal(e)} />}</li>)}</ul>}
    </section>
    <div className="diary-reports">
      <Button variant="outline" aria-haspopup="dialog" onClick={()=>openPanel("Auswertung")}><ChartNoAxesColumn />Auswertung</Button>
      <Button variant="outline" aria-haspopup="dialog" onClick={()=>openPanel("Einträge")}><List />Einträge</Button>
      {privateCycle && <Button variant="outline" aria-haspopup="dialog" onClick={()=>openPanel("Zyklus")}><Droplet />Zyklusübersicht</Button>}
    </div>
    {shownPanel && <Sheet open onOpenChange={open=>{if(!open)close();}}>
      <SheetContent side="right" showCloseButton={false} className="editor-sheet diary-sheet">
        <SheetHeader className="editor-sheet-header">
          <button className="editor-back" type="button" onClick={close}><ArrowLeft />Tagebuch</button>
          <SheetTitle>{shownPanel === "Zyklus" ? "Zyklusübersicht" : shownPanel}</SheetTitle>
          <SheetDescription className="sr-only">{shownPanel === "Zyklus" ? "Persönlicher Zyklusverlauf" : "Tagebuch für " + people.join(" und ")}</SheetDescription>
        </SheetHeader>
        <div className="editor-sheet-scroll diary-report-scroll">
          {shownPanel === "Zyklus" ? privateCycle && <DiaryCycleOverview entries={privateCycle.entries}
            diary={visibleEntries.filter(entry => entry.person === state.person)} today={today} onAdd={() => openCycle()} onEdit={openCycle} />
            : <DiaryHistory view={shownPanel} entries={visibleEntries} people={people} day={day}
              onDay={date=>{setDay(date);close();}} onEdit={open} onCopyMeal={copyMeal} coverage={coverage ?? undefined}
              analysis={people.length===1 && people[0]===state.person?<DiaryAnalysis entries={visibleEntries.filter(e=>e.person===state.person)} person={state.person} day={day} onSave={e=>save([e])} onEvidence={open}/>:undefined}/>}
        </div>
      </SheetContent>
    </Sheet>}
    <AddActionMenu className="diary-add-menu" label="Element hinzufügen" icon={<Plus />} floating options={[
      { label: "Mahlzeit hinzufügen", icon: <Utensils />, priority: "primary", onSelect: () => start("meal") },
      { label: "Symptom erfassen", icon: <Activity />, priority: "secondary", onSelect: () => start("symptom") },
      { label: "Medikament erfassen", icon: <img src={medicationIconAsset} width={22} height={22} alt="" />,
        priority: "tertiary", onSelect: () => start("medication") },
      ...optionalDiaryKinds.filter(tracked).map(kind => {
        const Icon = optionalDiaryIcons[kind];
        return { label: diaryLabels[kind] + " erfassen", icon: <Icon />, priority: "standard" as const, onSelect: () => start(kind) };
      }),
      ...(cycle.snapshot?.enabled ? [{ label: "Blutung erfassen", icon: <Droplet />, priority: "standard" as const, onSelect: () => openCycle() }] : []),
    ]}/>
    <DiaryUndo undo={undo} restore={restore} working={working} />
    {editorOpen&&editorAllowed&&editor && <DiaryEditor key={editor.id} initial={editor} state={state} recipes={recipes} onEdit={open} onRecipe={onRecipe}
      onClose={close} onDelete={remove} onSaveMealFavorites={saveMealFavorites}
      onSave={async (rows,preparingDeviation)=>{
        await save(rows);
        if(preparingDeviation)return;
        const row = rows[0];
        setDay(row.at.slice(0,10));
        if (rows.some(entry => entry.kind === row.kind && entry.person !== row.person) && state.partnerShared.includes(row.kind)) setFilter("Beide");
        else setFilter(row.person === state.person || state.partnerShared.includes(row.kind) ? row.person : state.person);
      }}/>}
    {editorOpen && editingCycle && cycleEditor && <DiaryCycleEditor key={cycleEditor.entry.id} initial={cycleEditor.entry} today={today}
      entries={cycle.snapshot?.entries ?? []} onEdit={openCycle} onClose={close}
      onSave={async entry => {
        await cycle.change({ action: "save", entry, settingsRevision: cycleEditor.settingsRevision });
        setDay(entry.start);
        if (active === state.partner) setFilter(state.person);
      }} onDelete={async () => {
        await cycle.change({ action: "delete", id: cycleEditor.entry.id, revision: cycleEditor.entry.revision, settingsRevision: cycleEditor.settingsRevision });
      }} />}
    </>}</section>;
}

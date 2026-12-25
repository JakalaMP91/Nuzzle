"use client";

import { useEffect, useRef, useState } from "react";
import { analysisCategories, berlinNow, daysBefore, selectionEntries, selectionVersion } from "@/lib/diary-assist";
import { aiModelLabels, aiModels } from "@/lib/ai-models";
import type { AnalysisCategory, Finding, Selection } from "@/lib/diary-assist";
import type { Entry, Person } from "@/lib/diary-model";
import { diaryEntryTime } from "@/lib/diary-display";
import "../app/diary-assist.css";

type SavedAnalysis = {selection:Selection;versions:(string|number)[][];findings:Finding[]};
function readAnalysis(entry:Entry):SavedAnalysis|null {
  const {selection,versions,findings} = entry.data as Partial<SavedAnalysis>;
  if (!selection || typeof selection.from!=="string" || typeof selection.to!=="string" ||
    !Array.isArray(selection.categories) || !Array.isArray(versions) || !Array.isArray(findings)) return null;
  if (!findings.every(f=>f && [f.observation,f.interval,f.uncertainty,f.alternatives].every(v=>typeof v==="string") &&
    Array.isArray(f.evidence) && f.evidence.every(id=>typeof id==="string"))) return null;
  return {selection,versions,findings};
}

function AnalysisResult({entry,entries,onEvidence}:{entry:Entry;entries:Entry[];onEvidence:(entry:Entry)=>void}) {
  const data = readAnalysis(entry);
  if (!data) return <p>Dieses Ergebnis kann nicht dargestellt werden.</p>;
  const {selection,findings,versions} = data;
  const current = selectionEntries(entries,entry.person,selection,berlinNow().slice(0,10));
  const changed = JSON.stringify(selectionVersion(current)) !== JSON.stringify(versions);
  const lookup = new Map(current.map(item=>[item.id,item]));
  return <div className="assist-result">
    <p>{entry.person} · {selection.from} bis {selection.to} · erstellt am {entry.at.replace("T"," um ")}</p>
    {changed && <p role="status"><strong>Einträge wurden seit der Analyse geändert.</strong></p>}
    {!findings.length && <p>Noch keine belastbaren Muster erkennbar.</p>}
    {findings.map((finding,i)=><article key={i}><h4>{finding.observation}</h4>
      <p><strong>Zeitlicher Abstand</strong> {finding.interval}</p><p><strong>Unsicherheit</strong> {finding.uncertainty}</p>
      <p><strong>Weitere Erklärungen</strong> {finding.alternatives}</p>
      <details><summary>Zugehörige Einträge ansehen ({finding.evidence.length})</summary>{finding.evidence.map(id=>{
        const item=lookup.get(id);
        return item?<button type="button" key={id} onClick={()=>onEvidence(item)}>{[item.at.slice(0,10),diaryEntryTime(item),item.title].filter(Boolean).join(" · ")}</button>:<p key={id}>Eintrag nicht mehr in der Auswahl.</p>;
      })}</details>
    </article>)}
    {Boolean(findings.length) && <small>Zeitliches Zusammentreffen allein belegt keine Ursache.</small>}
  </div>;
}

export function DiaryAnalysis({entries,person,day,onSave,onEvidence}:{entries:Entry[];person:Person;day:string;onSave:(entry:Entry)=>Promise<void>;onEvidence:(entry:Entry)=>void}) {
  const [preview,setPreview] = useState(false);
  const [selection,setSelection] = useState<Selection>(()=>({from:daysBefore(day,27),to:day,categories:["meal","symptom"],notes:false,symptom:""}));
  const [pending,setPending] = useState<Entry|null>(null);
  const [saveError,setSaveError] = useState("");
  const [saving,setSaving] = useState(false);
  const op = useDiaryOperation();
  const today = berlinNow().slice(0,10);
  const available = Boolean(selection.from && selection.to && selection.from<=selection.to && selection.to<=today);
  const selected = available ? selectionEntries(entries,person,selection,today) : [];
  const versions = selectionVersion(selected);
  const days = available ? Math.round((Date.parse(selection.to+"T12:00Z")-Date.parse(selection.from+"T12:00Z"))/86400000)+1 : 0;
  const documented = new Set(selected.map(entry => entry.at.slice(0, 10)).filter(date => date >= selection.from && date <= selection.to)).size;
  const selectableSymptoms = [...new Set(entries.filter(entry=>entry.person===person && entry.kind==="symptom").map(entry=>entry.title))].sort();
  const profile = entries.find(entry => entry.kind === "profile" && entry.person === person);
  const saved = entries.filter(entry=>entry.person===person && entry.kind==="analysis").sort((a,b)=>b.at.localeCompare(a.at));
  async function save(item:Entry) {
    setSaving(true);setSaveError("");
    try { await onSave(item); setPending(null); setPreview(false); }
    catch(e){setSaveError(e instanceof Error?e.message:"Das Ergebnis wurde noch nicht gespeichert.");}
    finally {setSaving(false);}
  }
  async function start() {
    await op.run(async signal=>{
      const {findings} = await askDiaryAssist<{findings:Finding[]}>({mode:"analysis",person,selection,versions},signal);
      if (signal.aborted) return;
      const item:Entry={id:crypto.randomUUID(),person,kind:"analysis",at:berlinNow(),title:"Musteranalyse",revision:0,data:{selection,versions,findings}};
      setPending(item); await save(item);
    });
  }
  return <section className="diary-assist" aria-label="Persönliche Musteranalyse">
    {!preview && <button type="button" onClick={()=>setPreview(true)}>Muster analysieren</button>}
    {preview && <><div className="assist-row"><h3>Musteranalyse für {person}</h3>
      {!saving && <button type="button" onClick={()=>{op.cancel();setPreview(false);}}>Schließen</button>}</div>
      <fieldset disabled={op.busy||saving}><legend>Auswahl für die KI</legend>
        <div className="assist-row"><label>Von<input type="date" value={selection.from} max={selection.to||today} onChange={e=>setSelection({...selection,from:e.target.value})}/></label>
        <label>Bis<input type="date" value={selection.to} min={selection.from} max={today} onChange={e=>setSelection({...selection,to:e.target.value})}/></label></div>
        {Object.entries(analysisCategories).map(([key,title])=><label key={key} className="assist-check"><input type="checkbox" checked={selection.categories.includes(key as AnalysisCategory)} onChange={e=>setSelection({...selection,categories:e.target.checked?[...selection.categories,key as AnalysisCategory]:selection.categories.filter(value=>value!==key)})}/>{title}</label>)}
        {selection.categories.includes("symptom") && <label>Symptom<select value={selection.symptom} onChange={e=>setSelection({...selection,symptom:e.target.value})}><option value="">Alle Symptome</option>{selectableSymptoms.map(s=><option key={s}>{s}</option>)}</select></label>}
        <label className="assist-check"><input type="checkbox" checked={selection.notes} onChange={e=>setSelection({...selection,notes:e.target.checked})}/>Persönliche Notizen, Anlass und Abweichungen mitsenden</label>
      </fieldset>
      <p>{selected.length} ausgewählte Einträge{days > 0 && ". " + documented + " von " + days + " Tagen mit Angaben in dieser Auswahl"}.</p>
      {documented<days && <p>Erfassungslücken begrenzen die Aussagekraft möglicher Muster.</p>}
      <p>Beim Start erhält {aiModelLabels[aiModels(profile?.data.aiModels).analysis]} Zeiten und Angaben der ausgewählten Kategorien. Namen der Konten, frühere Analysen und Fotos werden ausgelassen.</p>
      {selected.length>1200 && <p>Bitte für die Analyse einen kürzeren Zeitraum auswählen.</p>}
      <button type="button" disabled={!selected.length||selected.length>1200||op.busy||saving||Boolean(pending)} onClick={start}>Analyse starten</button>
      {op.busy && !saving && <div className="assist-row"><span role="status">Analyse läuft …</span><button type="button" onClick={op.cancel}>Abbrechen</button></div>}
      {op.error && <p role="alert">{op.error}</p>}
    </>}
    {pending && !saved.some(item=>item.id===pending.id) && <div><p role="status">{saving?"Ergebnis wird gespeichert …":"Ergebnis noch nicht gespeichert."}</p>
      {saveError && <p role="alert">{saveError}</p>}
      <AnalysisResult entry={pending} entries={entries} onEvidence={onEvidence}/>
      {!saving && <button type="button" onClick={()=>save(pending)}>Speichern erneut versuchen</button>}</div>}
    {saved.map(item=><details key={item.id}><summary>Musteranalyse vom {item.at.replace("T"," um ")}</summary><AnalysisResult entry={item} entries={entries} onEvidence={onEvidence}/></details>)}
  </section>;
}

export async function askDiaryAssist<T>(body: unknown, signal: AbortSignal): Promise<T> {
  const response = await fetch("/api/diary-assist", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body), signal, cache:"no-store"});
  const data:unknown = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== "object") {
    const message = data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error : "Die Verbindung ist unterbrochen. Bitte erneut versuchen.";
    throw new Error(message);
  }
  return data as T;
}

export function useDiaryOperation() {
  const controller = useRef<AbortController|null>(null);
  const [busy, setBusy] = useState(false);
  const [error,setError] = useState("");
  useEffect(() => () => controller.current?.abort(), []);
  async function run(work:(signal:AbortSignal)=>Promise<void>) {
    if (controller.current) return;
    const active = new AbortController();
    controller.current = active; setBusy(true); setError("");
    try { await work(active.signal); }
    catch(e) { if (!active.signal.aborted) setError(e instanceof Error ? e.message : "Vorgang fehlgeschlagen."); }
    finally { if (controller.current === active) { controller.current = null; setBusy(false); } }
  }
  function cancel() { controller.current?.abort(); controller.current = null; setBusy(false); }
  return {run, busy, error, setError, cancel};
}

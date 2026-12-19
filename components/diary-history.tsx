"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarClock, CircleDot, CircleHelp, Droplet, Sprout } from "lucide-react";
import type { Entry, Kind, Person } from "@/lib/diary-model";
import { cycleDayLabels, cycleDayNumber, type CycleDayState, type CycleEntry } from "@/lib/diary-cycle";
import { berlinToday, calendarPeriod, daysForPerson, germanDay, inPeriod, kindLabels, previousPeriod,
  recordKinds, shiftDay, symptomStats, type DiaryDay, type Period } from "@/lib/diary-stats";
import { diaryEntryTime } from "@/lib/diary-display";
import { symptomDayBackground, symptomTint } from "@/lib/diary-symptom-colors";
import { diaryCsv, exportableAnalysis, exportRecord, objectValue, selectedRecords } from "@/lib/diary-export";
import { DiaryMealCopyButton } from "./diary-meal-copy-button";
import "@/app/diary-history.css";

export type DiaryReport = "Auswertung" | "Einträge";
type Props = {
  view: DiaryReport; entries: Entry[]; people: Person[]; day: string;
  onDay: (day: string) => void; onEdit: (entry: Entry) => void; analysis?: ReactNode; coverage?: Partial<Record<Person, Kind[]>>;
  onCopyMeal: (entry: Entry) => void;
};
type Access = (person: Person, kind: Kind) => boolean;
const number = (value: number | null) => value === null ? "Keine Angabe" : value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const displayPeriod = (period: Period) => germanDay(period.start) + " bis " + germanDay(period.end);
const weekdays = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];


function Rows({ entries, onEdit, onCopyMeal }: { entries: Entry[]; onEdit: Props["onEdit"]; onCopyMeal?: Props["onCopyMeal"] }) {
  return entries.length ? <ul className="dh-rows">{entries.map(entry =>
    <li key={entry.person + entry.id} className={entry.kind === "meal" && onCopyMeal ? "diary-record-with-action" : undefined}><button type="button" onClick={() => onEdit(entry)}>
      <span>{[germanDay(entry.at.slice(0, 10)), diaryEntryTime(entry), entry.person].filter(Boolean).join(" · ")}</span>
      <strong>{entry.kind === "symptom" && <i className="diary-symptom-dot" aria-hidden="true" style={{ backgroundColor: symptomTint(entry) }} />}{entry.title}</strong><small>{kindLabels[entry.kind]}{entry.kind === "symptom" ? " · " + number(typeof entry.data.severity === "number" ? entry.data.severity : null) + "/10" : ""}</small>
    </button>{entry.kind === "meal" && onCopyMeal && <DiaryMealCopyButton title={entry.title} onCopy={() => onCopyMeal(entry)} />}</li>)}</ul> : <p>Für diese Auswahl sind keine Einträge sichtbar.</p>;
}

function CycleCalendarMark({ state, date, dayNumber, onOpen }: {
  state?: CycleDayState; date: string; dayNumber?: number; onOpen: () => void;
}) {
  const tone = state?.period ? "period" : state?.missing ? "missing" : state?.expected ? "expected"
    : state?.ovulation ? "ovulation" : state?.fertile ? "fertile" : state?.spotting ? "spotting" : "empty";
  const label = [state?.period || state?.spotting ? "Zykluseintrag bearbeiten" : "Blutung erfassen",
    germanDay(date), dayNumber !== undefined && "Zyklustag " + dayNumber, ...cycleDayLabels(state)].filter(Boolean).join(" · ");
  return <button type="button" className="dh-cycle-cell" data-cycle={tone} data-flow={state?.period?.flow ?? undefined}
    aria-label={label} title={label} onClick={onOpen}>
    {state?.begins && <Droplet size={12} aria-hidden="true" />}
    {state?.spotting && <span className="dh-cycle-spot" aria-hidden="true" />}
    {tone === "missing" && <CircleHelp size={12} aria-hidden="true" />}
    {tone === "expected" && <CalendarClock size={12} aria-hidden="true" />}
    {tone === "ovulation" && <CircleDot size={12} aria-hidden="true" />}
    {tone === "fertile" && <Sprout size={12} aria-hidden="true" />}
    {dayNumber !== undefined && <span aria-hidden="true">{dayNumber}</span>}
  </button>;
}

export function DiaryCalendar({ entries, people, day, onDay, coverage, cycle, onCycleDay }:
  Pick<Props, "entries" | "people" | "day" | "onDay" | "coverage"> & {
    cycle?: { person: Person; days: Map<string, CycleDayState>; startsNewestFirst: string[]; forecast: boolean } | null;
    onCycleDay: (date: string, entry?: CycleEntry) => void;
  }) {
  const [navigation, setNavigation] = useState({ day, anchor: day });
  const anchor = navigation.day === day ? navigation.anchor : day;
  const moveMonth = (step: number) => setNavigation(current => ({
    day, anchor: calendarPeriod(current.day === day ? current.anchor : day, "month", step).start,
  }));
  const swipe = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const chooseDay = (date: string) => { setNavigation({ day: date, anchor: date }); onDay(date); };
  const [symptom, setSymptom] = useState("");
  const period = calendarPeriod(anchor, "month");
  const today = berlinToday();
  const available: Access = (person, kind) => !coverage || !!coverage[person]?.includes(kind);
  const visible = entries.filter(entry => people.includes(entry.person) && available(entry.person, entry.kind));
  const names = [...new Set(visible.filter(e => e.kind === "symptom").map(e => e.title))].sort();
  const filteredSymptom = names.includes(symptom) ? symptom : "";
  const markers = (d: DiaryDay, person: Person) => {
    const text: string[] = [];
    if (available(person, "meal") && d.meals) text.push("M" + d.meals);
    if (available(person, "symptom") && d.symptoms.length) text.push("S" + d.symptoms.length);
    return text.join(" ") || (d.hasRecords ? "•" : "·");
  };
  return <div className="diary-history"><section className="dh-panel" aria-label="Monatskalender">
    <div className="dh-controls dh-calendar-controls">
      <label>Datum<input type="date" value={day} onChange={e => { if (e.target.value) chooseDay(e.target.value); }} /></label>
      <label>Symptom<select value={filteredSymptom} onChange={e => setSymptom(e.target.value)}><option value="">Alle Symptome</option>{names.map(n => <option key={n}>{n}</option>)}</select></label></div>
    <div className="dh-month-swipe"
      onPointerDown={event => {
        suppressClick.current = false;
        swipe.current = event.isPrimary && (event.pointerType === "touch" || event.pointerType === "pen")
          ? { pointerId: event.pointerId, x: event.clientX, y: event.clientY } : null;
      }}
      onPointerUp={event => {
        const start = swipe.current;
        if (!start || start.pointerId !== event.pointerId) return;
        swipe.current = null;
        const x = event.clientX - start.x;
        const y = event.clientY - start.y;
        if (Math.abs(x) < 48 || Math.abs(x) <= Math.abs(y) * 1.25) return;
        suppressClick.current = true;
        moveMonth(x < 0 ? 1 : -1);
      }}
      onPointerCancel={() => { swipe.current = null; }}
      onClickCapture={event => {
        // A completed swipe must not select a day or open its cycle editor.
        // A new pointer press resets this flag; keyboard clicks remain available.
        if (suppressClick.current && event.detail !== 0) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}>
      <div className="dh-nav"><button type="button" onClick={() => moveMonth(-1)} aria-label="Vorherigen Monat anzeigen">‹</button>
        <strong aria-live="polite">{new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(anchor + "T12:00Z"))}</strong>
        <button type="button" onClick={() => moveMonth(1)} aria-label="Nächsten Monat anzeigen">›</button></div>
      {people.map(person => {
        const days = daysForPerson(visible, person, period, today, filteredSymptom);
        const personCycle = cycle?.person === person ? cycle : null;
        function dayCell(d: DiaryDay, column?: number) {
          const cycleDay = personCycle?.days.get(d.date);
          const dateLabel = germanDay(d.date);
          const flags = [d.date === today && "dh-today", d.date === day && "dh-selected",
            d.symptoms.length > 0 && "dh-symptoms"].filter(Boolean).join(" ");
          const backgroundImage = symptomDayBackground(d.symptoms);
          const description = dateLabel + ", " + person + ", " +
            (available(person, "meal") ? d.meals + " Mahlzeiten, " : "") +
            (available(person, "symptom") ? d.symptoms.length + " sichtbare Symptomereignisse, " : "") +
            (d.hasRecords || cycleDay?.period || cycleDay?.spotting ? "mit Einträgen" : "keine sichtbaren Einträge");
          return <div key={d.date} className="dh-day" style={{ gridColumnStart: column }}>
            <button type="button" className={"dh-day-tile " + flags} style={{ backgroundImage }}
              aria-pressed={d.date === day} aria-current={d.date === today ? "date" : undefined}
              aria-label={description} onClick={() => chooseDay(d.date)}><b>{+d.date.slice(8)}</b><small>{markers(d, person)}</small></button>
            {personCycle && <CycleCalendarMark state={cycleDay} date={d.date}
              dayNumber={cycleDayNumber(d.date, today, personCycle.startsNewestFirst)}
              onOpen={() => onCycleDay(d.date, cycleDay?.period ?? cycleDay?.spotting)} />}
          </div>;
        }
        return <section key={person}><h3>{person}</h3>
          <div className="dh-calendar">
            {weekdays.map(name => <span className="dh-weekday" key={name}>{name}</span>)}
            {days.map((d, i) => dayCell(d, i ? undefined : (new Date(d.date + "T12:00Z").getUTCDay() + 6) % 7 + 1))}
          </div>
        </section>;
      })}
    </div>
    <small className="dh-legend">M Mahlzeiten · S Symptome · • Weitere Einträge</small>
    {cycle && <>
      <div className="dh-cycle-legend">
        <span>Zahlen im Balken zeigen den Zyklustag.</span>
        <span><Droplet size={13} aria-hidden="true" /> Menstruationsbeginn</span>
        <span><i className="dh-cycle-sample" aria-hidden="true" /> Erfasste Blutung</span>
        <span><i className="dh-cycle-spot" aria-hidden="true" /> Schmierblutung</span>
        <span><CircleHelp size={13} aria-hidden="true" /> Möglicher Blutungstag</span>
        {cycle.forecast && <>
          <span><CalendarClock size={13} aria-hidden="true" /> Erwartete Periode</span>
          <span><CircleDot size={13} aria-hidden="true" /> Geschätzter Eisprung</span>
          <span><Sprout size={13} aria-hidden="true" /> Geschätzte erhöhte Fruchtbarkeit</span>
        </>}
      </div>
      <p className="dh-help">{cycle.forecast
        ? "Die Prognosen sind Kalenderschätzungen zur Orientierung und zur Verhütung ungeeignet."
        : "Eine Prognose erscheint, sobald genügend vergleichbare Zyklen vorliegen."}</p>
    </>}
  </section></div>;
}

function Metrics({ days, access }: { days: DiaryDay[]; access: { records: boolean; symptom: boolean } }) {
  const s = symptomStats(days);
  const distribution = Array.from({ length: 11 }, (_, i) => [i, s.strengths.filter(n => n === i).length]).filter(([, n]) => n);
  return <dl className="dh-metrics">
    {access.symptom && <>
      <div><dt>Betroffene Tage</dt><dd>{s.affected}</dd></div><div><dt>Neu begonnene Ereignisse</dt><dd>{s.events}</dd></div>
      <div><dt>Stärke · Mittel / Maximum</dt><dd>{s.strengths.length ? number(s.mean) + " / " + s.max + " von 10" : "Keine Messwerte"}</dd></div>
      {distribution.length > 0 && <div><dt>Stärke · Anzahl je Wert</dt><dd>{distribution.map(([value,n]) => value + "/10 (" + n + "×)").join(", ")}</dd></div>}
      <div><dt>Mittlere Dauer beendeter Ereignisse</dt><dd>{s.timed ? number(s.duration) + " min (" + s.timed + " mit Dauer)" : "Keine Zeitangabe"}</dd><small>{s.running} laufend · {s.untimed} ohne Dauer</small></div>
    </>}
    {access.records && <>
      <div><dt>Tage mit sichtbaren Einträgen</dt><dd>{s.documented} von {days.length}</dd></div>
      <div><dt>Tage ohne sichtbare Einträge</dt><dd>{s.missing}</dd></div>
    </>}
  </dl>;
}

function buckets(days: DiaryDay[]) {
  const groups = new Map<string, DiaryDay[]>();
  const unit = days.length <= 31 ? "day" : days.length <= 150 ? "week" : "month";
  for (const day of days) {
    const key = unit === "day" ? day.date : calendarPeriod(day.date, unit).start;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(day);
  }
  return [...groups.values()].map(group => {
    const stats = symptomStats(group);
    return { start: group[0].date, end: group[group.length - 1].date, mean: stats.mean, events: stats.events, affected: stats.affected };
  });
}
function Trends({ days, onDay, onEdit }: { days: DiaryDay[]; onDay: Props["onDay"]; onEdit: Props["onEdit"] }) {
  const series = useMemo(() => buckets(days), [days]);
  const [selection, setSelection] = useState("");
  const selected = series.find(g => g.start === selection);
  const max = series.reduce((max,g) => Math.max(max, g.affected), 1);
  const width = Math.max(240, series.length * 22);
  const x = (i: number) => (i + 0.5) * width / series.length;
  const y = (n: number) => 56 - n * 4.8;
  const detail = selected ? [...new Set(days.filter(d => d.date >= selected.start && d.date <= selected.end).flatMap(d => d.symptoms))] : [];
  return <section><h4>Symptomverlauf</h4>
    <p className="dh-help">Linie und Punkte zeigen die mittlere Stärke bei Beginn (0 bis 10). Balken zeigen betroffene Tage. Tippe auf einen Zeitraum für die Einträge.</p>
    <div className="dh-scroll"><svg className="dh-chart" viewBox={"0 0 " + width + " 94"} style={{minWidth: width}} role="img" aria-label="Stärke und betroffene Tage, Werte in der Tabelle darunter">
      <line x1="0" x2={width} y1="58" y2="58" stroke="var(--border)" />
      {series.map((g,i) => <g key={g.start} onClick={() => setSelection(g.start)}>
        {g.mean !== null && i > 0 && series[i-1].mean !== null && <line x1={x(i-1)} x2={x(i)} y1={y(series[i-1].mean!)} y2={y(g.mean)} stroke="var(--primary)" strokeWidth="2" />}
        {g.mean !== null && <circle cx={x(i)} cy={y(g.mean)} r="3" fill="var(--primary)" />}
        {g.affected > 0 && <rect x={x(i)-5} width="10" y={92 - 29*g.affected/max} height={29*g.affected/max} fill="var(--secondary-foreground)" />}
        <rect x={i*width/series.length} y={0} width={width/series.length} height="94" fill="transparent"><title>{displayPeriod(g)} · {g.affected} betroffene Tage · Stärke {number(g.mean)}</title></rect>
      </g>)}</svg></div>
    <small>{days.length > 0 && displayPeriod({start:days[0].date,end:days[days.length-1].date})}</small>
    <details><summary>Werte als Tabelle</summary><div className="dh-scroll"><table><thead><tr><th>Zeitraum</th><th>Betroffene Tage</th><th>Ereignisse</th><th>Stärke Ø</th></tr></thead>
      <tbody>{series.map(g => <tr key={g.start}><td><button type="button" onClick={() => setSelection(g.start)}>{g.start === g.end ? germanDay(g.start) : displayPeriod(g)}</button></td><td>{g.affected}</td><td>{g.events}</td><td>{number(g.mean)}</td></tr>)}</tbody></table></div></details>
    {selected && <div><h4>{displayPeriod(selected)}</h4><p>{selected.affected} betroffene Tage · {selected.events} Ereignisse · Mittlere Stärke {number(selected.mean)}</p><Rows entries={detail} onEdit={onEdit} />{selected.start===selected.end && <button type="button" onClick={() => onDay(selected.start)}>Tagesansicht öffnen</button>}</div>}
  </section>;
}

function ExportPanel({ entries, people, period, coverage }: Pick<Props, "entries" | "people" | "coverage"> & { period: Period }) {
  const [kinds, setKinds] = useState<Kind[]>([...recordKinds]);
  const [excludedPeople, setExcludedPeople] = useState<Person[]>([]);
  const [notes, setNotes] = useState(false);
  const [nutrition, setNutrition] = useState(false);
  const [withDetails, setWithDetails] = useState(true);
  const [analysisIds,setAnalysisIds] = useState<string[]>([]);
  const [error,setError] = useState("");
  const selectedPeople = people.filter(p => !excludedPeople.includes(p));
  const today = berlinToday();
  const options = { people: selectedPeople, kinds, period, notes, nutrition, today, coverage, analysisIds };
  const analyses = entries.filter(e => exportableAnalysis(e,options));
  const selected = selectedRecords(entries, options);
  const records = selected.map(e => exportRecord(e, options));
  const toggleKind = (kind: Kind) => setKinds(kinds.includes(kind) ? kinds.filter(k => k !== kind) : [...kinds, kind]);
  function csv() {
    const url = URL.createObjectURL(new Blob([diaryCsv(records)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "Nuzzle-Tagebuch-" + period.start + "-" + period.end + ".csv"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function print() {
    const report = window.open("", "_blank");
    if (!report) { setError("Das Druckfenster konnte nicht geöffnet werden. Erlaube Pop-ups für Nuzzle und versuche es erneut."); return; }
    report.opener = null;
    const doc = report.document;
    doc.documentElement.lang = "de";
    doc.title = "Nuzzle · Ernährungstagebuch";
    const add = (tag: string, value: string, parent: HTMLElement = doc.body) => {
      const el = doc.createElement(tag); el.textContent = value; parent.appendChild(el); return el;
    };
    add("style", "@page{margin:18mm}body{font:11pt/1.45 system-ui,sans-serif;color:#18171a;max-width:180mm;margin:1em auto}h1{font-size:21pt}h2{border-bottom:1px solid #777}h3,h4{break-after:avoid}p{margin:.35em 0;overflow-wrap:anywhere}article{break-inside:avoid;border-top:1px solid #bbb;padding:.45em 0}section+section{break-before:page}button{padding:.75em}@media print{button{display:none}}", doc.head);
    add("h1", "Nuzzle · Ernährungstagebuch"); add("p", displayPeriod(period));
    add("p", "Auswahl · " + kinds.map(k => kindLabels[k]).join(", "));
    for (const person of selectedPeople) {
      const section = add("section",""); add("h2",person,section);
      const allowed = (kind: Kind) => kinds.includes(kind) && (!coverage || coverage[person]?.includes(kind));
      const days = daysForPerson(selected, person, period, today);
      if (recordKinds.some(allowed)) {
        const stats = symptomStats(days);
        add("p", stats.documented + " von " + days.length + " Tagen mit ausgewählten Einträgen.",section);
      }
      const symptoms = [...new Set(selected.filter(e => e.person === person && e.kind === "symptom").map(e => e.title))].sort();
      for (const name of symptoms) {
        const symptomDays = daysForPerson(selected, person, period, today, name);
        const s = symptomStats(symptomDays);
        add("h3",name,section);
        add("p",s.affected + " betroffene Tage · " + s.events + " neu begonnene Ereignisse · Mittlere Stärke " + number(s.mean) + " · Maximum " + number(s.max),section);
        add("p", "Dauer (Mittelwert) " + (s.duration === null ? "unbekannt" : number(s.duration) + " min") + " · " + s.running + " laufend · " + s.untimed + " ohne Dauer",section);
        add("p","Betroffene Tage · " + symptomDays.filter(d => d.symptoms.length).map(d => germanDay(d.date)).join(", "),section);
      }
      const personal = records.filter(r => r.person === person);
      add("p",personal.length + " ausgewählte Einträge",section);
      for (const record of personal.filter(r => withDetails || r.kind === "analysis")) {
        const article = add("article","",section);
        add("strong",record.fields.Datum + " · " + record.fields["Uhrzeit (Berlin)"] + " · " + record.fields.Kategorie + " · " + record.fields.Bezeichnung,article);
        for (const [key,value] of Object.entries(record.fields).slice(5)) add("p",key + " · " + value,article);
      }
    }
    const button = add("button","Drucken oder als PDF speichern");
    button.addEventListener("click", () => report.print());
    report.focus(); report.print(); setError("");
  }
  return <details className="dh-panel"><summary>Exportieren</summary><div className="dh-export">
    <fieldset><legend>Personen</legend>{people.map(p => <label key={p}><input type="checkbox" checked={selectedPeople.includes(p)} onChange={() =>
      setExcludedPeople(excludedPeople.includes(p) ? excludedPeople.filter(x => x !== p) : [...excludedPeople,p])} />{p}</label>)}</fieldset>
    <fieldset><legend>Kategorien</legend>{[...recordKinds, "analysis" as const].filter(k =>
      selectedPeople.some(p => !coverage || coverage[p]?.includes(k))).map(k => <label key={k}><input type="checkbox" checked={kinds.includes(k)} onChange={() => toggleKind(k)} />{kindLabels[k]}</label>)}</fieldset>
    <label><input type="checkbox" checked={notes} onChange={e => setNotes(e.target.checked)} />Persönliche Notizen einbeziehen</label>
    <label><input type="checkbox" checked={nutrition} onChange={e => setNutrition(e.target.checked)} />Nährwertschätzungen einbeziehen</label>
    {kinds.includes("analysis") && <fieldset><legend>Musteranalysen auswählen</legend>
      {analyses.map(e => <label key={e.id}><input type="checkbox" checked={analysisIds.includes(e.id)} onChange={() => setAnalysisIds(
        analysisIds.includes(e.id) ? analysisIds.filter(id => id !== e.id) : [...analysisIds,e.id])}/>{e.person} · {e.title} · erstellt am {germanDay(e.at.slice(0,10))}</label>)}
      {!analyses.length && <small>Keine Analyse passt vollständig zu Zeitraum, Kategorien und Notizauswahl.</small>}</fieldset>}
    <label><input type="checkbox" checked={withDetails} onChange={e => setWithDetails(e.target.checked)} />PDF mit einzelnen Einträgen</label>
    <p aria-live="polite">{displayPeriod(period)} · {selectedPeople.map(p => p + " (" + records.filter(r => r.person === p).length + ")").join(", ") || "Keine Person ausgewählt"} · {records.length} Einträge</p>
    <div className="dh-nav"><button type="button" disabled={!records.length} onClick={csv}>CSV speichern</button>
      <button type="button" disabled={!records.length} onClick={print}>Drucken / PDF speichern</button></div>{error && <p role="alert">{error}</p>}
  </div></details>;
}

export function DiaryHistory({ view, entries, people, day, onDay, onEdit, onCopyMeal, analysis, coverage }: Props) {
  const today = berlinToday();
  const [mode, setMode] = useState<"week" | "month" | "custom">("month");
  const [anchor, setAnchor] = useState(day);
  const [custom, setCustom] = useState<Period>({start:shiftDay(day,-27),end:day});
  const [symptom,setSymptom] = useState("");
  const [query,setQuery] = useState("");
  const [kind,setKind] = useState<Kind | "">("");
  const available: Access = (person, category) => !coverage || !!coverage[person]?.includes(category);
  const categories = recordKinds.filter(category => people.some(person => available(person, category)));
  const currentKind = categories.some(category => category === kind) ? kind : "";
  const visible = entries.filter(e => people.includes(e.person) && available(e.person, e.kind));
  const fullPeriod = mode === "custom" ? custom : calendarPeriod(anchor,mode);
  const period = mode !== "custom" && fullPeriod.start <= today && fullPeriod.end > today ? {...fullPeriod,end:today} : fullPeriod;
  const valid = [period.start,period.end].every(v => /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "0100-01-01") && period.start <= period.end;
  const prev = valid ? previousPeriod(period) : period;
  const search = query.trim().toLocaleLowerCase("de");
  const symptomNames = [...new Set(visible.filter(e => e.kind === "symptom" && valid && (inPeriod(e,period,today)||inPeriod(e,prev,today))).map(e => e.title))].sort();
  const selectedName = symptomNames.includes(symptom) ? symptom : symptomNames[0];
  const list = view === "Einträge" && valid ? visible.filter(e => (recordKinds as readonly string[]).includes(e.kind) && (!currentKind || e.kind === currentKind) &&
    inPeriod(e,period,today) && (!search || Object.values(exportRecord(e,{notes:true,nutrition:true}).fields).join(" ").toLocaleLowerCase("de").includes(search)))
    .sort((a,b) => b.at.localeCompare(a.at) || a.person.localeCompare(b.person)) : [];
  return <div className="diary-history">
    <section className="dh-panel"><div className="dh-controls">
      <label>Zeitraum<select value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="week">Kalenderwoche</option><option value="month">Kalendermonat</option><option value="custom">Frei wählen</option></select></label>
      {mode === "custom" ? <><label>Von<input type="date" value={custom.start} onChange={e => setCustom({...custom,start:e.target.value})}/></label>
        <label>Bis<input type="date" value={custom.end} onChange={e => setCustom({...custom,end:e.target.value})}/></label></> :
        <label>Datum im Zeitraum<input type="date" value={anchor} onChange={e => { if (e.target.value) setAnchor(e.target.value); }} /></label>}
      {view === "Auswertung" && symptomNames.length > 0 && <label>Symptom<select value={selectedName} onChange={e => setSymptom(e.target.value)}>{symptomNames.map(n => <option key={n}>{n}</option>)}</select></label>}
      {view === "Einträge" && <><label>Kategorie<select value={currentKind} onChange={e => setKind(e.target.value as Kind | "")}><option value="">Alle Kategorien</option>
        {categories.map(k => <option value={k} key={k}>{kindLabels[k]}</option>)}</select></label>
        <label>Einträge suchen<input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label></>}
    </div>{valid ? <p>{people.join(" und ")} · {displayPeriod(period)}</p> : <p role="alert">Wähle ein gültiges Anfangs- und Enddatum.</p>}</section>
    {valid && view === "Auswertung" && people.map(person => {
      const access = {symptom:available(person,"symptom"),records:recordKinds.some(kind => available(person, kind))};
      const days = daysForPerson(visible, person, period, today, selectedName);
      const previous = daysForPerson(visible, person, prev, today, selectedName);
      return <section className="dh-panel" key={person}><h3>{person}{selectedName && access.symptom ? " · " + selectedName : ""}</h3>
        {!access.symptom && <p>Symptomdaten sind für dich nicht freigegeben.</p>}
        <Metrics days={days} access={access}/>
        {(access.symptom || access.records) && <details><summary>Vorzeitraum vergleichen · {displayPeriod(prev)}</summary><Metrics days={previous} access={access}/></details>}
        {access.symptom && selectedName && <Trends days={days} onDay={onDay} onEdit={onEdit}/>}
        {available(person, "meal") && <details><summary>Nährwerte zu Mahlzeiten</summary>
          {days.flatMap(d => d.entries).filter(e => e.kind === "meal" && Object.keys(objectValue(e.data.nutrition)).some(k => k !== "stale")).length === 0 ?
            <p>Keine Nährwertschätzungen im Zeitraum.</p> : <ul>{days.flatMap(d => d.entries).filter(e => e.kind === "meal" && e.data.nutrition).map(e => {
              const fields = exportRecord(e,{notes:false,nutrition:true}).fields;
              return <li key={e.id}><button type="button" onClick={() => onEdit(e)}>{germanDay(e.at.slice(0,10))} · {e.title}</button><p>{Object.entries(fields).filter(([k]) => k.includes("geschätzt") || k === "Nährwertschätzung").map(([k,v]) => k + " " + v).join(" · ")}</p></li>;
            })}</ul>}
        </details>}
      </section>;
    })}
    {valid && view === "Einträge" && <section className="dh-panel"><Rows entries={list} onEdit={onEdit} onCopyMeal={onCopyMeal}/></section>}
    {valid && <ExportPanel entries={visible} people={people} period={period} coverage={coverage}/>}
    {view === "Auswertung" && analysis}
  </div>;
}

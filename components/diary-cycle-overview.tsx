"use client";

import { useState } from "react";
import { ChevronRight, Droplet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  cycleCsv, cycleDay, cycleDayLabel, cycleDayLabels, cycleFlows, cycleHistory, cycleKinds, cycleReportRows, type CycleDayState, type CycleEntry,
} from "@/lib/diary-cycle";
import type { Entry } from "@/lib/diary-model";
import { germanDay, lastSymptomDay, shiftDay } from "@/lib/diary-stats";

export function DiaryCycleDay({ cycle, onAdd, onEdit }: { cycle: CycleDayState; onAdd: () => void; onEdit: (entry: CycleEntry) => void }) {
  const entries = [cycle.period, cycle.spotting].filter((entry): entry is CycleEntry => !!entry);
  const forecast = cycleDayLabels({ expected: cycle.expected, ovulation: cycle.ovulation, fertile: cycle.fertile });
  return <>
    {entries.length > 0 && <ul className="diary-cycle-list" aria-label="Zykluseinträge am ausgewählten Tag">
      {entries.map(entry => <li key={entry.id}><button type="button" onClick={() => onEdit(entry)}>
        <Droplet size={17} aria-hidden="true" /><span><strong>{cycleDayLabel(entry, cycle.begins)}</strong>
          {entry.symptoms.length > 0 && <small>{entry.symptoms.join(", ")}</small>}
        </span><ChevronRight size={17} aria-hidden="true" />
      </button></li>)}
    </ul>}
    {cycle.missing && <div className="diary-actions"><small>Möglicher Blutungstag (Eintrag fehlt)</small>
      <Button type="button" variant="outline" onClick={onAdd}>Blutung für diesen Tag erfassen</Button></div>}
    {forecast.length > 0 && <p className="diary-caption">{forecast.join(" · ")}</p>}
  </>;
}

function CycleComparison({ entries, start, nextStart, today }: { entries: Entry[]; start: string; nextStart: string; today: string }) {
  const counts = new Map<string, number>();
  const stress: number[] = [];
  const sleep: number[] = [];
  for (const entry of entries) {
    const date = entry.at.slice(0, 10);
    if (date >= nextStart) continue;
    if (entry.kind === "symptom" && lastSymptomDay(entry, today) >= start) {
      counts.set(entry.title, (counts.get(entry.title) ?? 0) + 1);
    }
    if (date < start) continue;
    if (entry.kind === "stress" && typeof entry.data.level === "number") stress.push(entry.data.level);
    if (entry.kind === "sleep" && typeof entry.data.hours === "number") sleep.push(entry.data.hours);
  }
  const average = (values: number[]) =>
    (values.reduce((sum, value) => sum + value, 0) / values.length).toLocaleString("de-DE", { maximumFractionDigits: 1 });
  return <div className="diary-cycle-comparison">
    {!counts.size && !stress.length && !sleep.length && <small>Keine passenden eigenen Tagebucheinträge.</small>}
    {counts.size > 0 && <small>Symptome · {[...counts].sort((a, b) => b[1] - a[1]).map(([title, count]) => title + " (" + count + "×)").join(", ")}</small>}
    {stress.length > 0 && <small>Stress · Ø {average(stress)}/10 ({stress.length} Einträge)</small>}
    {sleep.length > 0 && <small>Schlafdauer · Ø {average(sleep)} h ({sleep.length} Einträge)</small>}
  </div>;
}

function CycleReport({ entries, today }: { entries: CycleEntry[]; today: string }) {
  const [from, setFrom] = useState(() => shiftDay(today, -89));
  const [to, setTo] = useState(today);
  const [notes, setNotes] = useState(false);
  const [error, setError] = useState("");
  const valid = cycleDay(from) && cycleDay(to) && from <= to && to <= today;
  const report = valid ? cycleReportRows(entries, from, to, notes) : null;

  function download() {
    if (!report?.rows.length) return;
    const url = URL.createObjectURL(new Blob([cycleCsv(report)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "nuzzle-zyklus-" + from + "-" + to + ".csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function print() {
    if (!report?.rows.length) return;
    const popup = window.open("", "_blank");
    if (!popup) { setError("Druckfenster konnte nicht geöffnet werden. Du kannst den Bericht als CSV speichern."); return; }
    popup.opener = null;
    const doc = popup.document;
    doc.documentElement.lang = "de";
    doc.title = "Nuzzle · Zyklusbericht";
    const add = (tag: string, value: string, parent: HTMLElement = doc.body) => {
      const element = doc.createElement(tag);
      element.textContent = value;
      parent.appendChild(element);
      return element;
    };
    add("style", "body{font:16px system-ui;margin:2rem;color:#222} table{width:100%;border-collapse:collapse;font-size:.9rem} th,td{padding:.5rem;text-align:left;border-bottom:1px solid #ccc;overflow-wrap:anywhere;white-space:pre-wrap} @media print{button{display:none}}", doc.head);
    add("h1", "Zyklusbericht");
    add("p", germanDay(from) + " bis " + germanDay(to));
    const table = add("table", "");
    const heading = add("tr", "", add("thead", "", table));
    report.headers.forEach(label => add("th", label, heading));
    const body = add("tbody", "", table);
    for (const values of report.rows) {
      const row = add("tr", "", body);
      values.forEach(value => add("td", value, row));
    }
    add("button", "Drucken / PDF speichern").addEventListener("click", () => popup.print());
    popup.focus();
    popup.print();
    setError("");
  }

  return <details>
    <summary>Zyklusbericht exportieren</summary>
    <div className="diary-pair">
      <label>Von<input type="date" min="0100-01-01" max={to || today} value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label>Bis<input type="date" min={from || "0100-01-01"} max={today} value={to} onChange={event => setTo(event.target.value)} /></label>
    </div>
    <label className="diary-check"><input type="checkbox" checked={notes} onChange={event => setNotes(event.target.checked)} />Persönliche Notizen einbeziehen</label>
    <p>{valid ? (report?.rows.length ?? 0) + " Einträge im Zeitraum" : "Wähle einen gültigen Zeitraum."}</p>
    <div className="diary-actions"><Button type="button" variant="outline" disabled={!report?.rows.length} onClick={download}>CSV speichern</Button>
      <Button type="button" variant="outline" disabled={!report?.rows.length} onClick={print}>Drucken / PDF speichern</Button></div>
    {error && <p role="alert">{error}</p>}
  </details>;
}

export function DiaryCycleOverview({ entries, diary, today, onAdd, onEdit }: {
  entries: CycleEntry[];
  diary: Entry[];
  today: string;
  onAdd: () => void;
  onEdit: (entry: CycleEntry) => void;
}) {
  const [compare, setCompare] = useState(false);
  const history = cycleHistory(entries);
  const periods = new Map(history.map(cycle => [cycle.entry.id, cycle]));

  return <section className="diary-card diary-form" aria-label="Mein Zyklus">
    <div className="diary-cycle-heading"><h2>Mein Zyklus</h2><Button type="button" variant="outline" onClick={onAdd}><Droplet />Blutung erfassen</Button></div>
    {!entries.length ? <p>Hier erscheinen deine erfassten Blutungen und ihre Dauer.</p> : <>
      {history.some(cycle => cycle.nextStart) && <>
        <p>Die Zykluslänge zählt vom ersten Blutungstag bis zum Beginn der nächsten Menstruation.</p>
        <label className="diary-check"><input type="checkbox" checked={compare} onChange={event => setCompare(event.target.checked)} />
          Eigene Symptome, Schlaf und Stress vergleichen</label>
      </>}
      <ul className="diary-cycle-list">{entries.map(entry => {
        const cycle = periods.get(entry.id);
        const details = [
          cycle ? cycle.bleedingDays + (cycle.bleedingDays === 1 ? " erfasster Blutungstag" : " erfasste Blutungstage") : "",
          cycle?.missing.length ? cycle.missing.length + (cycle.missing.length === 1 ? " möglicher weiterer Tag" : " mögliche weitere Tage") : "",
          cycle?.cycleDays != null ? cycle.cycleDays + " Tage Zykluslänge" : "",
          entry.flow && cycleFlows[entry.flow],
        ].filter(Boolean);
        return <li key={entry.id}><button type="button" onClick={() => onEdit(entry)}>
          <Droplet size={17} aria-hidden="true" /><span>
            <strong>{cycle ? "Menstruationsbeginn" : cycleKinds[entry.kind]} · {germanDay(entry.start)}</strong>
            {details.length > 0 && <small>{details.join(" · ")}</small>}
            {entry.symptoms.length > 0 && <small>{entry.symptoms.join(", ")}</small>}
          </span><ChevronRight size={17} aria-hidden="true" />
        </button>
          {compare && cycle?.nextStart && <CycleComparison entries={diary} start={entry.start} nextStart={cycle.nextStart} today={today} />}
        </li>;
      })}</ul>
      <CycleReport entries={entries} today={today} />
    </>}
  </section>;
}

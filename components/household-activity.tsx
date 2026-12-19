"use client";

import { useEffect, useState } from "react";
import { BookOpen, ChevronDown, ChevronUp, ClipboardCheck, Coffee, ShoppingBasket } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ActivityEntry } from "@/lib/household-activity";

const labels: Record<string, [string, string, typeof BookOpen]> = {
  "shopping-added": ["Artikel hinzugefügt", "Artikel hinzugefügt", ShoppingBasket],
  "shopping-bought": ["Artikel eingekauft", "Artikel eingekauft", ShoppingBasket],
  "shopping-removed": ["Artikel entfernt", "Artikel entfernt", ShoppingBasket],
  "shopping-returned": ["Artikel zurück auf der Liste", "Artikel zurück auf der Liste", ShoppingBasket],
  "shopping-edited": ["Artikel bearbeitet", "Artikel bearbeitet", ShoppingBasket],
  "recipe-added": ["Rezept hinzugefügt", "Rezepte hinzugefügt", BookOpen],
  "recipe-edited": ["Rezept bearbeitet", "Rezepte bearbeitet", BookOpen],
  "recipe-removed": ["Rezept gelöscht", "Rezepte gelöscht", BookOpen],
  "recipe-made": ["Rezept zubereitet", "Rezepte zubereitet", BookOpen],
  "recipe-rated": ["Rezept bewertet", "Rezepte bewertet", BookOpen],
  "recipe-rating-reset": ["Bewertung zurückgesetzt", "Bewertungen zurückgesetzt", BookOpen],
  "category-added": ["Rezeptkategorie angelegt", "Rezeptkategorien angelegt", BookOpen],
  "category-removed": ["Rezeptkategorie gelöscht", "Rezeptkategorien gelöscht", BookOpen],
  "task-added": ["Aufgabe angelegt", "Aufgaben angelegt", ClipboardCheck],
  "task-edited": ["Aufgabe bearbeitet", "Aufgaben bearbeitet", ClipboardCheck],
  "task-completed": ["Aufgabe erledigt", "Aufgaben erledigt", ClipboardCheck],
  "task-reopened": ["Aufgabe wieder geöffnet", "Aufgaben wieder geöffnet", ClipboardCheck],
  "task-removed": ["Aufgabe gelöscht", "Aufgaben gelöscht", ClipboardCheck],
  "coffee-added": ["Kaffee hinzugefügt", "Kaffees hinzugefügt", Coffee],
  "coffee-edited": ["Kaffee bearbeitet", "Kaffees bearbeitet", Coffee],
  "coffee-removed": ["Kaffee gelöscht", "Kaffees gelöscht", Coffee],
};
const dayLabel = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
type ActivityPage = { entries: ActivityEntry[]; next: string | null };

async function loadActivity(signal?: AbortSignal, before?: string) {
  const response = await fetch(before ? `/api/household-activity?before=${encodeURIComponent(before)}` : "/api/household-activity", { cache: "no-store", signal });
  if (!response.ok) throw new Error("Verlauf nicht erreichbar");
  return await response.json() as ActivityPage;
}

export function HouseholdActivity() {
  const [history, setHistory] = useState<(ActivityPage & { loadedOlder?: boolean }) | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function update() {
      if (document.visibilityState === "hidden" || loading) return;
      loading = true;
      try {
        const page = await loadActivity(controller.signal);
        const refreshedDays = new Set(page.entries.map(({ day }) => day));
        if (controller.signal.aborted) return;
        setHistory((previous) => previous?.loadedOlder
          ? { ...previous, entries: [...page.entries, ...previous.entries.filter(({ day }) => !refreshedDays.has(day))] }
          : page);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally { loading = false; }
    }
    void update();
    const timer = window.setInterval(update, 15_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh]);

  async function loadOlder() {
    if (!history?.next || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const { entries, next } = await loadActivity(undefined, history.next);
      setHistory((previous) => {
        if (!previous) return null;
        const previousDays = new Set(previous.entries.map(({ day }) => day));
        return { entries: [...previous.entries, ...entries.filter(({ day }) => !previousDays.has(day))], next, loadedOlder: true };
      });
      setFailed(false);
    } catch { setFailed(true); }
    finally { setLoadingOlder(false); }
  }

  const sorted = (history?.entries ?? []).filter(({ kind }) => Object.hasOwn(labels, kind))
    .sort((a, b) => b.day.localeCompare(a.day));
  const days = new Map<string, ActivityEntry[]>();
  for (const entry of expanded ? sorted : sorted.slice(0, 2)) {
    const entries = days.get(entry.day) ?? [];
    entries.push(entry);
    days.set(entry.day, entries);
  }
  return <section className="home-history" aria-labelledby="home-history-title">
    <div className="home-section-heading">
      <h2 id="home-history-title">Zuletzt geändert</h2>
      {(expanded || sorted.length > 2 || history?.next) && (
        <button type="button" className="home-link" aria-expanded={expanded} aria-controls="home-history-entries"
          onClick={() => setExpanded(!expanded)}>
          {expanded ? "Weniger anzeigen" : "Verlauf"}{expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </button>
      )}
    </div>
    <div className="home-panel" id="home-history-entries">
      {!history && !failed && <p role="status">Verlauf wird geladen …</p>}
      {history && !days.size && <p>Noch keine Änderungen erfasst.</p>}
      {Array.from(days).map(([day, entries]) => <section className="home-history-day" key={day}>
        <h3><time dateTime={day}>{dayLabel.format(new Date(day))}</time></h3>
        <ul>{entries.map(({ kind, count, names }) => {
          const [singular, plural, Icon] = labels[kind];
          return <li key={kind}><Icon aria-hidden="true" /><div>
            <strong>{count} {count === 1 ? singular : plural}</strong>
            {names.length > 0 && <span>{names.join(", ")}{names.length === 4 && count > names.length ? " …" : ""}</span>}
          </div></li>;
        })}</ul>
      </section>)}
      {failed && <p role="status">Der Verlauf konnte nicht aktualisiert werden. <Button type="button" variant="ghost" onClick={() => setRefresh((value) => value + 1)}>Erneut versuchen</Button></p>}
    </div>
    {expanded && history?.next && <Button type="button" variant="outline" onClick={loadOlder} disabled={loadingOlder}>{loadingOlder ? "Wird geladen …" : "Ältere Änderungen"}</Button>}
  </section>;
}

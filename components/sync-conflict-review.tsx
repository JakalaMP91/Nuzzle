"use client";

/* eslint-disable @next/next/no-img-element -- Existing household image references and local data URLs. */
import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { sameSyncValue, type SyncChoices, type SyncConflict, type SyncSide } from "@/lib/sync-merge";

const fieldLabels: Record<string, string> = {
  title: "Titel", name: "Name", description: "Beschreibung", ingredients: "Zutaten", steps: "Zubereitung",
  versions: "Varianten", variantGroups: "Varianten", categories: "Kategorien", text: "Text",
  detail: "Angabe", minutes: "Minuten", servings: "Portionen", favorite: "Favorit", tryLater: "Ausprobieren",
  rating: "Bewertung", prepared: "Zubereitet", cooked: "Gekocht", baked: "Gebacken", lastPrepared: "Zuletzt zubereitet",
  image: "Rezeptfoto", sourceUrl: "Quelle", sourceType: "Herkunft", output: "Ergebnis", images: "Fotos", photo: "Foto",
  ingredientIds: "Verknüpfte Zutaten", ingredientAmounts: "Verwendete Mengen", inputStepIds: "Vorherige Schritte",
  amount: "Menge", weight: "Gewicht", count: "Anzahl", unit: "Einheit", productType: "Ausführung",
  taskLanes: "Aufgabenbereiche", tasks: "Aufgaben", status: "Status", assignee: "Zugeordnet", dueDate: "Termin",
  dueTime: "Uhrzeit", priority: "Priorität", comments: "Kommentare", subtasks: "Unteraufgaben", done: "Erledigt",
  recurrence: "Wiederholung", note: "Notiz", item: "Artikel", checkedAt: "Gekauft am", actor: "Gekauft von",
  available: "Vorhanden", type: "Typ", profiles: "Profile", grind: "Mahlgrad", extractionProfile: "Extraktionsprofil",
  taste: "Geschmack", comment: "Kommentar", updatedAt: "Bearbeitet am", createdAt: "Erstellt am",
  optional: "Optional", pantry: "Vorrat", color: "Farbe", icon: "Symbol", completedAt: "Erledigt am",
  at: "Zeitpunkt", kind: "Art", start: "Datum", flow: "Blutungsstärke", symptoms: "Beschwerden", severity: "Stärke",
  level: "Anspannung", hours: "Stunden", quality: "Qualität", end: "Ende", reason: "Grund", data: "Angaben",
};
const hiddenFields = new Set(["id", "order"]);
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const fieldLabel = (key: string) => Object.hasOwn(fieldLabels, key) ? fieldLabels[key] : key;
const dateTime = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });

function showValue(value: unknown, key = ""): ReactNode {
  if (value === undefined || value === null || value === "") return "Leer";
  if (Array.isArray(value)) {
    if (!value.length) return "Keine Einträge";
    return <ol>{value.map((entry, i) => <li key={i}>{showValue(entry, key)}</li>)}</ol>;
  }
  if (record(value)) return showFields(value, Object.keys(value).filter((field) => !hiddenFields.has(field)));
  if (typeof value === "boolean") return value ? "Ja" : "Nein";
  if (typeof value === "number" && key.endsWith("At") && Math.abs(value) <= 8_640_000_000_000_000) {
    return dateTime.format(value);
  }
  if (typeof value === "string" && ["image", "images", "photo"].includes(key)) {
    if (/^(?:data:image\/(?:jpeg|png|webp);base64,|\/(?:api\/household-image[/?]|recipe-))/i.test(value)) {
      return <img className="sync-review-photo" src={value} alt={fieldLabel(key)} loading="lazy" />;
    }
    return "Foto vorhanden";
  }
  return String(value);
}

function showFields(value: Record<string, unknown>, fields: string[]) {
  return <dl>{fields.map((key) => <div key={key}><dt>{fieldLabel(key)}</dt><dd>{showValue(value[key], key)}</dd></div>)}</dl>;
}

function showVersion(value: unknown, fields: string[] | null) {
  if (value === undefined) return <p>Eintrag fehlt auf dieser Seite.</p>;
  return fields && record(value) ? showFields(value, fields) : showValue(value);
}

export function SyncConflictReview({
  conflicts, busy, onResolve, submitLabel = "Auswahl übernehmen und synchronisieren", cloudLabel = "Gemeinsamer Stand",
  canKeepLocal = true, description = "Wähle für jeden Konflikt, welchen Stand du übernehmen möchtest. Unabhängige Änderungen werden zusammengeführt.",
}: {
  conflicts: SyncConflict[];
  busy: boolean;
  onResolve: (choices: SyncChoices) => void;
  submitLabel?: string;
  cloudLabel?: string;
  canKeepLocal?: boolean;
  description?: string;
}) {
  const name = useId();
  const [choices, setChoices] = useState<SyncChoices>(() => new Map());
  return <section className="sync-review" aria-labelledby={name}>
    <h3 id={name}>Konflikte auflösen</h3>
    <p>{description}</p>
    {conflicts.map(({ key, label, local, cloud }) => {
      const fields = record(local) && record(cloud) ? [...new Set([...Object.keys(local), ...Object.keys(cloud)])]
        .filter((field) => !hiddenFields.has(field) && !sameSyncValue(local[field], cloud[field])) : null;
      return <fieldset key={key} disabled={busy} className="sync-review-entry">
        <legend>{label}</legend>
        <div className="sync-review-options">
          {([["local", "Dieses Gerät", local], ["cloud", cloudLabel, cloud]] as const).map(([side, title, value]) => (
            <label key={side}>
              <input type="radio" name={name + key} value={side} checked={choices.get(key) === side}
                disabled={side === "local" && !canKeepLocal}
                onChange={() => setChoices((current) => new Map<string, SyncSide>(current).set(key, side))} />
              <span>{title}{value === undefined ? " · fehlt" : ""}</span>
            </label>
          ))}
        </div>
        <details>
          <summary>{fields ? fields.map(fieldLabel).join(", ") || "Stände vergleichen" : "Stände vergleichen"}</summary>
          <div className="sync-review-versions">
            <div><h4>Dieses Gerät</h4>{showVersion(local, fields)}</div>
            <div><h4>{cloudLabel}</h4>{showVersion(cloud, fields)}</div>
          </div>
        </details>
      </fieldset>;
    })}
    <Button type="button" disabled={busy || conflicts.some(({ key }) => !choices.has(key) || (!canKeepLocal && choices.get(key) === "local"))} onClick={() => onResolve(choices)}>
      {busy ? "Wird geprüft …" : submitLabel}
    </Button>
  </section>;
}

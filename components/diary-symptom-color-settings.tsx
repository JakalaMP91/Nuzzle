"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Person } from "@/lib/diary-model";
import { automaticSymptomColor, symptomColorKey, validSymptomColors } from "@/lib/diary-symptom-colors";

export function DiarySymptomColorSettings({ person, names, saved, onSave }: {
  person: Person;
  names: string[];
  saved: unknown;
  onSave: (colors: Record<string, string>) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<Record<string, string | null>>({});
  const listId = useId();
  const colors = validSymptomColors(saved) ? saved : {};

  async function saveColors() {
    const next = { ...colors };
    for (const [key, color] of Object.entries(draft)) {
      if (color === null) delete next[key];
      else next[key] = color;
    }
    if (await onSave(next)) setDraft({});
  }

  return <details>
    <summary>Symptomfarben</summary>
    <form onSubmit={event => {
      event.preventDefault();
      void saveColors();
    }}>
      <ul className="diary-symptom-color-list">
        {names.map((name, index) => {
          const key = symptomColorKey(name);
          const inputId = listId + "-" + index;
          const custom = Object.hasOwn(draft, key) ? draft[key] : Object.hasOwn(colors, key) ? colors[key] : null;
          return <li key={key}>
            <label htmlFor={inputId}>{name}</label>
            <div className="diary-symptom-color-controls">
              {custom && <Button variant="ghost" type="button" aria-label={"Automatische Farbe für " + name}
                onClick={() => setDraft(current => ({ ...current, [key]: null }))}>Automatisch</Button>}
              <input id={inputId} type="color" value={custom ?? automaticSymptomColor(person, name)}
                onChange={event => {
                  const color = event.target.value;
                  setDraft(current => ({ ...current, [key]: color }));
                }} />
            </div>
          </li>;
        })}
      </ul>
      <Button type="submit" disabled={!Object.keys(draft).length}>Farben speichern</Button>
    </form>
  </details>;
}

"use client";

import { Fragment, useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { aiFunctions, aiModelLabels, aiModels, type AiFunction, type AiModels } from "@/lib/ai-models";
import { berlinNow, newEntry } from "@/lib/diary-display";
import { useDiaryData } from "@/lib/use-diary-data";
import "@/app/diary.css";

export function AiModelSettings() {
  const [open, setOpen] = useState(false);
  return <details className="settings-card settings-diary" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><Sparkles aria-hidden="true" /><span>KI-Modelle</span><ChevronDown aria-hidden="true" /></summary>
    {open && <AiModelChoice />}
  </details>;
}

function AiModelChoice() {
  const { state, loadError, refresh, save, working } = useDiaryData();
  const [message, setMessage] = useState("");
  const profile = state?.entries.find(entry => entry.kind === "profile" && entry.person === state.person);
  const chosen = aiModels(profile?.data.aiModels);

  async function choose(change: Partial<AiModels>) {
    if (!state) return;
    setMessage("");
    try {
      await save([{ ...(profile ?? newEntry("profile", state.person, berlinNow().slice(0, 10))), title: "Persönliche Auswahl",
        data: { ...profile?.data, aiModels: { ...chosen, ...change } } }]);
      setMessage("Gespeichert.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Speichern fehlgeschlagen."); }
  }

  return <div className="settings-diary-content diary-form">
    {loadError && <p role="status">{loadError} <Button type="button" variant="outline" onClick={() => void refresh()}>Erneut versuchen</Button></p>}
    {state ? <>
      <p>Auswahl für {state.person}, gilt auf allen deinen Geräten.</p>
      {(Object.keys(aiFunctions) as AiFunction[]).map(key => <Fragment key={key}><label>{aiFunctions[key].label}
        <select value={chosen[key]} disabled={working || Boolean(loadError)} onChange={event => void choose({ [key]: event.target.value })}>
          {Object.entries(aiModelLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {aiFunctions[key].hint && <small>{aiFunctions[key].hint}</small>}
      </label>
      {key === "meal" && chosen.meal === "gemini" && <label className="diary-check">
        <input type="checkbox" checked={chosen.speech === "whisper"} disabled={working || Boolean(loadError)}
          onChange={event => void choose({ speech: event.target.checked ? "whisper" : "direct" })} />
        Sprachaufnahmen zuerst mit Whisper auf Deutsch mitschreiben
      </label>}</Fragment>)}
    </> : !loadError && <p role="status">Auswahl wird geladen …</p>}
    {message && <p role="status">{message}</p>}
  </div>;
}

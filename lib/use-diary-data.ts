"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DiaryState, Entry, Person } from "./diary-model";

class DiaryRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function requestDiary(action?: unknown) {
  const response = await fetch("/api/diary", { cache: "no-store", credentials: "same-origin", ...(action ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action),
  } : {}) });
  const result = await response.json().catch(() => null) as (DiaryState & { error?: string; ok?: boolean }) | null;
  if (!response.ok || !result || (action ? result.ok !== true : !result.person || !Array.isArray(result.entries))) {
    throw new DiaryRequestError(result?.error || "Tagebuch nicht erreichbar. Bitte Anmeldung und Verbindung prüfen.", response.redirected ? 401 : response.status);
  }
  return result;
}

export function useDiaryData(onReset?: () => void) {
  const [state, setState] = useState<DiaryState | null>(null);
  const [loadError, setLoadError] = useState("");
  const [undo, setUndo] = useState<{ entry: Entry; error?: string } | null>(null);
  const [working, setWorking] = useState(false);
  const sequence = useRef(0);
  const mounted = useRef(false);
  const writing = useRef(false);
  const previousPerson = useRef<Person | null>(null);

  const refresh = useCallback(async () => {
    const version = ++sequence.current;
    try {
      const data = await requestDiary();
      if (version !== sequence.current || !mounted.current) return;
      if (previousPerson.current && previousPerson.current !== data.person) {
        setUndo(null);
        onReset?.();
      }
      previousPerson.current = data.person;
      setState(data);
      setLoadError("");
    } catch (error) {
      if (version !== sequence.current || !mounted.current) return;
      if (error instanceof DiaryRequestError && [401, 403].includes(error.status)) {
        setState(null);
        setUndo(null);
        previousPerson.current = null;
        onReset?.();
      } else {
        // Keep the owner's unsaved form while the server cannot confirm access to shared entries.
        setState(prior => prior ? { ...prior, entries: prior.entries.filter(row => row.person === prior.person),
          partnerShared: [], canWritePartnerMeals: false, canWritePartnerMedications: false,
          canWritePartnerSymptoms: false, partnerMedicationPresets: [] } : null);
      }
      setLoadError(error instanceof Error ? error.message : "Tagebuch konnte nicht geladen werden.");
    }
  }, [onReset]);

  useEffect(() => {
    mounted.current = true;
    const firstLoad = window.setTimeout(refresh, 0);
    const update = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = window.setInterval(update, 30_000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      mounted.current = false;
      sequence.current += 1;
      window.clearTimeout(firstLoad);
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh]);

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), 12_000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  async function mutate(action: unknown) {
    if (writing.current) throw new Error("Ein Speichervorgang läuft bereits.");
    writing.current = true;
    setWorking(true);
    try {
      await requestDiary(action);
      await refresh();
    } catch (error) {
      if (error instanceof DiaryRequestError && [401, 403, 409].includes(error.status)) await refresh();
      throw error;
    } finally { writing.current = false; setWorking(false); }
  }

  function save(entries: Entry[]) {
    return mutate({ action: "save", entries });
  }

  async function remove(entry: Entry) {
    await mutate({ action: "delete", entries: [entry] });
    setUndo({ entry: { ...entry, revision: entry.revision + 1 } });
  }

  async function restore() {
    if (!undo) return;
    try {
      await mutate({ action: "restore", entries: [undo.entry] });
      setUndo(null);
    } catch (error) {
      setUndo({ ...undo, error: error instanceof Error ? error.message : "Änderung nicht möglich." });
    }
  }

  return { state, setState, loadError, refresh, mutate, save, remove, undo, restore, working };
}

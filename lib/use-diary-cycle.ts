"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CycleChange, CycleSnapshot } from "./diary-cycle";
import type { Person } from "./diary-model";

class CycleRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function requestCycle(person: Person, change?: CycleChange) {
  const response = await fetch("/api/diary-cycle", {
    cache: "no-store",
    credentials: "same-origin",
    ...(change && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...change, person }) }),
  });
  const data = await response.json().catch(() => null) as (Partial<CycleSnapshot> & { error?: string }) | null;
  if (!response.ok || response.redirected || !data || data.person !== person ||
    typeof data.enabled !== "boolean" || typeof data.hasEntries !== "boolean" ||
    !Number.isSafeInteger(data.revision) || !Array.isArray(data.entries)) {
    throw new CycleRequestError(data?.error || "Zyklus-Tracking konnte nicht geladen werden.",
      response.redirected || data?.person && data.person !== person ? 401 : response.status);
  }
  return data as CycleSnapshot;
}

export function useDiaryCycle(person?: Person) {
  const [snapshot, setSnapshot] = useState<CycleSnapshot | null>(null);
  const [error, setError] = useState<{ person: Person; text: string } | null>(null);
  const sequence = useRef(0);
  const writing = useRef(false);

  const refresh = useCallback(async () => {
    if (!person || writing.current) return;
    const version = ++sequence.current;
    try {
      const data = await requestCycle(person);
      if (version !== sequence.current) return;
      setSnapshot(data);
      setError(null);
    } catch (error) {
      if (version !== sequence.current) return;
      if (error instanceof CycleRequestError && [401, 403].includes(error.status)) setSnapshot(null);
      setError({ person, text: error instanceof Error ? error.message : "Zyklus-Tracking konnte nicht geladen werden." });
    }
  }, [person]);

  useEffect(() => {
    if (!person) return;
    const update = () => { if (document.visibilityState === "visible") void refresh(); };
    const initial = window.setTimeout(refresh, 0);
    const timer = window.setInterval(update, 30_000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      sequence.current += 1;
      window.clearTimeout(initial);
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [person, refresh]);

  async function change(update: CycleChange) {
    if (!person || writing.current) throw new Error("Bitte warte einen Moment und versuche es erneut.");
    writing.current = true;
    const version = ++sequence.current;
    try {
      const data = await requestCycle(person, update);
      if (version === sequence.current) { setSnapshot(data); setError(null); }
    } catch (error) {
      if (version === sequence.current) {
        if (error instanceof CycleRequestError && [401, 403].includes(error.status)) setSnapshot(null);
        else {
          writing.current = false;
          void refresh();
        }
      }
      throw error;
    } finally { writing.current = false; }
  }

  return {
    snapshot: snapshot?.person === person ? snapshot : null,
    error: error?.person === person ? error?.text ?? "" : "",
    refresh, change,
  };
}

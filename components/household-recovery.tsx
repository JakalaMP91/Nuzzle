"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { readBackup } from "@/features/settings/household-backup";
import type { HouseholdData } from "@/lib/household-data";
import type { useHouseholdSync } from "@/lib/use-household-sync";

type Sync = ReturnType<typeof useHouseholdSync>;

function exportDraft(data: HouseholdData) {
  // An emergency copy must work offline, even if some photos only exist remotely.
  const blob = new Blob([JSON.stringify({ ...data, exportedAt: new Date().toISOString() })], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "nuzzle-lokaler-entwurf.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function HouseholdRecovery({ sync, data }: { sync: Sync; data: HouseholdData }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const recovery = sync.storageIssue === "recovery";
  const concurrent = sync.storageIssue === "other-tab";
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setFailure("");
    try {
      await action();
    } catch {
      setFailure("Der Vorgang ist fehlgeschlagen. Prüfe die Sicherung und den verfügbaren Speicherplatz.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="household-recovery">
      <section className="settings-card sync-settings" aria-labelledby="recovery-title">
        <h1 id="recovery-title">
          {recovery
            ? "Haushalt wiederherstellen"
            : concurrent
              ? "Neuerer Stand in einem anderen Tab"
              : "Lokaler Speicher nicht verfügbar"}
        </h1>
        <p role="alert">{sync.storageMessage}</p>
        {sync.localReady && (
          <>
            <p>
              Sichere vor dem Neuladen deinen Haushalt. Der Entwurf enthält keine offenen Formulare und bei bereits
              hochgeladenen Bildern nur die Verweise.
            </p>
            <Button disabled={busy} onClick={() => exportDraft(data)}>
              Entwurf herunterladen
            </Button>
          </>
        )}
        {recovery && (
          <>
            <p>
              Wähle den gemeinsamen Stand oder eine eigene JSON-Sicherung. Bis dahin bleibt die Synchronisierung
              angehalten.
            </p>
            <Button disabled={busy} onClick={() => void run(sync.useCloud)}>
              Gemeinsame Daten laden
            </Button>
            <label>
              Haushalts-Sicherung auswählen
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file)
                    void run(async () => {
                      const backup = await readBackup(file);
                      if (window.confirm("Diese Sicherung als lokalen Haushalt übernehmen?"))
                        await sync.restoreLocal(backup);
                    });
                }}
              />
            </label>
            {sync.message && <p role="status">{sync.message}</p>}
          </>
        )}
        {!recovery && !concurrent && (
          <Button disabled={busy} variant="outline" onClick={() => void run(sync.retryLocal)}>
            Erneut versuchen
          </Button>
        )}
        {(concurrent || sync.requiresLogin) && (
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => {
              if (!sync.localReady || window.confirm("Neu laden und ungesicherte Änderungen dieses Tabs verwerfen?"))
                window.location.reload();
            }}
          >
            Seite neu laden
          </Button>
        )}
        {busy && <p role="status">Bitte warten …</p>}
        {failure && <p role="alert">{failure}</p>}
      </section>
    </main>
  );
}

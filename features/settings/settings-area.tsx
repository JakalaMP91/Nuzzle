import { version as appVersion } from "../../package.json";
import { ArrowLeft, Bell } from "lucide-react";
import { NuzzleThemeSettings } from "@/components/nuzzle-theme";
import { Button } from "@/components/ui/button";
import type { useHouseholdSync } from "@/lib/use-household-sync";
import type { usePushNotifications } from "@/lib/use-push-notifications";
import { SyncConflictReview } from "@/components/sync-conflict-review";
import { DiarySettingsSection } from "@/components/diary-settings";
import { AiModelSettings } from "@/components/ai-model-settings";
import { ModelSettings } from "@/features/dashboard3d/model-settings";

export function SettingsArea({
  onHome,
  diary,
  push,
  sync,
  backup,
  setCoffeeSettingsTarget,
}: {
  onHome: () => void;
  diary: { open: boolean; onOpenChange: (open: boolean) => void };
  push: ReturnType<typeof usePushNotifications>;
  sync: ReturnType<typeof useHouseholdSync>;
  backup: { downloadSyncLog: () => void; downloadLocalBackup: () => void; loadLocalBackup: (file?: File) => void };
  setCoffeeSettingsTarget: (target: HTMLDivElement | null) => void;
}) {
  const { downloadSyncLog, downloadLocalBackup, loadLocalBackup } = backup;
  return (
    <section className="settings-surface" aria-labelledby="settings-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Dein Nuzzle</p>
          <h1 id="settings-title">Einstellungen</h1>
          <p>Tagebuch, Benachrichtigungen und gemeinsame Daten verwalten.</p>
        </div>
      </div>
      <button type="button" className="settings-back" onClick={onHome}>
        <ArrowLeft /> Home
      </button>
      <DiarySettingsSection open={diary.open} onOpenChange={diary.onOpenChange} />
      <AiModelSettings />
      <NuzzleThemeSettings />
      <ModelSettings />
      <div className="settings-card">
        <div className="push-settings">
          <div>
            <strong>
              <Bell aria-hidden="true" />
              Aufgaben-Erinnerungen
            </strong>
            <p>
              {push.status === "checking"
                ? "Benachrichtigungen werden geprüft …"
                : push.status === "unavailable"
                  ? "Status vorübergehend nicht prüfbar. Nuzzle versucht es erneut."
                  : push.enabled
                    ? "Auf diesem Gerät aktiviert. Termine gelten in deutscher Zeit."
                    : "Lass dich vor dem Termin und bei Fälligkeit erinnern. Auf jedem Gerät separat aktivieren."}
            </p>
            {push.status !== "checking" && !push.supported && (
              <p>
                Dieser Browser unterstützt Push hier nicht. Auf iPhone und iPad Nuzzle zuerst zum Home-Bildschirm
                hinzufügen.
              </p>
            )}
            {push.status === "unavailable" && (
              <p>
                Bitte Internetverbindung und Anmeldung prüfen. Eine bestehende Geräteanmeldung wird dadurch nicht
                gelöscht.
              </p>
            )}
            {push.status !== "checking" && push.supported && !push.configured && (
              <p>Benachrichtigungsdienst noch nicht verfügbar. Bitte Anmeldung und Verbindung prüfen.</p>
            )}
            {push.message && <p role="status">{push.message}</p>}
          </div>
          <div className="push-actions">
            {push.enabled ? (
              <>
                <Button variant="outline" disabled={push.busy} onClick={() => void push.test()}>
                  Test senden
                </Button>
                <Button variant="outline" disabled={push.busy} onClick={() => void push.disable()}>
                  Deaktivieren
                </Button>
              </>
            ) : (push.status === "disabled" || push.status === "unavailable") && push.supported && push.configured ? (
              <Button variant="outline" disabled={push.busy} onClick={() => void push.enable()}>
                {push.status === "unavailable" ? "Erneut aktivieren" : "Benachrichtigungen aktivieren"}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      <div className="settings-card notification-options">
        <h2>Benachrichtigungen auf diesem Gerät</h2>
        <label htmlFor="reminder-default-time">Uhrzeit für Aufgaben ohne Uhrzeit</label>
        <input
          id="reminder-default-time"
          type="time"
          value={push.reminderTime}
          disabled={!push.enabled || push.busy}
          onChange={(event) => {
            if (event.target.value) void push.savePreferences(event.target.value, push.shoppingEnabled);
          }}
        />
        <label className="shopping-push-toggle">
          <input
            type="checkbox"
            checked={push.shoppingEnabled}
            disabled={!push.enabled || push.busy}
            onChange={(event) => void push.savePreferences(push.reminderTime, event.target.checked)}
          />
          Einkaufsbenachrichtigungen aktivieren
        </label>
        <p>
          Für neue Artikel und Einkäufe der anderen Person. Nach fünf Minuten werden nur weiterhin gültige Änderungen
          gemeldet.
        </p>
        {push.status === "disabled" && <p>Aktiviere zuerst Benachrichtigungen auf diesem Gerät.</p>}
        <Button variant="outline" onClick={() => void push.downloadDiagnostics()}>
          Benachrichtigungsprotokoll herunterladen
        </Button>
        <p>
          Enthält nur technische Ereignisse dieses Geräts, keine Aufgaben- oder Artikelnamen und keine
          Push-Zugangsdaten.
        </p>
      </div>
      <div className="settings-card sync-settings">
        <h2>Synchronisierung und Sicherung</h2>
        <p>
          Teile Einkaufslisten, Aufgaben, Rezepte und Kaffee mit deinem Haushalt. Deine Ansichtseinstellungen bleiben
          auf diesem Gerät.
        </p>
        {(sync.phase === "local" || sync.phase === "error") && (
          <>
            <p>{sync.message || "Derzeit sind deine Daten nur auf diesem Gerät gespeichert."}</p>
            {sync.requiresLogin ? (
              <Button onClick={() => window.location.reload()}>Erneut anmelden</Button>
            ) : (
              <Button onClick={() => void sync.connect()}>Gemeinsamen Speicher verbinden</Button>
            )}
          </>
        )}
        {sync.phase === "checking" && <p role="status">Verbindung wird geprüft …</p>}
        {sync.phase === "choose" && (
          <>
            {sync.remote?.data ? (
              <>
                <p>
                  Es sind bereits gemeinsame Daten vorhanden. Beim Laden wird zunächst eine lokale Sicherung erstellt.
                </p>
                <Button onClick={() => void sync.useCloud()}>Gemeinsame Daten laden</Button>
              </>
            ) : (
              <>
                <p>
                  Der gemeinsame Speicher ist leer. Du kannst die Daten dieses Geräts einmalig übernehmen. Daten aus der
                  lokalen Vorschau lassen sich zuerst als Sicherungsdatei laden.
                </p>
                <label className="sync-file">
                  Sicherung von diesem Gerät laden
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={(event) => {
                      void loadLocalBackup(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
                <Button onClick={sync.importLocal}>Daten dieses Geräts übernehmen</Button>
              </>
            )}
          </>
        )}
        {(sync.phase === "synced" || sync.phase === "saving") && (
          <p role="status">
            {sync.phase === "saving" ? "Änderungen werden gespeichert …" : "Gemeinsamer Speicher ist verbunden."}
          </p>
        )}
        {sync.phase === "conflict" && (
          <>
            <p role="status">
              {sync.conflictArea
                ? `Konflikt im Bereich ${{ shopping: "Einkauf", recipes: "Kochbuch", tasks: "Aufgaben" }[sync.conflictArea]}.`
                : "Der automatische Abgleich ist gerade nicht möglich."}
            </p>
            {sync.message && <p role="status">{sync.message}</p>}
            {sync.conflictReview ? (
              <SyncConflictReview
                key={sync.conflictReview.id}
                conflicts={sync.conflictReview.conflicts}
                busy={sync.resolvingConflicts}
                onResolve={(choices) => void sync.resolveConflicts(sync.conflictReview!.id, choices)}
              />
            ) : (
              <>
                <p>Du kannst die Daten dieses Geräts sichern, bevor du den gemeinsamen Stand lädst.</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Gemeinsamen Stand laden und lokale Änderungen auf diesem Gerät ersetzen? Nuzzle legt eine lokale Sicherung an.",
                      )
                    )
                      void sync.useCloud();
                  }}
                >
                  Gemeinsamen Stand laden
                </Button>
              </>
            )}
            <Button variant="outline" disabled={sync.resolvingConflicts} onClick={() => void sync.connect()}>
              Erneut abgleichen
            </Button>
            <Button variant="outline" disabled={sync.resolvingConflicts} onClick={downloadLocalBackup}>
              Daten dieses Geräts sichern
            </Button>
          </>
        )}
        <p>
          Das Sync-Protokoll bleibt auf diesem Gerät und enthält technische Ereignisse, keine Haushaltsdaten. Es umfasst
          höchstens die letzten 200 Einträge.
        </p>
        <Button variant="outline" onClick={downloadSyncLog}>
          Sync-Protokoll herunterladen
        </Button>
        {sync.phase !== "conflict" && (
          <Button variant="outline" onClick={downloadLocalBackup}>
            Lokale Sicherung herunterladen
          </Button>
        )}
        <div ref={setCoffeeSettingsTarget} className="coffee-settings-target" />
      </div>
      <p className="app-version">Nuzzle · Version {appVersion}</p>
    </section>
  );
}

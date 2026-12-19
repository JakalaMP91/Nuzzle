# Hinweise für die Weiterarbeit an Nuzzle

## Einstieg und Projektstand

Vor Änderungen `HERMES.md`, `README.md`, `docs/architektur.md` und bei Veröffentlichungen `docs/deployment.md` lesen. Den Projektstand, lokale Änderungen und das Ziel vor jedem Eingriff prüfen und vorhandene Änderungen erhalten. Keine Zugangsdaten oder Haushaltsdaten in Dokumentation, Git, Ausgaben oder Logs übernehmen. Keinen Arbeits-GitHub-Account verwenden.

Dieses Repository enthält eine eigenständige Fassung mit neutralen Personenkennungen. Vor Änderungen Git-Status und parallele Arbeiten prüfen; den gemeinsamen Index vor jedem Commit kontrollieren.

## Änderungen und Releases

- Dokumentation zusammen mit jeder betroffenen Änderung aktualisieren. Bei jedem Deployment und Release prüfen und anpassen: Version, Änderungen, Konfiguration, Betriebs- und Prüfhinweise sowie bekannte Grenzen. Nur nachweislich erfolgte Veröffentlichungen als veröffentlicht bezeichnen.
- Version in `package.json` und `package-lock.json` synchron nach Major.Minor.Patch pflegen. Die App liest die Paketversion. Eine neue veröffentlichte Änderung erhält eine neue Version. Bedeutende neue Funktionen erhöhen Minor, Bugfixes und kleine Anpassungen Patch, inkompatible grundlegende Änderungen Major; nachfolgende Stellen zurücksetzen.
- Build und zugehörige Tests ausführen. Push, Synchronisierung und Zugang auf echten Geräten gesondert prüfen, soweit möglich. Grenzen offen benennen.
- Die D1-Datenbank, vorhandene Secrets, Access-Schutz, Cron und Routen erhalten. Migrationen nie blind erneut auf produktive Daten anwenden. Vor Deployment `docs/deployment.md` beachten.
- Keine Remote- oder Produktionsänderungen ohne entsprechende Aufgabenstellung. Keine Zugangsdaten in Shell-Ausgaben oder Dateien außerhalb der vorgesehenen geheimen Konfiguration ausgeben.

## Lokale Git-Regeln

- Vor Beginn `git status --short --branch` und `git diff --cached --stat` prüfen. In einer sauberen Arbeitskopie vor jeder Weiterarbeit `git pull --ff-only` auf dem vorgesehenen Branch ausführen. Bei lokalen Änderungen oder divergierter Historie nichts überschreiben, erst sicher vergleichen und integrieren. Vor dem Abschluss Status und Index erneut prüfen. Bei parallelen Arbeiten nur eindeutig zugeordnete Dateien und Änderungen vormerken. Vorhandene Änderungen anderer erhalten. Keine privaten Daten, Exporte, lokalen Datenbanken oder Zugangsdaten einchecken.
- Jede abgeschlossene, getestete Änderung mit zugehöriger Dokumentation lokal committen. Vor dem Commit die vorgemerkten Dateien und `git diff --cached --check` prüfen. Danach den Commit und verbleibende Änderungen nennen. Bei unklarer Zuordnung die betroffenen Dateien unverändert lassen und die Lücke ausdrücklich melden.
- Unveröffentlichte Änderungen unter „In Arbeit“ in `CHANGELOG.md` sammeln. Erst zur Veröffentlichung in einen nummerierten Abschnitt überführen. Versionsnummer und Lockdatei abgleichen, Tests, Typprüfung und Build ausführen. Für Änderungen an der Oberfläche oder Speicherung auch `npm run test:browser` ausführen.
- Vor der Veröffentlichung den geprüften Release-Commit mit `npm run check:release` kontrollieren und dessen vollständige ID festhalten. Nur aus diesem unveränderten Stand bauen. Nach bestätigter Veröffentlichung auf genau diesen Commit einen lokalen annotierten Tag `vX.Y.Z` setzen, prüfen und den Betriebsnachweis separat committen. Tags niemals verschieben oder überschreiben.
- Bei jedem beauftragten Deployment den aktuellen geprüften und bereinigten Projektstand zusätzlich auf das dafür festgelegte GitHub-Konto pushen. Vor jedem Push die zum Umfang passenden Tests ausführen sowie Änderungen und Git-Historie auf Geheimnisse und private Daten prüfen. Bei fehlgeschlagenen Prüfungen oder fehlendem Secret-Scanner nicht pushen. Ein eigenständiges Deployment benötigt weiterhin einen ausdrücklichen Auftrag. Niemals den Arbeits-GitHub-Account verwenden.

## Struktur

- `app/page.tsx` koordiniert Navigation und gemeinsame Daten. Fachliche Zustände, Aktionen und Ansichten in den jeweiligen Bereich unter `features/` legen. Gemeinsame fachliche Regeln und Dienste liegen unter `lib/`. Bestehende eigenständige Tagebuch- und Kaffee-Komponenten beibehalten.
- Haushaltsdaten nur über den Speicher und den Sync-Hook ändern. UI-Präferenzen separat speichern. Bei ungültigem Bestand dürfen Beispieldaten weder lokal als Ersatz gespeichert noch automatisch übertragen werden. Migrationen, Speicherfehler und konkurrierende Tabs mit synthetischen Testdaten prüfen.

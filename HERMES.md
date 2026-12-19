# Briefing für Hermes und andere Agents

Nuzzle ist eine private Haushalts-App mit Einkauf, Rezepten, Aufgaben, Kaffee und persönlichen Tagebüchern. Dieses öffentliche Repository enthält Quellcode mit neutralen Personenkennungen. Lies vor jeder Aufgabe [AGENTS.md](AGENTS.md), dieses Briefing, [README.md](README.md) und [Architektur](docs/architektur.md). Bei Releases zusätzlich [Deployment](docs/deployment.md), [Cloudflare-Einrichtung](docs/cloudflare-einrichtung.md) und [Veröffentlichung und Datenschutz](docs/veroeffentlichung.md) lesen. Konkrete Nutzeranweisungen und anwendbare übergeordnete Regeln beachten.

## Vor der Arbeit

- Mit `git status --short --branch`, `git diff --cached --stat` und `git remote -v` Arbeitskopie, Index und Ziel prüfen. Fremde und eigene ungesicherte Änderungen erhalten.
- Im öffentlichen Repository vor jeder Weiterarbeit den vorgesehenen Branch aktualisieren: Bei sauberer Arbeitskopie `git pull --ff-only` ausführen. Bei lokalen Änderungen, paralleler Arbeit oder divergierter Historie zunächst den Remote-Stand sicher abrufen und vergleichen. Keine Änderungen wegwerfen, keinen Force-Pull durchführen und Konflikte sorgfältig lösen. Wenn sich der aktuelle Stand nicht sicher integrieren lässt, vor Änderungen Rücksprache halten.
- Es gibt zusätzlich eine private Arbeitskopie mit eigener, nicht verwandter Git-Historie und betrieblicher Dokumentation. Zwischen beiden niemals blind `pull`, `merge`, `reset` oder Force-Push ausführen. Neue Änderungen aus dem öffentlichen Repository müssen dort vor weiterer Arbeit gezielt geprüft und übernommen werden. Der letzte abgeglichene Stand ist in der privaten Umgebung separat zu dokumentieren.

## Entwicklung und Qualität

- Umfang klein halten, Entscheidungen und Risiken knapp mitteilen, vorhandene Architektur und Daten erhalten. Dokumentation und `CHANGELOG.md` bei Bedarf zusammen mit dem Code aktualisieren.
- Vor einem Push passende Prüfungen ausführen. Für Codeänderungen sind `npm test` und `npx tsc --noEmit` die Grundlage; bei Oberfläche oder Speicherung zusätzlich `npm run test:browser`. Für einen Release außerdem `npm run build`, gegebenenfalls `npm run test:startup`, und `npm run check:release` nach den Projektregeln ausführen. Dokumentationsänderungen mindestens auf korrekte Links und mit `git diff --check` prüfen. Fehlgeschlagene oder nicht mögliche Prüfungen offen benennen und nicht als bestanden ausgeben.
- Jede abgeschlossene, geprüfte Änderung mit zugehöriger Dokumentation lokal committen. Vorher vorgemerkte Dateien und `git diff --cached --check` prüfen. Version und Lockdatei zum Release synchron halten. Release-Tags nicht verschieben.
- Vor jedem Push das richtige private GitHub-Konto und Ziel prüfen, den versionierten Pre-Push-Hook mit Gitleaks aktivieren und die Änderungen sowie die erreichbare Historie auf Geheimnisse und persönliche Daten prüfen. Bei fehlendem Scanner, Treffer oder fehlgeschlagener Prüfung nicht pushen. Bestehende Remote-Historie nur mit ausdrücklicher Genehmigung überschreiben. Niemals einen Arbeits-GitHub-Account verwenden.

## Produktion und Datenschutz

- Die öffentliche Fassung nutzt neutrale Personenkennungen. Die bestehende produktive Installation kann abweichende Kennungen in Cloudflare-Konfiguration, Datenbank, Daten und bestehenden Clients enthalten. **Den öffentlichen Stand nicht ungeprüft direkt auf die bestehende Installation deployen.** Zuerst Kompatibilität, Datenmigration und Auswirkungen auf bestehende Geräte nachweisen. Bestehende personenbezogene Werte nicht in dieses öffentliche Repository übertragen. Bei ungeklärter Zuordnung vor einer produktiven Änderung anhalten.
- Haushalts- und Gesundheitsdaten, Zugangsdaten, Token, private Konfiguration, Datenbankexports und persönliche Zuordnungen nicht in Git, öffentliche Dokumente, Logs oder Ausgaben schreiben. Tests mit synthetischen Daten ausführen. Git- und Cloudflare-Zugriff über getrennte, möglichst eingeschränkte Zugänge konfigurieren.
- Ein Deployment erfolgt nur auf Auftrag. Es umfasst auch den Push des geprüften aktuellen bereinigten Stands. Vor dem Umschalten bestehende D1-Bindung, Access-Schutz, Secrets, Worker-Handler, Routen und Cron prüfen und erhalten. Migrationen nie blind oder wiederholt auf Produktion anwenden; Sicherung und Wiederherstellung vorher prüfen. Nach dem Deployment tatsächlichen Stand und Zugriffsschutz prüfen. Keine echten Geräte- oder Push-Tests behaupten, die nicht durchgeführt wurden.
- Bei einem sicherheitsrelevanten Problem zuerst anhalten und den Nutzer informieren, sofern es nicht einfach und sicher zu beheben ist.

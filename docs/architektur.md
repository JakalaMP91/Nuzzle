# Architektur von Nuzzle

Die maßgebliche Arbeitskopie liegt im privaten Projektverzeichnis. Änderungen seit dem letzten Release stehen in [CHANGELOG.md](../CHANGELOG.md), der veröffentlichte Stand in [deployment.md](deployment.md).

## Überblick

Die React-Oberfläche nutzt TypeScript und das Next-App-Router-Modell. Vinext und Vite bauen Client und Cloudflare Worker. `app/page.tsx` verbindet die Bereiche mit Navigation, Identität, Benachrichtigungen und Synchronisierung.

- `features/shopping/`, `features/recipes/` und `features/tasks/` kapseln Datenmodelle, Bereichszustand, Aktionen, Dialoge und Ansichten. Querbezüge wie die Übernahme eines Rezepts in die Einkaufsliste laufen über explizite Rückruffunktionen.
- `features/home/`, `features/navigation/` und `features/settings/` enthalten die jeweiligen Ansichten. `features/shared/` bündelt gemeinsame UI-Hilfen, Identität und die Übernahme älterer Datenformate.
- Home leitet Aufgabenstatus und Zähler aus den vorhandenen Daten ab. Die Schnellaktionen öffnen dieselben Editoren wie die Fachansichten. Die Verlaufsvorschau und der vollständige Verlauf verwenden denselben API-Abruf.
- Kaffee und Tagebuch haben getrennte Einstiegskomponenten und Speicherwege. Wiederverwendbare UI-Bausteine liegen in `components/`, Regeln und Dienste in `lib/`. Das gemeinsame Styling liegt in `app/globals.css` und `app/nuzzle-theme.css`.

```text
Browser/PWA ── lokale Daten und Geräteeinstellungen
     │
     ├── Cloudflare Access ── Worker: app/api/* ── D1 (DB)
     │                                  ├── Gemini: Rezeptimport und Tagebuch-KI
     │                                  └── Web-Push-Dienst
     └── Service Worker: public/sw.js      ▲
                         Worker-Cron ───────┘
```

## Lokaler Haushalt

Der Startschutz in `lib/nuzzle-startup.ts` ist ein asynchrones Inline-Modul im HTML. Er ist unabhängig von blockierenden CSS- und JavaScript-Dateien. Die grundlegende Darstellung des Ladebildschirms ist ebenfalls direkt im HTML enthalten. Bei Verbindung erlaubt ein Marker in `sessionStorage` nach 15 Sekunden einen automatischen Neuversuch im Vordergrund. Bleibt das Dokument blockiert, wird es durch eine Wiederholungsanzeige mit eigenem CSS und der App-Version ersetzt. Die Neuversuche rufen das Startdokument über einen einmaligen URL-Parameter ab. Für die Startseite gilt `Cache-Control: private, no-store, must-revalidate`. Sobald die Oberfläche oder die Speicherwiederherstellung bereit ist, entfernt die App den Marker und beendet die Prüfung. Öffnungsparameter aus Benachrichtigungen bleiben bis dahin in der Adresse erhalten.

`lib/household-storage.ts` speichert in IndexedDB unter `nuzzle-household` Daten, lokalen Versionsschlüssel und gemeinsamen Ausgangsstand in einem Datensatz. Bei der Übernahme eines anderen Stands kann dieselbe Transaktion eine Sicherung in `backups` anlegen. Der Versionsvergleich innerhalb der Schreibtransaktion schützt vor veralteten Tabs. BroadcastChannel und Fokuswechsel stoßen die Prüfung auf Änderungen an.

Beim ersten Start werden `nest-local-v1` und `nest-sync-v1` eingelesen. Der Marker `nest-household-idb-v1` schützt nach Verlust der Datenbank vor der automatischen Wiederverwendung einer veralteten Kopie. Bestehende Altdaten werden nicht überschrieben. Fehlt bei erkennbarer früherer Nutzung der gültige Haushalt, zeigt `components/household-recovery.tsx` Wiederherstellungsoptionen. Ein vollständig gelöschter Browser ist von einer Erstinstallation nicht unterscheidbar. Beispieldaten starten dann ohne gemeinsamen Ausgangsstand.

`lib/household-ui.ts` übernimmt Ansicht, Filter und Lesestatus separat in `nest-ui-v1`. Fehler beim Schreiben dieses Schlüssels betreffen ausschließlich die Einstellungen. Die Haushalts-Sicherung umfasst Einkauf, Aufgaben und Rezepte einschließlich ihrer Bilder. Kaffee und Tagebuch sind getrennt.

## Gemeinsame Daten und Konflikte

Das Ernährungstagebuch nutzt einen separaten API-Endpunkt und die D1-Migration `0007_diary.sql`. Die Tabellen `diary_entry`, `diary_sharing` und `diary_push_event` liegen außerhalb des Haushalts-Syncs. Die Migration wurde am 02.12.2026 auf Produktion angewendet. Der Push-Worker ruft die Tagebuch-Erinnerungen über den bestehenden Cron auf.

Die Tagebuch-API verwendet die gemeinsame Zuordnung in `NEST_COMMENT_AUTHORS` für die durch Cloudflare Access verifizierte Adresse. Mehrere ausdrücklich zugeordnete Adressen können dasselbe persönliche Tagebuch öffnen. Im Abweichungsablauf speichert die App zuerst die Basis und öffnet anschließend den verknüpften Entwurf. Die Gruppen-ID erlaubt auch das spätere Ergänzen einer eigenen Mahlzeit. Die API prüft beim Schreiben die Freigabe und Revision und bestätigt bei identischer Wiederholung einen bereits erfolgten Schreibvorgang. Gelöschte Inhalte werden aus der Datenbankzeile entfernt. Die kurze Rücknahme hält die Daten im Arbeitsspeicher der Seite.

Die KI-Route verwendet den vorhandenen `GEMINI_API_KEY`. Bei der Musteranalyse liest sie die aktuellen eigenen Einträge und prüft Auswahl und Revisionen vor der Übertragung. Der Tagebuch-Cron nutzt die bestehende Push-Infrastruktur. Medikamentenerinnerungen nennen fällige Medikamente. Sonstige Tagebuch- und Symptomerinnerungen verwenden neutrale Texte. Die Versandtests verwenden lokale Datenbanken und simulierte Empfänger.

Die gemeinsame Fotobeschreibung gilt für die gesamte KI-Anfrage. Kategorien und optionaler Freitext sind dem jeweiligen Bild zugeordnet. Medikamentenvorlagen ohne festen Zeitpunkt werden wie die übrigen Vorlagen im Tagebuchprofil gespeichert und stehen zur manuellen Einnahmeerfassung bereit. Einzelne Mahlzeiten für die andere Person nutzen dieselbe serverseitige Schreibfreigabe wie gemeinsame Mahlzeiten.

Zutaten können Menge, Einheit und Beschreibung separat speichern. Der Editor und der Export lesen auch ältere Freitextmengen und Bereiche. Die Fotoerfassung bereitet bis zu vier Ausschnitte im Browser vor. Sie überträgt die Ausschnitte erst beim Auswerten zusammen mit den jeweiligen Beschreibungen in einer Gemini-Anfrage. Datumseinträge für Symptome verwenden intern Mitternacht mit einer separaten Kennzeichnung. Anzeige, Export und KI behandeln sie als Datum ohne Uhrzeit. Die Auswertung zählt sichtbare Einträge und verwendet die eingegebene Symptomdauer oder ein bekanntes Zeitintervall.

Die additive Migration `0008_diary_partner_intakes.sql` ergänzt die Schreibfreigabe für Einnahmen und einen Index für Mahlzeiten-Gruppen. Sie wurde am 02.12.2026 produktiv angewendet. Das Speichern beider Mahlzeiten und der zugeordneten Einnahmen erfolgt atomar. Die API prüft für jede Zeile Person, Kategorie, Freigabe und Zugehörigkeit zur Mahlzeit. Bei erlaubtem Eintragen von Einnahmen liefert sie dem Partner die auswählbaren Medikamentenvorlagen. Das übrige Profil, Erinnerungseinstellungen und nicht zum Lesen freigegebene Einträge bleiben privat.

`0012_diary_partner_symptoms.sql` ergänzt die separat widerrufbare Schreibfreigabe für Symptome mit Standardwert 0. Der Schreibvorgang prüft die Freigabe und Revision je Person. Zwei neue gleichzeitige Symptom- oder Einnahmeeinträge für beide Personen werden atomar geschrieben. Bei identischer Wiederholung wird ein schon gespeicherter Eintrag bestätigt. Das Speichern für die andere Person setzt die jeweilige Schreibfreigabe voraus. Die Lesefreigabe bleibt separat.

Mahlzeiten speichern den Portionsbruchteil als `portionFraction` oder einen eigenen Zahlenfaktor als `portionMultiplier` in den vorhandenen Eintragsdaten. Zutatenmengen und Nährwertschätzungen bleiben auf Basis der gesamten erfassten Mahlzeit gespeichert. Editor, Export und KI-Musteranalyse berechnen die tatsächlich verzehrten Mengen daraus. Alte Freitextportionen bleiben als Hinweis erhalten.

Die Nährwertaktualisierung übermittelt die aktuelle Zutatenliste mit ihren Ausgangsmengen an Gemini und übernimmt die Schätzung in den Mahlzeitenentwurf. Änderungen am Portionsfaktor beeinflussen die Anzeige. Eine geänderte Zutatenliste kennzeichnet eine vorhandene Schätzung bis zur Aktualisierung als veraltet.

Die Mahlzeitenkopie verwendet eine Vorlage aus den lebensmittelbezogenen Feldern und startet mit einer eigenen Eintrags-ID. Dieselbe Vorlage speichert Nuzzle als Favorit im persönlichen Tagebuchprofil. Termin, Gruppenzuordnung, persönliche Notiz und Medikamenteneinnahmen werden getrennt erfasst.

Neue Entwürfe aus dem Tagebuch-Menü verwenden das verifizierte eigene Konto und einen aktuellen Zeitstempel in Europe/Berlin. Ausfälle und Kopfschmerzangaben werden als optionale Daten des Symptomeintrags validiert und exportiert. Bei Akutmedikamenten speichert das Tagebuch den gewählten Vorlagennamen und die eingegebenen Angaben im Symptom. Dadurch bleiben sie auch nach einer Änderung der Vorlage lesbar. Für das Speichern gelten die bestehenden Tagebuchregeln. Die Anpassung verwendet das vorhandene JSON-Feld in D1.

Die additive Migration `0010_diary_stool.sql` legt eine eigene Tabelle für Stuhlgang an. Die Tagebuch-API fügt die Einträge zum Verlauf hinzu und prüft beim Schreiben Eigentümer und Revision. Partner benötigen die ausdrückliche Lesefreigabe für Stuhlgang. Frühere Bristol-Felder bleiben bei den gespeicherten Symptomen für den Export erhalten.

Manuell gewählte Symptomfarben sind nach normalisiertem Symptomnamen im persönlichen Profil hinterlegt. Bei sichtbaren Symptomeinträgen liefert die API nur die Farbe des jeweiligen Eintrags mit. Ohne eigene Auswahl bestimmt die Oberfläche den Farbton stabil aus Person und Symptomname. Der Cron fasst Medikamentenerinnerungen und aktivierte Mahlzeitenvorlagen mit gleichem Fälligkeitszeitpunkt je Person zusammen. Die bestehenden Versandkennungen verhindern doppelte Zustellung je Gerät. Der Service Worker übernimmt die Liste vollständig. Sehr große Listen werden an Namensgrenzen auf mehrere Push-Nachrichten verteilt.

Persönliche Regeln für andauernde Symptome liegen optional im Profil-JSON unter `symptomReminders`. Ohne gespeicherte Regeln gelten beide Standarderinnerungen. `ongoingSince` erfasst bei neuen Markierungen den Zeitpunkt. Bei Symptomen ohne Startuhrzeit beginnt die Dauer mit dieser Markierung. Bei protokolliertem Beginn zählt die Dauer ab der erfassten Zeit. Der Cron prüft aktuelle Symptom- und Profilrevisionen vor der Zustellung. Die Benachrichtigung nennt keine Symptome und verlinkt auf den Eintrag im eigenen Tagebuch.

Das Zyklus-Tracking nutzt `/api/diary-cycle` und die separaten D1-Tabellen `diary_cycle_settings` und `diary_cycle_entry`. Die additive Migration `0009_diary_cycle.sql` legt diese an. Die API weist Anfragen dem verifizierten Konto zu und prüft beim Schreiben Ursprung und Revision. Ohne Aktivierung liefert sie keine Zykluseinträge. Die getrennte Speicherung hält Zyklusdaten von Partnerfreigaben, dem Haushalts-Sync, dem normalen Tagebuchexport und Gemini fern. Der individuelle Zyklusbericht entsteht erst nach Auswahl im Browser.

`0011_diary_cycle_days.sql` wandelt frühere Zeiträume in Einzeltage um. Die gespeicherte Stärke gilt für den bisherigen Zeitraum. Beschwerden, Notiz und die ursprüngliche ID bleiben am ersten Tag. Der Kalender berechnet zusammenhängende Blutungstage, einzelne Lücken und Prognosen im Browser. Vermutete und prognostizierte Tage werden weder gespeichert noch exportiert.

Die allgemeinen Einstellungen laden das persönliche Tagebuchprofil und die Zyklus-Einstellungen, wenn der Bereich **Tagebuch** geöffnet ist. Der Kurzweg aus dem Tagebuch führt in denselben Bereich. Das optionale Profilfeld `hiddenDiaryKinds` enthält die ausgeblendeten Erfassungsarten. Ältere Profile zeigen alle Arten an. Das Tagebuch filtert Menü, Kalender, Verlauf, Einträge, Auswertungsdaten und Export anhand dieser Auswahl. Speicherung und Zugriffsfreigaben der Einträge bleiben unabhängig.

Der Monatskalender zeichnet immer dieselbe Tageskachel. Der optionale Zyklusbalken ist eine zweite Zeile im selben Rasterfeld. Eine horizontale Touch-Geste verwendet dieselbe Monatsnavigation wie die Pfeiltasten. Die Tagesauswahl bleibt erhalten, vertikale Gesten können die Seite scrollen, und eine erkannte Wischgeste löst keinen Tages- oder Zyklusknopf aus. Auswertung, Einträge und Zyklusübersicht nutzen die Navigation der Tagebuch-Seitenfenster, während Filter und Datum im Kalender erhalten bleiben.

Tagebuch- und Zykluseditor vergleichen einen offenen Entwurf mit der aktuell geladenen Revision desselben Eintrags. Bei Wahl des Entwurfs nutzt das Speichern die angezeigte Revision. Die API prüft weiterhin Revision, Eigentümer und Freigaben.

Die Zyklusnummern werden aus erfassten Menstruationsbeginnen abgeleitet und für Kalendertage bis heute berechnet. Der Zyklusbalken ist eine eigene Schaltfläche für den Zykluseditor. Der eindeutige Index aus `0013_diary_activity_and_cycle_day.sql` verhindert einen zweiten Zykluseintrag je Person und Datum auch bei parallelen Schreibzugriffen. Tagebuch- und Zyklus-API prüfen das aktuelle Berliner Datum beim Speichern.

Sport und medizinische Behandlungen liegen in der additiven Tabelle `diary_activity_entry`. Die Tagebuch-API prüft Eigentümer und Revision und berücksichtigt die jeweilige Lesefreigabe für Verlauf und Export. Persönliche Vorlagen liegen im Profil. Die neuen Einträge sind Teil des Tagebuchs.

Kaffee nutzt einen eigenen Datensatz in `coffee_collection` und eine eigene Revision. `app/api/coffee/` prüft Anmeldung, Ursprung und Revision. Das schützt ältere Clients, deren Haushaltsformat keine Kaffee-Felder kennt. Fotos nutzen den bestehenden Bild-Endpunkt. Die Kaffee-Ansicht nutzt Kacheln und separate Detail- und Editoransichten; Sicherung und Kaffee-Synchronisierungsstatus erscheinen in den Einstellungen. Der Kontostatus berücksichtigt auch Fehler der Kaffee-Synchronisierung. `components/coffee-area.tsx` speichert Entwurf und Ausgangsstand gemeinsam in IndexedDB. `lib/coffee-merge.ts` führt Kaffeeobjekte anhand ihrer IDs zusammen und zeigt bei alten Entwürfen ohne Ausgangsstand abweichende Einträge einzeln zur Auswahl an. Vor der Bestätigung wird die Kaffeesammlung neu abgerufen und der bisherige Entwurf in derselben IndexedDB-Transaktion gesichert. Der separate JSON-Export enthält die Kaffeedaten. Die additive Migration `0005_coffee.sql` wurde am 16.11.2026 auf Produktion angewendet und darf nicht erneut angewendet werden.

`lib/household-data.ts` definiert und validiert den gemeinsamen Datensatz. `lib/use-household-sync.ts` verwaltet Verbindung, Revision, lokalen gemeinsamen Ausgangsstand, verzögertes Speichern und Abruf. `lib/household-service.ts` und `app/api/household/route.ts` bedienen die API. D1 speichert den Haushaltsdatensatz mit Revision; konkurrierende Schreibzugriffe werden erkannt. `lib/household-merge.ts` verwendet die Drei-Wege-Zusammenführung aus `lib/sync-merge.ts`. Stabile IDs trennen Änderungen an Einkaufsobjekten, Rezepten und Aufgaben. Bei Aufgaben bleiben unabhängig geänderte Felder erhalten. Die Konfliktansicht zeigt die verbleibenden Stände je Objekt. Für Reihenfolgen, kollidierende Gruppenschlüssel und fehlende Aufgabenbereiche prüft sie die betroffene Gruppe. Der Hook lädt vor der Entscheidung die Revision erneut, legt eine lokale Sicherung an und speichert über die bestehende Revisionsprüfung. Bei zwischenzeitlichen Änderungen wird die Auswahl neu berechnet. Der technische Protokollexport enthält weiterhin nur Metadaten. Beim offenen Editor wird das Übernehmen fremder Haushaltsdaten ausgesetzt.

Rezept- und Aufgabenbilder werden über `app/api/household-image/` und `lib/household-images.ts` separat in D1 gespeichert. Der gemeinsame Datensatz ohne Bilder ist auf 1,5 MB begrenzt. Bestehende Browserdaten und alte Datenstrukturen müssen bei Änderungen kompatibel bleiben. Nicht mehr verwendete Bilddaten werden derzeit nicht automatisch entfernt. Technische Sync-Ereignisse bleiben im Browser und können in den Einstellungen heruntergeladen werden.

## Home Assistant (in Arbeit)

`GET /api/home-assistant/states` prüft Access und liest ausdrücklich erlaubte Zustände einzeln über `HA_VPC`. Lese- und Schreibzugriff erfordern einen mit `HA_URL` übereinstimmenden `HA_TRUSTED_ORIGIN`. Die vorbereitete Route `POST /api/home-assistant/control` prüft App-Ursprung, Access-Identität und private Freigabelisten und erlaubt ausschließlich explizites Ein, Aus und Helligkeit für `light.*`. Erfolg erfordert eine passende erneute Zustandsabfrage; Fehler schließen einen bereits ausgeführten Befehl nicht aus. VPC allein garantiert keine Zielisolation; Endpunkt und Transport vor Aktivierung separat absichern. Ohne vollständige Konfiguration bleiben die Routen geschlossen. Der Bereich `features/dashboard3d` zeigt ein lokal gewähltes GLB und liest Zustände bei sichtbarer Ansicht regelmäßig. Ausdrücklich platzierte Lampen-Zuordnungen werden revisionsgebunden in IndexedDB gespeichert und beim Modellwechsel transaktional entfernt. Nach einem unbestätigten Befehl bleibt die browserlokale Sperre nach einer erneuten Abfrage bestehen; erst eine ausdrückliche Risiko-Bestätigung kann sie aufheben. Web Locks koordinieren Tabs desselben Browserprofils, nicht andere Geräte. Verdeckung und Kollision blenden Markierungen aus; offline bleiben sie ohne ausführbare Steuerung als unbekannt sichtbar. Höchstens vier Punktlichter visualisieren Ein-Zustände näherungsweise. Three.js wird bei Modellauswahl dynamisch geladen; externe Modellressourcen werden abgewiesen. Einzelheiten und Grenzen stehen in der README.

Modell- und Zuordnungsschreibvorgänge verwenden denselben exklusiven, browserlokalen Web Lock wie die Prüfung der Modellrevision und Lampenposition bis zur Fetch-Übergabe. Konkurrenz oder fehlende Web Locks werden geschlossen abgewiesen; die Antwort wird außerhalb dieser Sperre abgewartet. Die Befehlswarnung einschließlich Risiko-Bestätigung bleibt auch ohne Modell erreichbar.

## Identität, Import und Push

Cloudflare Access schützt den Worker. `lib/household-auth.ts` prüft zusätzlich das signierte Access-Token und den zugelassenen Nutzer für geschützte APIs. Die Benutzerzuordnung liegt in `lib/household-identity.ts`. Access-Einstellungen und erlaubte Konten nicht aus dem Code ableiten oder verändern, ohne die bestehende Konfiguration zu prüfen.

`app/api/recipe-import/route.ts` verarbeitet Rezepttext, Links und Dateien mit Gemini. Die Extraktion und Nachbearbeitung liegen in `lib/recipe-*`. Der Aufruf erfolgt erst nach Nutzeraktion. Der Schlüssel liegt lokal in `.env.local` oder produktiv als Worker-Secret.

`public/sw.js` empfängt Push und behandelt Benachrichtigungsklicks; er ist kein Offline-Cache. `lib/use-push-notifications.ts`, `app/api/push/route.ts` und `lib/push-*` verwalten Anmeldung und Versand. Der Worker-Scheduler meldet neue Kommentare aus aktualisierten App-Versionen an die Geräte des jeweils anderen Kontos und neue Aufgaben des anderen Kontos an relevante Empfänger, prüft Aufgabentermine und, falls pro Gerät aktiviert, Einkaufsereignisse regelmäßig. Ein explizites `createdAt` verhindert nachträgliche Neumeldungen alter Aufgaben. Geräteeinstellungen liegen in `push_subscription`. Einkaufsmeldungen werden aus noch vorhandenen Einträgen und der Einkaufshistorie mit Karenzzeit abgeleitet. Die gerätebezogene Push-Diagnose erfasst technische Kategorien und Statuscodes lokal sowie im bestehenden Versandprotokoll; der Export filtert Endpunkte, Aufgaben-IDs und Inhalte. Eine technische Prüfsumme verknüpft Versand und Geräteereignisse. Details und Grenzen stehen in `push-benachrichtigungen.md`.

## Datenbank und Betrieb

Das Drizzle-Schema liegt in `db/schema.ts`, SQL-Migrationen in `drizzle/`. Die Push-Migration ergänzt eigene Tabellen. Den tatsächlichen Migrationsstand vor Datenbankänderungen prüfen und eine Sicherung einplanen. `public/manifest.webmanifest` und die Nuzzle-Icons definieren die installierbare PWA. Der Browser entscheidet über Aktualisierung und Anzeige des Icons.

Zuletzt verwendete Einkaufsvorschläge speichern bei Abschluss `lastPurchasedAt`; ältere Zeitstempel-IDs dienen als Fallback. `lib/shopping-recent.ts` gruppiert nach Berliner Kalendertagen, unbekannte Daten bleiben gesondert. Weitere Regeln zu Mengen, Sortierung, Einkauf und Benutzeroberfläche stehen in der README. Die Deployment-Anleitung beschreibt den Produktionsaufbau, Bindungen und Prüfung.

Die erweiterte Push-Diagnose verknüpft neue Versandversuche und Geräteereignisse über eine technische Prüfsumme aus Geräte-Endpunkt, Ereignisschlüssel und Versandzeit. Bei Anzeigefehlern erfasst sie eine begrenzte Fehlerklasse, Kategorie, den Berechtigungsstatus und die Version des Service Workers. Freitext der Fehlermeldung und Nachrichteninhalte werden nicht gespeichert. Bei erneutem Versand bleibt serverseitig nur der letzte Versuch erhalten. Ältere Push-Nachrichten enthalten keine solche Kennung. Eine Fehlerursache ist nicht in jedem Fall aus der Browserklasse erkennbar.

## Aufgabenaktionen und Wiederholungen

`lib/task-completion.ts` berechnet wiederkehrende Termine für Oberfläche und Push-Aktion gemeinsam. Unteraufgaben und Wiederholung sind optionale Felder der Haushaltsaufgabe und bleiben mit älteren Datensätzen kompatibel. Der Service Worker sendet Aktionen authentifiziert an die Push-API. Die Erledigung aktualisiert die Haushaltsrevision mit optimistischer Sperre; eine veraltete Benachrichtigung kann keinen späteren Durchlauf erledigen. Die Tabelle `task_snooze` hält gerätebezogene Schlummertermine, die vom bestehenden Cron versendet werden. Die Migration `0006_task_snooze.sql` wurde am 18.11.2026 auf Produktion angewendet.

## Erweiterte Aufgabenübersichten

`recurrence.total` begrenzt optional die Gesamtzahl der Durchläufe; `recurrence.completed` zählt Erledigungen. Ohne Gesamtzahl bleibt die Reihe unbegrenzt. Die gemeinsame Abschlussfunktion gilt für Oberfläche und Push-Aktionen. Der letzte Durchlauf wird mit unverändertem Termin archiviert. Board und Termine verwenden `TaskActivity` für Kommentar-, Bild-, Checklisten- und Wiederholungsmarker. Keine Datenbankmigration erforderlich. Seit Version 0.10.0 veröffentlicht.

Die Übersichten verwenden kompakte Karten mit vollständigen Titeln und einzeiligen Beschreibungsvorschauen. Die Terminansicht verteilt Metadaten auf breiten Bildschirmen auf zwei Spalten und stellt sie auf schmalen Bildschirmen untereinander dar.

## Aufgabenverbesserungen ab 0.11.0

Seit Version 0.11.0 veröffentlicht. `remindUndated` aktiviert tägliche Erinnerungen ohne Fälligkeit. `taskNotificationAt` berechnet dafür den aktuellen Berliner Tag mit der Zeit des empfangenden Geräts; `reminderForDevice` und die bestehenden Versand-Leases verhindern Mehrfachversand je Tag. Das zusätzliche optionale JSON-Feld braucht keine Migration. Die Fälligkeitsanzeige verwendet weiterhin ausschließlich `dueDate`/`dueTime`. Der aktuelle Aufgabenstand und eine deaktivierte Erinnerung machen alte Aktionen ungültig.

In Version 0.11.0 akzeptierte die Push-API für `task-snooze` 15, 60 oder 1440 Minuten, bei älteren Clients ohne Auswahl 15 Minuten. Der damalige Service Worker zeigte abhängig von `Notification.maxActions` bis zu drei Zeiten oder eine zweistufige Auswahl mit maximal zwei Knöpfen. Seit 0.12.0 gilt die unten beschriebene direkte Schlummeraktion. Noch ausstehende Schlummertermine und bereits in derselben Erinnerungsphase zugestellte Schlummermeldungen unterdrücken parallele reguläre Erinnerungen.

Icon und Statusleisten-Badge sind als PNG-Data-URLs in `public/sw.js` eingebettet. Bei Änderungen der beiden Original-PNGs müssen auch die eingebetteten Daten aktualisiert werden. Es wird kein Netzwerkabruf durch die Notification-API benötigt. Die eigentliche Darstellung sowie Gruppierung bestimmt weiterhin der Browser beziehungsweise Android. Der Service Worker bleibt ohne Offline-Cache und ohne Request-Interception.

Aufgabenkarten nutzen natives Scrollen. Touch-Drag beginnt ausschließlich am Griff mit `touch-action: none`; die Karte selbst erlaubt native Gesten. Maus-Drag, automatische Randbewegung und die vorhandenen Tastenkürzel bleiben bestehen. Kalenderzeilen enthalten getrennte Geschwisterknöpfe für Details und Abschluss, keine verschachtelten Knöpfe. `TaskActivity` lässt leere Zähler und vollständig leere Schnellinfozeilen weg. Die Farbe der Neu-Marker kommt aus einer gemeinsamen CSS-Variable mit der bisherigen Rezeptmarkerfarbe.

## Aufgabenbearbeitung ab 0.12.0

Seit Version 0.12.0 veröffentlicht. `Recurrence.unit` unterstützt zusätzlich `months`; Oberfläche und Push-Abschluss verwenden dieselbe Berechnung ab Berliner Erledigungsdatum. Ein im Zielmonat fehlender Kalendertag wird auf den letzten Tag begrenzt, eine ausfallende Uhrzeit weiterhin auf die erste existierende Minute verschoben. Die vorhandenen Felder und Daten bleiben kompatibel; keine Migration erforderlich.

Unteraufgaben behalten beim Bearbeiten stabile IDs und ihren Hakenstatus. Der bestehende Entwurfsvergleich erkennt geänderte Texte. Beim Speichern werden Texte getrimmt und leere Unteraufgaben abgewiesen. Entfernen des Datums entfernt auch die Uhrzeit. Die eigene Person kommt aus der geprüften Kommentaridentität; ohne Identität bleibt die bisherige Reihenfolge. `TaskAssignee` stellt dieselben Personenfarben für Board und Termine bereit. Die Detailauswahlen und Zeilenhöhen werden über begrenzte CSS-Klassen angepasst; Drag-Griff, native Scrollgesten und bestehende Bereichsreihenfolge bleiben erhalten.

## Schlummern ab 0.12.0

Seit Version 0.12.0 veröffentlicht. `task-snooze` plant serverseitig den nächsten Berliner Kalendertag nach Klick. `nextTaskSnoozeAt` verwendet vorrangig die Aufgaben-Uhrzeit und sonst `push_subscription.reminder_time` des jeweiligen Geräts. Der Abstand beträgt daher nicht pauschal 24 Stunden; Monats-/Jahresgrenzen und Zeitumstellungen werden berücksichtigt. Eine nicht existierende Uhrzeit wird auf die erste vorhandene Minute vorgerückt. Alte Minutenangaben werden ignoriert, damit ältere Service Worker dieselbe Regel verwenden. `public/sw.js` zeigt keine Auswahlnachricht mehr und sendet unmittelbar die authentifizierte Schlummeraktion. Alte Aktionsnamen aus noch angezeigten Auswahlmeldungen werden ebenfalls direkt als Schlummern bis zum nächsten Tag behandelt. Die bisherigen Sperren gegen parallele reguläre Erinnerungen bleiben erhalten. Kein neues Tabellenfeld und keine Migration erforderlich.

## Änderungsverlauf ab 0.26.0

`household_activity` enthält pro bestätigter Revision, Bereich und Aktion eine Anzahl und bis zu vier Namen. Haushaltsdaten, Kaffee und die Push-Aktion zum Erledigen einer Aufgabe erzeugen den Verlauf in derselben D1-Transaktion wie die Inhaltsänderung. Der Eintrag ist an die vorherige Revision gebunden, damit Wiederholungen und Konflikte keine doppelten Einträge erzeugen. Die authentifizierte Lese-API summiert pro Berliner Kalendertag und Aktion und lädt jeweils sieben Tage mit Aktivität. Tagebuchdaten werden dabei nie gelesen.

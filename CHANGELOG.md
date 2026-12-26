# Änderungen

## 0.42.0

Am 26.12.2026 veröffentlicht.

- Ein Tipp auf ein Gerät im 3D-Modell öffnet seine Steuerung: beim Saugroboter das Robotermenü, bei allen anderen Geräten den Raum mit der passenden Karte im Blick. Beim Aufklappen von Optionen scrollt das Menü zu den Inhalten. Die Starttaste für einen gezeichneten Bereich bleibt immer sichtbar.
- Räume zeigen immer in dieselbe Richtung, die Seite des Wohnungseingangs liegt oben. Wer in einem Raum herauszoomt und loslässt, landet wieder in der Gesamtansicht.
- Musik von einem anderen Lautsprecher holt jetzt eine beschriftete Taste. Das geht auch mit Musik, die außerhalb von Music Assistant gestartet wurde: Dann läuft der Titel an derselben Stelle weiter und danach folgt ähnliche Musik. Die ursprüngliche Warteschlange ist in diesem Fall nicht übertragbar.
- Beim Saugroboter steht die gereinigte Fläche im Vordergrund. Der Prozentwert ist eine Schätzung des Roboters, die springt und nicht den Anteil des Raums angibt. Er steht nur noch als solche im Robotermenü.
- Die Gesamtansicht zeigt oben links das aktuelle Wetter aus Home Assistant, sobald eine Wetter-Entität freigegeben ist.

## 0.41.0

Am 26.12.2026 veröffentlicht.

- Der Saugroboter wird auf der Ebene der ganzen Wohnung gesteuert: als eigene Kachel neben den Räumen, mit Kurzstatus und Pause. Antippen öffnet Plan, Start, Bereich und Optionen. Räume lassen sich dort auch direkt im 3D-Modell auswählen. Die Kachel in jedem Raum trägt den Namen des Roboters aus dem Modell.
- Alle Geräte zeigen denselben Reinigungsplan. Der laufende Auftrag ist als gefüllter Rahmen auf dem Boden zu sehen, je nach Auswahl um Räume, um den gezeichneten Bereich oder um die ganze Wohnung. Wartende Aufträge sind nur umrandet und in den Raumschildern nummeriert.
- Aufträge, die in der Roborock-App oder am Gerät gestartet werden, liefern keinen Plan. Dann bleibt es beim Status des Roboters.
- Spülmaschinen erscheinen wie Waschmaschine und Trockner mit eigenem Symbol.

## 0.40.0

Am 25.12.2026 veröffentlicht.

- Der Saugroboter wird schneller verfolgt. An der Station lernt die App seine Lage jetzt auch dann, wenn er auf der Karte nicht oder versetzt eingezeichnet ist, und versucht es nach einem Fehler erneut. Die Position kommt alle drei Sekunden, die Figur gleitet kürzer nach.
- Die 3D-Ansicht liest alle Gerätezustände etwa alle vier Sekunden, bisher waren es 15. Eine einzelne ausgefallene Abfrage blendet die Geräte nicht mehr aus.
- Lautsprecher ohne laufende Musik zeigen ein kleines Symbol, wenn woanders Musik aus Music Assistant läuft. Antippen holt sie samt Warteschlange auf diesen Lautsprecher, der andere stoppt.
- Nach einem einzelnen Titel spielt ähnliche Musik weiter. Ein Titel aus einer Playlist oder einem Album setzt diese Liste ab dort fort.

## 0.39.0

Am 25.12.2026 veröffentlicht.

- Die Karte des Saugroboters wird angenommen. Home Assistant kennzeichnet das PNG als JPEG, deshalb wies Nuzzle sie bisher ab. Jetzt zählt der Inhalt der Datei.
- Kompaktere Kacheln in den Räumen: Lampen in zwei Spalten, Raumreinigung in einer Zeile, Kaffeeprofil und Start nebeneinander. Reinigungsart, Einstellungen und Routinen des Roboters stehen hinter „Optionen“.
- Auf dem Handy lässt sich der Bedienbereich am Balken oben größer oder kleiner ziehen. Antippen wechselt zwischen groß und Standardgröße. Das Gerät merkt sich die Größe.

## 0.38.0

Am 25.12.2026 veröffentlicht.

- Der Saugroboter wird bei geöffneter 3D-Ansicht alle vier Sekunden nach seiner Position gefragt. Die Figur folgt dem Gerät damit deutlich dichter als über die Karte, die nur etwa alle 30 Sekunden neu kommt. Voraussetzung ist, dass die App den Roboter einmal an seiner Station gesehen hat. Bei Störungen fällt die Anzeige auf die Karte zurück.
- Neue Rolle `mode` in `HA_VACUUM` für die Auswahl der Reinigungsart. Damit gibt es „Je Raum“: Der Roboter reinigt mit den Einstellungen, die in der Roborock-App für jeden Raum hinterlegt sind.

## 0.37.0

Am 25.12.2026 veröffentlicht.

- Warteschlange für den Saugroboter: weitere Räume oder die ganze Wohnung anhängen. Der Worker startet sie nacheinander, auch bei geschlossener App. Moppwaschen und Zwischenladen zählen nicht als fertig. Bei einer Störung oder nach „Beenden“ in Nuzzle hält sie an.
- Braucht die Migration `drizzle/0016_robot_queue.sql` und die Rolle `running` in `HA_VACUUM`; ohne beides wird sie nicht angeboten.
- Das Zeichen des Saugroboters bleibt an der Ladestation, durch die Wohnung fährt nur der Roboter selbst.

## 0.36.0

Am 25.12.2026 veröffentlicht.

- Saugroboter in der 3D-Ansicht: Zustand, Akku, Fortschritt und Störungen, Pause, Station, Suchen, Saugkraft, Wasser und Routinen aus der Roborock-App.
- In jedem Raum lässt sich die Reinigung dieses Raums starten, wahlweise saugen, wischen oder beides.
- Einen Bereich auf dem Boden aufziehen und nur diesen reinigen lassen.
- Der Roboter fährt als 3D-Figur durch das Modell und zieht seinen Weg hinter sich her. Position und Weg liest Nuzzle aus dem Kartenbild von Home Assistant. Neue Karten kommen etwa alle 30 Sekunden, die Bewegung dazwischen ist geglättet und läuft dem Gerät um etwa diese Zeit nach.
- Neue optionale Einstellung `HA_VACUUM`. Ohne sie bleibt der Roboter ausgeblendet oder als nicht verfügbar gekennzeichnet; er braucht außerdem einen Platz im 3D-Modell.
- `HA_CONTROL_USERS=household` gibt die Steuerung für alle Personen frei, die Nuzzle über `NEST_COMMENT_AUTHORS` kennt. Eine zweite Adressliste entfällt damit.

## 0.35.0

Am 25.12.2026 veröffentlicht.

- Unter „Einstellungen → KI-Modelle“ wählt jede Person je KI-Funktion zwischen Savant 1.5 und Gemini. Voreingestellt ist Savant.
- Mit Savant schreibt Whisper bei Cloudflare Sprachaufnahmen zuerst auf Deutsch mit. Für Gemini lässt sich das bei den Mahlzeiten einschalten.
- Links, die Nuzzle nicht selbst lesen kann, wertet weiterhin Gemini aus.
- Für Savant ist das Secret `SUBQ_API_KEY` nötig. Fehlt es, antwortet Gemini.

## 0.34.1

Am 25.12.2026 veröffentlicht.

- Musik wartet länger auf Titellisten und den Start großer Playlists und zeigt an, wenn Spotify langsam antwortet.
- Trennt Music Assistant die Konten nicht, erscheinen Einträge ohne doppelte Kennzeichnung und mit einem Hinweis.

## 0.34.0

Am 25.12.2026 veröffentlicht.

- Musikbereich für Music Assistant: Suche nach Titeln, Interpreten, Alben und Playlists, Mediathek mit Covern, Wiedergabe der Reihe nach oder zufällig. Ordner von Home Assistant wie Kamera oder Sprachausgabe erscheinen nicht mehr.
- Mehrere Personen mit eigenem Musikkonto: eigene Einträge stehen oben, die der anderen sind farbig gekennzeichnet. Neue optionale Einstellungen `HA_MUSIC_ASSISTANT` und `HA_MUSIC_USERS`.
- Musik in der Gesamtansicht steuern: Start, Pause, vor, zurück und Lautstärke. Pausierte Musik bleibt dort stehen.
- „Gute Nacht“: ein Mond neben der Lampenzahl schaltet alle eingeschalteten Lampen aus.

## 0.33.0

Am 25.12.2026 veröffentlicht.

- Kaffeemaschine mit GaggiMate im 3D-Zuhause bedienen: ein und Standby, Espresso, Heißwasser, Milchschaum (Dampf aufheizen) und Extraktionsprofil. Espresso und Heißwasser starten erst nach Rückfrage, Stopp wirkt sofort.
- Neue Freigabeliste `HA_CONTROL_COFFEE`. Vor einem Start prüft der Server, ob Modus und Profil noch der Anzeige entsprechen. Mahlen, Spülen und Wartungsprofile sind nicht bedienbar.
- Musikauswahl für Music Assistant: Playlists zuerst, deutsche Kategorien, Listen bis 500 Einträge und mehr Geduld beim Start.
- Die 3D-Ansicht füllt den Bildschirm genau aus und lässt sich nicht mehr nach unten aus dem Bild scrollen.

## 0.32.0

Am 25.12.2026 veröffentlicht.

- Lautsprecher im 3D-Zuhause: laufender Titel mit Cover, Wiedergabe, Pause, Titelsprung, Lautstärke und Auswahl der in Home Assistant angebotenen Musik. Läuft Musik, steht sie mit Pausetaste auch in der Übersicht.
- Neue Freigabeliste `HA_CONTROL_MEDIA`: Nur dort genannte `media_player.*` lassen sich bedienen. Freie Webadressen werden abgewiesen, Cover liefert Nuzzle selbst aus.
- Die Kaffeemaschine zeigt das gewählte Profil sowie Dampf, Heißwasser und Mahlen; Standby kommt aus dem gemeldeten Modus.

## 0.31.0

Am 25.12.2026 veröffentlicht.

- Waschmaschine, Trockner und Kaffeemaschine erscheinen im 3D-Zuhause, nur zur Anzeige: Zustand, Phase, Restzeit und Fortschritt (WashData) sowie Aufheizen, Ist- und Solltemperatur (GaggiMate). Laufende Geräte stehen auch in der Übersicht.
- Die Raumansicht zeigt Temperatur und Luftfeuchtigkeit, wenn das Modell Sensoren für den Raum nennt.
- Lampen lassen sich verknüpfen und schalten und dimmen dann gemeinsam. Der Knopf mit dem Kettenglied klappt sie auf, um sie bis zum Verlassen des Raums einzeln zu schalten.
- Lampen an Steckdosen und Relais (`switch.*`) lassen sich einzeln für die Lampensteuerung freigeben. Helligkeit bleibt auf `light.*` beschränkt.
- Vorbereitete Modelle können die Home-Assistant-Lampe je Lampenplatz mitbringen. Freie Plätze werden damit vorbelegt, eigene Zuordnungen bleiben.
- Ein einzelnes fehlendes Gerät macht nicht mehr alle Zustände unlesbar. Verspätet gemeldete Schaltzustände werden bis zu etwa zwei Sekunden abgewartet.

## 0.30.0

Am 25.12.2026 veröffentlicht.

- 3D-Ansicht für vorbereitete Wohnungsmodelle neu aufgebaut: vorberechnetes Tages- und Lampenlicht, frei drehbare Übersicht, Draufsicht je Raum, Lampen einzeln oder raumweise schalten, Helligkeit per Regler, Tag- und Nachtansicht. Andere GLB-Dateien nutzen weiterhin die bisherige Ansicht.
- Modell und Lampenzuordnung werden über die private D1-Datenbank auf alle angemeldeten Geräte übertragen. Ohne Verbindung bleibt die lokale Kopie nutzbar. Erfordert die Migration `0015_dashboard_model.sql`.
- Doppelte Zuordnungen derselben Lampe oder desselben Lampenplatzes werden abgewiesen.

## 0.29.0

Am 25.12.2026 veröffentlicht.

- Lokale 3D-Lampenmarkierungen mit bestätigter Ein-/Aus-Steuerung und Helligkeitsschritten für nachweislich dimmbare Lampen ergänzt. Zuordnungen bleiben lokal und sind an die Modellrevision gebunden.
- Verdeckte oder überlappende Markierungen ausblenden; Platzierung auch per Tastatur, offline entfernbare Zuordnungen und vereinfachte lokale Beleuchtung ergänzen.
- Ausstehende und unbestätigte Lampenbefehle in Tabs desselben Browserprofils sperren; eine Momentaufnahme bestätigt den Abschluss nicht. Die Freigabe erfordert eine ausdrückliche Risiko-Bestätigung.
- Modell- und Zuordnungsänderungen gegen die Befehlsvorbereitung bis zum Absenden sperren; ohne Web Locks bleiben Änderungen und Steuerung gesperrt. Unbestätigte Befehle bleiben auch ohne Modell prüfbar.
- Keine echte Geräteprüfung oder Aktivierung von Infrastruktur durchgeführt.

## 0.28.1

- 3D-Modelle in den Einstellungen lokal speichern, ersetzen und löschen; GLB-Dateien einschließlich nicht endlicher Geometriedaten vor dem Ersetzen prüfen und konkurrierende Änderungen erkennen. Ansichten und Tabs werden abgeglichen.
- Tastatursteuerung zum Drehen und Verschieben ergänzt; Home Assistant erst beim Öffnen des Bereichs abfragen und beim erneuten Öffnen einen fehlgeschlagenen Abruf wiederholen.

## 0.28.0

- Theme-Hydrierung und Browser-Zurück-Navigation auf React-konforme Zustands- und Ref-Aktualisierung umgestellt; ein Browsertest prüft Farbschema, Hydrierung und Navigations-Callback.
- Optionale Lichtsteuerung mit Access-, Ursprungs- und Entity-Prüfung, VPC-Transport und anschließender Zustandsbestätigung ergänzt; vor Aktivierung tatsächlichen Endpunkt und Transport separat absichern. Keine Aktivierung oder echte Geräteprüfung.

- 3D-Modell bleibt bei maximalem Herauszoomen sichtbar; Browsertests nutzen eine festgelegte Playwright-Abhängigkeit und standardmäßig dessen Chromium.
- Lokale 3D-Zuhause-Ansicht mit auswählbarem GLB, Navigation und ausschließlich lesender Zustandsliste ergänzt; kein Modell und keine privaten Zuordnungen im Repository.
- Optionale, serverseitige und ausschließlich lesende Home-Assistant-Zustands-API mit Access-Prüfung, expliziter Entity-Freigabe und ausschließlich privater VPC-Service-Bindung ergänzt; standardmäßig deaktiviert.

## 0.27.4

- Ein separater Prüfentwurf ersetzt Personenkennungen durch neutrale Bezeichnungen und enthält eine allgemeine Betriebsdokumentation. Ein lokaler Pre-Push-Hook prüft die Git-Historie mit Gitleaks.

- Im Monatskalender des Tagebuchs kann durch horizontales Wischen zum vorherigen oder nächsten Monat gewechselt werden.

## 0.27.3

- Startschutz auch bei festhängenden CSS- und JavaScript-Dateien ausgeführt. Beim Neuversuch wird das Startdokument frisch abgerufen, und die Wiederholungsanzeige enthält die App-Version.

## 0.27.2

- Hängt der Ladebildschirm beim Öffnen, versucht Nuzzle den Start im Vordergrund einmal automatisch erneut und bietet einen Link zum Neuladen an.

## 0.27.1

- Beim Hinzufügen eines Einkaufspostens zeigt das Produktfeld bis zu fünf passende bekannte Artikel zur Auswahl.

## 0.27.0

- Home zeigt fällige und überfällige Aufgaben zuerst. Artikel, Mahlzeiten und Aufgaben lassen sich direkt erfassen. Kompakte Kacheln öffnen die Bereiche, und „Zuletzt geändert“ bietet eine Vorschau des Haushaltsverlaufs.

- Haushaltsdaten und gemeinsamer Ausgangsstand wechseln in IndexedDB. Ansichten werden getrennt gespeichert. Bei beschädigtem Bestand, Schreibfehlern und konkurrierenden Tabs stehen Wiederherstellung und Entwurfssicherung zur Verfügung.
- Einkauf, Rezepte, Aufgaben, Home, Navigation und Einstellungen sind in eigene Module aufgeteilt.
- Lokale Git-Regeln, Release-Prüfung und Browser-Regressionstests ergänzt.

## 0.26.0

- **Bund** und **Sack** stehen in der Einheitenauswahl. **Packung** und **Päckchen** bleiben verfügbar. **Becher** erscheint beim Bearbeiten vorhandener Angaben mit dieser Einheit.
- Der KI-Rezeptimport verwendet zuerst passende vorhandene Kategorien. Für jedes Rezept lässt sich die Sternebewertung zurücksetzen. Rezeptkategorien können im Kochbuch verwaltet und aus allen Rezepten entfernt werden.
- Der Änderungsverlauf auf Home bündelt Einkauf, Kochbuch, Aufgaben und Kaffee nach Berliner Kalendertag und Aktion. Ältere Tage lassen sich nachladen.

## 0.25.0

- Die persönlichen Tagebuch-Einstellungen haben einen eigenen Bereich in den allgemeinen Einstellungen.
- Stress, Schlaf, Stuhlgang, Sport und medizinische Behandlung lassen sich einzeln ausblenden. Die Auswahl gilt für das Hinzufügen-Menü, die Ereignisübersichten, Auswertungen und Exporte. Beim erneuten Einschalten erscheinen gespeicherte Einträge wieder.

## 0.24.0

- Medikamentenerinnerungen nennen das Medikament. Gleichzeitig fällige Einnahmen werden mit allen Namen angezeigt.
- Für andauernde Symptome lassen sich eine Erinnerung nach einer festgelegten Zeit und ein Abendhinweis unabhängig einstellen. Standard sind 6 Stunden und 21:00 Uhr. Ein Tipp auf die Meldung öffnet das Symptom im Tagebuch.
- „Erledigt“ und „Schlummern“ bestätigen erfolgreiche Aktionen still in der Aufgabenmeldung. Die App bleibt dabei im Hintergrund.

## 0.23.0

- Kochbuch, Einkauf, Aufgaben und Kaffee führen unabhängige Änderungen anhand der Objekt-ID zusammen. Bleibt ein Konflikt, kann der gewünschte Stand in den Einstellungen je betroffenem Eintrag gewählt werden.
- Das Tagebuch zeigt parallele Änderungen am offenen Eintrag einschließlich Zykluseinträgen direkt im Editor zum Vergleich an.

## 0.22.0

- Der Zyklusbalken zeigt den Zyklustag an. Ein Tipp öffnet den vorhandenen Eintrag oder das Formular für das Datum.
- Je Person und Datum ist ein Zykluseintrag möglich. Die Formulare warnen bei belegten Zyklustagen und Zukunftsdaten.
- Sport und medizinische Behandlungen mit Dauer, Intensität beziehungsweise Besserung, Notiz, Vorlagen und optionaler Lesefreigabe erfassen.

## 0.21.0

- Monatskalender mit gleich großen Tageskacheln und zusätzlichem Balken bei aktivem Zyklus-Tracking. Datum und Symptomfilter stehen nebeneinander.
- Die Personenwahl bleibt beim Scrollen sichtbar. Auswertung, Einträge und Zyklusübersicht öffnen unterhalb des Tagesverlaufs in Seitenfenstern.
- Gemeinsame Empfängerauswahl für Mahlzeiten, Medikamente und Symptome. Eine eigene Schreibfreigabe erlaubt Symptome für die andere Person und ist anfangs ausgeschaltet.
- Eigene Symbole für Eigelb, Eiweiß und verschiedene Zuckerarten sowie korrekt zentrierte Zutatensymbole im Rezeptdetail.

## 0.20.0

- Eigene Produktsymbole für Fenchel, Papaya, rote Paprika, Feta, Medikamente, Mehl, Joghurt, Grapefruit, Ingwer und Hähnchen. Hähnchenbrust, Keule, Flügel und ganzes Geflügel sind unterscheidbar.
- Bewertete Rezepte zeigen ihre Sternebewertung auf der Übersichtskarte, auch mobil.
- Neue Tagebucheinträge aus **Element hinzufügen** starten für das eigene Konto mit dem aktuellen Datum und, wo vorgesehen, der aktuellen Uhrzeit.
- Optionale Fragen zu Ausfällen bei der Arbeit oder in der Freizeit für jedes Symptom. Kopfschmerzen erhalten zusätzliche Angaben zu Schmerzart, Begleitsymptomen und Akutmedikation.
- **Erledigt** und **Schlummern** laufen im Hintergrund. Bei einem Fehler bietet die Benachrichtigung einen neuen Versuch an.

## 0.19.0

- Blutungen tageweise erfassen. Der Kalender erkennt den Menstruationsbeginn und markiert einzelne Lücken als mögliche Blutungstage.
- Eigene Zykluszeile mit Kalenderschätzungen für die erwartete Periode, den Eisprung und erhöhte Fruchtbarkeit.
- Scrollbare mobile Leiste mit Tagebuch und sichtbaren Richtungspfeilen.
- Medikamentenerfassung im Hinzufügen-Menü weiter oben und mit eigener Hervorhebung.

## 0.18.0

- Mahlzeiten aus Tagesverlauf und Eintragsliste als neuen Entwurf kopieren.
- Persönliche Mahlzeitenfavoriten speichern, übernehmen und entfernen.
- Stuhlgang separat mit Bristol-Typ, Zeitpunkt und optionaler Notiz erfassen.

## 0.17.0

- Persönliches Zyklus-Tracking lässt sich einzeln aktivieren und pausieren.
- Menstruation und Schmierblutung erscheinen im eigenen Kalender und Tagesverlauf. Die Zyklusübersicht zeigt Blutungsdauer und Zykluslänge.
- Zykluseinträge können separat bearbeitet, exportiert und gelöscht werden.
- Mahlzeiten lassen sich zusätzlich mit einem eigenen Portionsfaktor skalieren.
- Nährwerte einer Mahlzeit lassen sich nach Zutatenänderungen mit Gemini neu schätzen.

## 0.16.0

- Medikamentenvorlagen lassen sich ohne festen Zeitpunkt anlegen und bei der Einnahmeerfassung auswählen.
- Mahlzeitenfotos teilen eine Beschreibung. Jedes Foto kann optional als Portion, Einzelzutaten, Rezept oder Freitext gekennzeichnet werden.
- Neue Mahlzeiten lassen sich für sich selbst, die andere Person oder beide speichern. Für Einträge der anderen Person gilt ihre Schreibfreigabe.
- Neue Einkaufsposten erscheinen gesammelt. Die App merkt sich die Einstellungen für Push und kann verloren gegangene Abonnements bei bestehender Browserberechtigung wiederherstellen.

## 0.15.1

- Bruchteile für Mahlzeiten per Knopfdruck auswählen. Nuzzle zeigt passend berechnete Zutatenmengen und Nährwertschätzungen sowie eine Portionsnotiz.
- Symptomfarben direkt in einer Liste bearbeiten. Jedes Symptom erhält bis zur eigenen Farbwahl einen automatisch bestimmten Farbton.
- Kopfschmerz lässt sich als eigenes Symptom erfassen oder als Favorit hinzufügen.

## 0.15.0

- Bis zu vier Fotos je Mahlzeit mit einzelnem Zuschnitt und optionaler Beschreibung gemeinsam auswerten.
- Tagebuch akzeptiert alle ausdrücklich zugeordneten Anmeldeadressen einer Person.
- Mahlzeiten für „Mich“ oder „Beide“, nachträgliches Ergänzen und getrennte Medikamentenauswahl je Person.
- Medikamentenvorlagen für jede Mahlzeit, optionale Push-Erinnerungen zu Beginn der Zeitfenster und gegenseitige Schreibfreigaben.
- Symptomfarben mit stärkeabhängigen Kalendersegmenten, verständliche Bristol-Beschreibungen und Zahlentasten für Stress und Schlaf.
- Die additive Migration `0008_diary_partner_intakes.sql` wurde produktiv angewendet.

## 0.14.0

- Kalender und Tagesverlauf in einer Ansicht. Einheitliches Hinzufügen-Menü mit hervorgehobenen Aktionen für Mahlzeiten und Symptome.
- Getrennte Zutatenfelder und einzelne Schätzwerte, Fotozuschnitt vor der KI-Auswertung, Portion und Nährwerte unter den Zutaten.
- Symptome mit Datum, optionalen Uhrzeiten, Dauer und Kopfschmerz als Standard. Die Auswertung zählt Tage mit sichtbaren Einträgen.
- Persönliche Medikamentenvorlagen mit Dosis und Einnahmezeitpunkt sowie Vorschläge für passende Mahlzeiten.

## 0.13.1

- Mahlzeiten direkt per Foto, Sprache, Rezept oder Beschreibung erfassen. Kompakte Zutatenansicht mit Mengen- und Einheitenwahl wie auf dem Einkaufszettel.
- Bei Abweichungen die gemeinsame Basis zuerst für eine Person speichern und die zweite Mahlzeit anschließend getrennt bearbeiten.

## 0.13.0

- Persönliches Ernährungstagebuch mit Rezeptübernahme, gemeinsamen Mahlzeiten mit individuellen Portionen, Symptomen, Alltagsfaktoren und Tagesabschlüssen.
- Wochen- und Monatsansichten, Freigaben je Kategorie, Erinnerungen, PDF-/CSV-Export und freiwillige KI-Erfassung und Musteranalyse.
- Die additive D1-Migration `0007_diary.sql` wurde auf Produktion angewendet.

## 0.12.1

- Kaffee ist direkt von Home erreichbar. Die Vorschau „Als Nächstes“ nutzt dieselben Aufgabenkarten wie „Termine“.
- Neun neue Produktsymbole für vorhandene Einkaufsartikel. Das Nudelsymbol zeigt eine Farfalle.
- Die Synchronisierung führt unabhängige Änderungen an Einkaufsposten anhand ihrer IDs zusammen. Bei verbleibenden Konflikten zeigen die Einstellungen den betroffenen Bereich und die Wiederherstellungsoptionen.

## 0.12.0

- Schlummern direkt mit einem Tipp bis zum nächsten Tag zur Aufgaben-Uhrzeit, andernfalls zur Benachrichtigungszeit des Geräts, ohne weitere Auswahl in der Benachrichtigungsleiste.
- Mobile Aufgabenbearbeitung mit zweispaltiger Bereichs- und Personenauswahl, gemeinsamem Erscheinungsbild für Unteraufgaben und Wiederholungsfelder sowie kürzeren Beschriftungen.
- Unteraufgabentexte direkt bearbeitbar; Datum und Uhrzeit ausdrücklich entfernbar.
- Monatswiederholungen ab Erledigung mit Begrenzung auf den letzten Tag des Zielmonats.
- Kompaktes Plus im Bereichskopf und farbige Zuordnungsmarker in Board und Terminen. Keine Datumsmarker ohne Termin.

## 0.11.0

- Leere Kommentar- und Bildzähler in Aufgabenübersichten ausgeblendet, direktes Erledigen in Terminen und grüner Erledigt-Knopf in den Details.
- Aktivierbare tägliche Erinnerungen für offene Aufgaben ohne Fälligkeitsdatum, zur jeweiligen Gerätezeit.
- Schlummerauswahl für 15 Minuten, 1 Stunde oder 1 Tag direkt in der Benachrichtigung. Unterdrückt reguläre Erinnerungen während der Wartezeit.
- Benachrichtigungssymbole direkt im Service Worker eingebettet, damit kein geschützter Bildabruf nötig ist. Bestehende Meldungen und Android-Gruppensymbole bleiben vom Betriebssystem abhängig.
- Einheitliche Neu-Farbe und natives Scrollen auf Aufgabenkarten; Touch-Verschieben über den Griff bleibt erhalten.

## 0.10.0

- Kompaktere Aufgaben in Board und Terminen, mit gemeinsamen Schnellinfos zu Kommentaren, Bildern, Priorität, Unteraufgaben und Wiederholungen.
- Wiederholungsreihen können auf eine Gesamtzahl begrenzt werden.
- Langen Erinnerungshinweis aus der Aufgabenansicht entfernt.

## 0.9.0

- Fällige Aufgabenbenachrichtigungen mit Erledigen und 15 Minuten Schlummern sowie direkten Aufgabenlinks.
- Wiederkehrende Aufgaben, Unteraufgaben als Checkliste und besser sichtbares Aufgabenfeld.

## 0.8.2

- Die Push-Diagnose verknüpft Versand und Geräteereignisse und erfasst technische Fehlerkategorien bei gescheiterter Anzeige.

## 0.8.1

- Benachrichtigungen verwenden das Nuzzle-Logo als Android-Statusleistensymbol und das violette App-Icon in der Benachrichtigung.

## 0.8.0

- Nest Violett als Standard, vollflächiges PWA-Icon und Startbildschirm sowie das zusätzliche Farbschema Nuzzle Koralle.

## 0.7.3

- Home-Farben, schwebende Aktionen und das Logo für das violette Farbschema angepasst.

## 0.7.2

- Neues Nuzzle-Icon, animierter Ladebildschirm und pro Gerät umschaltbares Farbschema.

## 0.7.1

- Kaffee-Übersicht, Details und Editor an das Nuzzle-Design angepasst. Sicherung und Synchronisierungsstatus stehen in den Einstellungen.

## 0.7.0

- Kaffee-Bereich mit Import aus dem Coffee Tracker, Profilen, Fotos und eigenem gemeinsamen Cloud-Datenstand ergänzt.

## 0.6.2

- Die App heißt jetzt Nuzzle. Bestehende Speicherkennungen und Geräteanmeldungen bleiben erhalten.

## 0.6.1

- Private E-Mail-Zuordnungen werden über eine geschützte Konfiguration statt im Quellcode verwaltet.

## 0.6.0

- „Häufig verwendet“ wird anhand abgeschlossener Einkäufe statt fester Beispiele berechnet.

- Neue Aufgabenkommentare lösen auf Geräten des jeweils anderen Kontos eine Push-Benachrichtigung aus.
- Die gerätebezogene Push-Diagnose unterscheidet Kommentarbenachrichtigungen.

## 0.5.0

- Letzter dokumentierter veröffentlichter Stand. Einzelheiten stehen in der README und den Betriebsdokumenten.

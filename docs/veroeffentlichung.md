# Veröffentlichung und Datenschutz

Dieser Quellcode verwendet neutrale Personenkennungen. Vor der Bereitstellung persönliche Zugangsdaten und Betriebswerte getrennt vom Quellcode konfigurieren. Beim Übernehmen bestehender Daten muss deren Kompatibilität mit den Personenkennungen und dem Datenbankschema geprüft werden.

## Secret-Scan vor jedem Push

[Gitleaks](https://github.com/gitleaks/gitleaks) lokal installieren und dessen ausführbares Programm `gitleaks` im PATH bereitstellen. Dann im Projekt einmal `git config --local core.hooksPath .githooks` ausführen. Der versionierte Pre-Push-Hook prüft die vollständige erreichbare Historie jeder zu pushenden Referenz. Bei Treffern, Fehlern oder fehlendem Gitleaks wird der Push abgebrochen. Die Ausgabe maskiert Trefferwerte. Löschungen von Remote-Referenzen benötigen keinen Scan.

Ein Git-Hook ist lokal und kann bewusst umgangen werden. Nach einem neuen Klon muss er erneut eingerichtet werden. Für zusätzlichen Schutz sollte das Zielrepository einen serverseitigen oder CI-Secret-Scan verwenden. Treffer nicht mit Zugangsdaten in Fehlermeldungen oder Tickets kopieren. Ein Scan erkennt weder alle Geheimnisse noch alle personenbezogenen Daten. Bei einem echten Fund den Zugang gegebenenfalls widerrufen oder erneuern und auch die erreichbare Historie bereinigen.

Vor einem Push Kontozuordnung, Remote, Prüfergebnis und zu übertragende Commits prüfen. Keine privaten Daten oder Zugangsdaten veröffentlichen.

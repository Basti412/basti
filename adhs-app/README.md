# Kopf sortiert. Dein ADHS-Lotse

Eine Web-App, mit der Erwachsene in Deutschland die fachärztliche ADHS-Diagnostik vorbereiten. Sie braucht keine Installation und keinen Server. Alle Angaben bleiben im Browser (`localStorage`).

## Starten
`index.html` im Browser öffnen. Ein Build-Schritt ist nicht nötig. Alternativ den Ordner über einen beliebigen statischen Webserver ausliefern, z. B. `python3 -m http.server`.

## Inhalt
| Bereich | Module |
|---|---|
| Überblick | Diagnoseweg in Deutschland (7 Schritte, DSM-5-Kriterien A–E, erwartete Instrumente), Tracker für die Facharztsuche |
| Angaben | Persönliche Angaben, Anliegen, Leidensdruck, verfügbare Fremdauskünfte |
| Selbstbeurteilung | Screening (ASRS-Typ, 18 Items, Teil A), Symptomcheckliste heute und Kindheit (18 DSM-5-Kriterien mit Beispielfeldern wie in DIVA-5), Kindheitsskala (WURS-Typ, 25 Items), Emotionen & Organisation (Wender-Utah-Themen), Beeinträchtigung im Alltag (WFIRS-Bereiche) |
| Fremdbeurteilung | Bogen für Partner/in bzw. Freund/in (heute) und für Eltern/Geschwister (Kindheit) |
| Abgrenzung | PHQ-9, GAD-7, AUDIT-C, Checkliste zu bipolarer Störung, Autismus, emotionaler Instabilität, Schlaf, Trauma, Zwang, Lernstörungen, Tics, körperlichen Ursachen und Substanzen |
| Biografie | Schwangerschaft/Geburt, Entwicklung, Schule, Beruf, Beziehungen, Verkehr, Finanzen, Diagnosen, Medikamente, Herz-Kreislauf, Familienanamnese, Ressourcen |
| Vorbereitung | Unterlagen-Checkliste mit Status, Fragen für den Termin |
| Ergebnis | Unverbindliche Einschätzung (erst wenn alle Pflichtmodule fertig sind), Bericht für die Praxis, Kopieren/Drucken/Sichern/Laden |

## Bedienung für Menschen mit ADHS
Die App spricht ihre Nutzerinnen und Nutzer mit „du“ an; der Arztbericht bleibt sachlich. Die Oberfläche folgt Empfehlungen für kognitive Barrierefreiheit (W3C, „Making Content Usable for People with Cognitive and Learning Disabilities“):

- **Eine Frage pro Bildschirm** (Standard): große Antwortflächen, nach der Antwort automatisch zur nächsten Frage. Bei Fragen mit Beispielfeld wird nicht automatisch weitergeschaltet. Die Listenansicht „Alle auf einmal“ ist jederzeit umschaltbar.
- **Tastatur:** `1`–`5` antworten, `←`/`→` zurück/weiter, `Esc` schließt Menüs.
- **Ein nächster Schritt** statt einer Wand aus Modulen: Die Übersicht zeigt nur die nächste Etappe mit Restzeit. Alle Etappen lassen sich aufklappen.
- **Weitermachen, wo man aufgehört hat:** Die Position in jedem Fragebogen wird gespeichert.
- **Kurze Texte:** Nur der erste Satz jeder Einleitung ist sichtbar, der Rest steht unter „Mehr dazu“.
- **Restzeit** je Etappe und gesamt („noch ca. 6 Min.“), Fortschrittspunkte pro Frage.
- **Pausen:** Hinweis „Gute Stelle für eine Pause“ nach je 9 Fragen und eine abschaltbare Erinnerung nach 20 Minuten aktiver Bearbeitung.
- **Erfolgsmeldung** nach jeder abgeschlossenen Etappe mit direktem Link zur nächsten.
- **Einstellungsmenü oben rechts** mit zwei Reitern:
  - **Speichern:** erklärt gleich oben, dass alle Angaben nur lokal in diesem Browser gespeichert werden, zeigt den Zeitpunkt der letzten Speicherung und nennt, wann Daten verloren gehen können. Dort liegen auch Sicherung (Datei/Code), Laden und Löschen.
  - **Ansicht:** Textgröße (3 Stufen), automatisch weiter, ruhige Ansicht (ohne Seitenleiste, gedämpfte Farben, ohne Animationen), Pausen-Erinnerung, Vorlesen (Sprachausgabe des Browsers).
- Leicht lesbare Schrift (Atkinson Hyperlegible), große Klickflächen, hell/dunkel, `prefers-reduced-motion` wird beachtet.

## Auswertungslogik (transparent im Bericht dargestellt)
- **Kriterium A:** Ein Symptom zählt ab der Stufe „deutlich“. Erfüllt bei mindestens 5 von 9 in einem Bereich, grenzwertig bei 4.
- **Screening:** Teil A positiv bei mindestens 4 von 6 auffälligen Antworten (Schwellen wie beim ASRS v1.1).
- **Kindheit:** „deutlich“ bei mindestens 6 Symptomen in einem Bereich, oder bei mindestens 3 Symptomen plus Kindheitsskala ≥ 36/100. „teilweise“, wenn eines dieser Zeichen vorliegt oder ein Beginn vor dem 12. Lebensjahr angegeben ist.
- **Kriterium C:** mindestens 2 Lebensbereiche. **Kriterium D:** mindestens 2 Alltagsbereiche mit „oft“ oder häufiger, oder Gesamtbeeinträchtigung „deutlich“/„schwer“.
- **Stufen:** *deutlich* (A + Kindheit + C + D erfüllt, nicht nur phasenweise), *teilweise* (A erfüllt/grenzwertig oder Screening positiv), sonst *gering*.
- Hinweise zur Abgrenzung (PHQ-9 ≥ 10, GAD-7 ≥ 10, AUDIT-C, Hypomanie, Autismus usw.) werden gesondert ausgewiesen.

## Einzelauswertung je Fragebogen
Jeder Fragebogen wird ausgewertet, sobald er vollständig ist: direkt nach dem Abschluss („Ihr Ergebnis“), unten in der Listenansicht, gesammelt unter „Auswertung & Bericht“ und als Spalte „Einordnung“ im Arztbericht. Jede Karte zeigt den Wert, eine Skala mit drei Bereichen, die Tendenz und eine kurze Erklärung.

| Fragebogen | Wert | unauffällig | Grenzbereich | auffällig |
|---|---|---|---|---|
| Screening (ASRS-Typ) | auffällige Antworten Teil A (0–6) | 0–2 | 3 (oder ≥ 9 von 18 gesamt) | ≥ 4 |
| Symptomcheckliste heute / Fremd heute | Merkmale im stärkeren Bereich (0–9) | 0–2 | 3–4 | ≥ 5 |
| Symptomcheckliste Kindheit / Fremd Kindheit | Merkmale im stärkeren Bereich (0–9) | 0–2 | 3–5 | ≥ 6 |
| Kindheitsskala (WURS-Typ) | Summe (0–100) | 0–25 | 26–35 | ≥ 36 |
| Emotionen & Organisation | Mittelwert (0–3) | < 1,0 | 1,0–1,4 | ≥ 1,5 |
| Beeinträchtigung im Alltag | Bereiche mit „oft“ oder häufiger | 0 | 1 | ≥ 2 |
| PHQ-9 / GAD-7 | Summe | 0–4 | 5–9 | ≥ 10 |
| Weitere Abklärung | Bereiche mit Hinweisen | 0 | 1–2 | ≥ 3 |

Die Grenzbereiche (ausgenommen ASRS Teil A, DSM-5-Schwellen, PHQ-9/GAD-7) sind eigene Festlegungen zur Orientierung und nicht validiert. Fremdbeurteilungen zeigen zusätzlich die Übereinstimmung mit der Selbsteinschätzung (von 18 Merkmalen).

## Verschlüsselte Sicherung
Unter „Einstellungen → Speichern“ entsteht eine passwortgeschützte Sicherung (`kopf-sortiert-sicherung-JJJJ-MM-TT.json`), die sich als Datei herunterladen (PC, Android, iPhone → App „Dateien“) oder als Code kopieren lässt.

- Verfahren: Web Crypto API, Schlüsselableitung PBKDF2-SHA-256 mit 600.000 Iterationen und 16-Byte-Salt, Verschlüsselung AES-256-GCM mit 12-Byte-IV (beides zufällig je Sicherung). GCM erkennt auch nachträgliche Veränderungen.
- Die Datei enthält im Klartext nur Format, Version und die Verschlüsselungsparameter, keine Angaben.
- Ohne Passwort ist keine Wiederherstellung möglich.
- Ältere, unverschlüsselte Sicherungen lassen sich weiterhin laden.
- Benötigt einen sicheren Kontext (https, localhost oder lokal geöffnete Datei in aktuellen Browsern).
- Die laufende Speicherung im Browser (`localStorage`) ist nicht verschlüsselt; sie ist durch das Gerät bzw. Browserprofil geschützt.

## Leitlinien-Umschaltung: gültige Leitlinie / Entwurf 2026
Die App kennt zwei Fassungen, umschaltbar auf der Übersicht, im Diagnoseweg, in der Auswertung und unter „Einstellungen → Ansicht → Leitlinie“. Standard ist die **gültige S3-Leitlinie ADHS** (AWMF 028-045). Die Wahl wird gespeichert; Antworten bleiben beim Umschalten erhalten.

Der **Entwurf 2026** folgt der Konsultationsfassung vom 22.05.2026 (AWMF 028-045 KF, Kommentierungsfrist bis Juni 2026, noch nicht final). Die Inhalte sind nach veröffentlichten Zusammenfassungen umgesetzt, nicht nach dem Wortlaut des Entwurfs:

- **Zusätzliche Pflicht-Etappen:** Teilhabe (9 eigene Items zu den ICF-Lebensbereichen), Wohlbefinden (WHO-5, Index 0–100, auffällig ≤ 50, deutlich ≤ 28) sowie Ernährung, Körper & Lebensphase (Essverhalten, Stoffwechsel, neu aufgetretene Beschwerden, Wechseljahre, Angehörige).
- **Auswertung:** Teilhabe-Einschränkung in ≥ 2 Bereichen zählt zu Kriterium D (+0,5 Punkte). Die dimensionale Symptomstärke heute wird angezeigt. Bei untypischem Bild (weniger als 4 deutliche Symptome je Bereich, Screening negativ, aber Symptomstärke ≥ 40 %, Beeinträchtigung und Hinweise aus der Kindheit) lautet die Tendenz „teilweise – Abklärung sinnvoll“ (erweiterte Indikation). Erscheinungsbild zusätzlich nach ICD-11 (6A05.0/.1/.2).
- **Inhalte:** Diagnoseweg mit „Was ist neu“, ICD-11-Hinweis, angepasste Schritte; zusätzliche Fragen an die Ärztin bzw. den Arzt; Unterlage „Stoffwechselwerte“; Bericht nennt die Grundlage und führt die neuen Ergebnisse und Quellen auf.

Technisch: Module, Felder und Checklisten-Einträge mit `only: 'entwurf2026'` erscheinen nur in dieser Fassung (`onlyOk`/`mods()` in `app.js`).

## Wichtige Hinweise
- Die App stellt **keine Diagnose** und ist **nicht validiert**.
- Geschützte Instrumente (ASRS, WURS-K, ADHS-SB/HASE, DIVA-5, CAARS, WRI, WFIRS) sind **nicht im Original** enthalten. Die App bildet ihre Inhalte mit eigenen Formulierungen ab. Wörtlich übernommen sind nur die frei verwendbaren Bögen PHQ-9, GAD-7 und AUDIT-C.
- Der Orientierungswert der Kindheitsskala (36/100) ist aus dem WURS-K-Grenzwert (30 von 84) umgerechnet und nicht validiert.

---
made by BLsolutions

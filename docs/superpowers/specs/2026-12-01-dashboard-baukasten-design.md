# Dashboard-Baukasten

Stand: 2026-12-01 · Status: umgesetzt (Abweichungen stehen im Plan) · Plan: `docs/superpowers/plans/2026-12-01-dashboard-baukasten.md`
· Tickets: MCA-0112 bis MCA-0116

## Problem

Das Dashboard ist fest im Code verdrahtet: `DashboardSeite.tsx` legt Kacheln, Reihenfolge und Darstellung fest,
`GET /api/dashboard` liefert dazu ein festes Paket. Es ist unübersichtlich:

- **Zu viel auf einmal.** Sechs Kennzahlen, ein Diagramm, eine Rangliste und sechs Karten stehen gleichzeitig da.
- **Falsche Werte.** Angezeigt wird, was der Code vorsieht, nicht was gerade interessiert.
- **Falsche Anordnung.** Reihenfolge und Größe lassen sich nicht ändern.
- **Falsche Darstellung.** Ob ein Wert als Zahl, Liste oder Diagramm erscheint, steht fest.

## Ziel

Ein Baukasten: Dashboards bestehen aus Kacheln, deren Werte, Anordnung und Anzeigeart ein Admin direkt auf der
Seite einstellt.

- **Kachel = Baukasten:** Kennzahl × Gruppierung × Zeitraum × Filter × Anzeigeart.
- **Genau zwei Dashboards:** eines für den Desktop, eines für das Handy (Entscheidung vom 03.12.2026; vorher
  mehrere benannte Dashboards mit Dropdown). Keine Namen, kein Anlegen, Löschen oder Umsortieren.
- **Bearbeiten auf der Seite:** Kacheln im Raster ziehen und in der Größe ändern, hinzufügen und löschen; ein Panel
  rechts stellt die gewählte Kachel ein, die Kachel zeigt sofort die Vorschau.
- **Gemeinsam für alle:** ein Satz Dashboards für die Anwendung. Nur Admins bearbeiten, alle anderen sehen dasselbe.
- **Mobil:** Unter 1024 px erscheint nur das Handy-Dashboard, einspaltig. Die feste `MobilUebersicht` entfällt.
  Bearbeitet wird nur am Desktop.

Nach dem Update sieht das Dashboard zunächst aus wie heute: Die Standard-Dashboards „Überblick“ und „Mobil“ bilden
die bisherigen Ansichten nach. Einzige Abweichung: Die Zahl-Kachel „Überfällig“ zeigt „älteste seit N Tagen“ nicht
mehr; das Detail bleibt in der Karte „Offen & überfällig“.

Nicht im Umfang: eigene Formeln, persönliche Dashboards, Rechte je Dashboard, Undo/Redo (nur Verwerfen), Layouts je
Breakpoint, Bearbeiten auf dem Handy, freie Datumsbereiche, andere Währungen als EUR, andere Zeitbasis als das
Rechnungsdatum, eine generische Belegliste-Kachel, ein Batch-Endpunkt, automatische Aktualisierung, Kacheln zwischen
Dashboards kopieren, Versionshistorie (das Audit reicht).

## 1. Kachel-Arten

| Art | Inhalt | Datenquelle |
| --- | --- | --- |
| **Auswertung** | frei konfiguriert aus Kennzahl, Gruppierung, Zeitraum, Filter und Anzeigeart | neue Abfrage-Engine |
| **Fertigkachel** | eine der vorhandenen Spezialkarten aus einem Katalog | `GET /api/dashboard`, `GET /api/system/status` |

Fertigkacheln sind die Karten, die nicht in Kennzahl × Gruppierung passen, weil sie einzelne Belege auflisten oder
Sonderlogik tragen:

| `FertigKachel` | Komponente | Bemerkung |
| --- | --- | --- |
| `ZuPruefenListe` | `ZuPruefenKarte` | |
| `OffenUndUeberfaellig` | `OffenKarte` | |
| `Skonto` | `SkontoKarte` | |
| `Preisaenderungen` | `PreisaenderungenKarte` | |
| `Vorsteuer` | `VorsteuerKarte` | hängt an UStVA-Zeitraum und Kleinunternehmer-Status |
| `AblageUndSicherung` | `SystemKarte` | lädt `GET /api/system/status` |
| `DiVerbrauch` | `DiVerbrauchKarte` (neu) | wird heute geliefert, aber nirgends angezeigt |

Die sechs Kennzahl-Kacheln, „Gesamtkosten pro Monat“ und „Top-Korrespondenten“ werden Auswertungs-Kacheln.

## 2. Auswertungs-Kachel

### Auswahlmöglichkeiten

| Feld | Werte |
| --- | --- |
| Kennzahl | `Brutto`, `Netto`, `Steuer`, `Anzahl`, `DurchschnittBrutto` |
| Nebenkennzahl (optional) | wie Kennzahl; erscheint als Unterzeile bzw. zweite Spalte |
| Gruppierung | `Keine`, `Monat`, `Quartal`, `Jahr`, `Kategorie`, `Oberkategorie`, `Korrespondent`, `Tag`, `Zahlstatus`, `Belegart` |
| Unterteilung (optional) | zweite Dimension, z. B. Monat unterteilt nach Kategorie (gestapelte Balken) |
| Zeitraum | `Dashboard`, `Monat`, `Quartal`, `Jahr`, `JahrBisStichtag`, `Letzte12Monate`, `Vorjahr`, `Gesamt` |
| Vergleich Vorjahr | ja/nein |
| Limit | 1–50, der Rest wird zu „Sonstige“ |
| Leere Gruppe ausblenden | ja/nein (z. B. „Ohne Korrespondent“) |
| Filter | Richtung, Belegarten, Ansicht, Zahlstatus, Kategorien, Korrespondenten, Tags |
| Anzeigeart | `Zahl`, `Balken`, `Linie`, `Ring`, `Rangliste`, `Tabelle` |

Der Zeitraum `Dashboard` folgt dem Umschalter Monat/Quartal/Jahr und der Jahreswahl im Seitenkopf. Alle anderen
Zeiträume sind fest und beziehen sich auf den Stichtag.

### Zulässige Kombinationen

Die Regeln stehen an genau einer Stelle (`KachelRegeln` im Backend). Der Editor benutzt einen Spiegel in
`features/dashboard/regeln.ts`; ein Test hält beide über `docs/api/kachel-regeln.json` gleich.

| Anzeigeart | erlaubte Gruppierung |
| --- | --- |
| Zahl | nur `Keine` |
| Linie | nur `Monat`, `Quartal`, `Jahr` |
| Ring | `Kategorie`, `Oberkategorie`, `Korrespondent`, `Zahlstatus`, `Belegart`; nicht mit `DurchschnittBrutto` |
| Rangliste | alles außer `Keine` und Zeitachsen |
| Balken | alles außer `Keine` |
| Tabelle | alles |

Weitere Regeln:

- `Unterteilung` nur bei Balken und Tabelle, nur nach Kategorie, Oberkategorie, Korrespondent, Zahlstatus oder
  Belegart (keine Zeitachse, kein `Tag`), nicht bei Gruppierung `Keine` oder `Tag`, nicht mit `DurchschnittBrutto`,
  ungleich der Gruppierung.
- Vergleich Vorjahr nicht beim Zeitraum `Gesamt`.
- `Limit` nur ohne Zeitachse.
- Layout: 12 Spalten, `0 ≤ X`, `X + B ≤ 12`, `1 ≤ H ≤ 24`, keine Überlappung, Mindestgröße je Anzeigeart.
- Höchstens 40 Kacheln je Dashboard, eindeutige Kachel-IDs, Titel höchstens 100 Zeichen.

### Regeln der Abfrage

- **Grundmenge:** immer Status `Fertig` und keine Dublette.
- **Richtung:** Vorgabe `Eingang`; ohne Angabe beide Richtungen.
- **Beträge:** Ist Kennzahl oder Nebenkennzahl ein Betrag, zählen nur Belege in EUR mit Brutto.
- **Zeit:** Zeitbasis ist immer das Rechnungsdatum. Ein Zeitraum ungleich `Gesamt` oder eine Zeit-Gruppierung
  schließt Belege ohne Rechnungsdatum aus.
- **Gutschriften** zählen negativ.
- **Stichtag:** im laufenden Jahr heute, in einem vergangenen Jahr der 31.12., in einem künftigen der 1.1. „Heute“
  richtet sich nach der Zeitzone aus den allgemeinen Einstellungen; ein gemeinsamer Helfer `AuswertungsZeit` liefert
  es für Dashboard und Belegliste (heute rechnet die Belegliste ohne Zeitzone).
- **Zeitachsen** sind lückenlos: Monate ohne Belege erscheinen mit 0.
- **Top-N:** Bei gesetztem `Limit` wird der Rest zu einer Zeile „Sonstige“ zusammengefasst.
- **Tag-Gruppierung:** Ein Beleg mit mehreren Tags zählt in jeder Gruppe. Das Ergebnis trägt
  `Mehrfachzuordnung = true`; die Oberfläche blendet dann die Summe aus und zeigt einen Hinweis.
- **Zahlstatus-Gruppierung:** ausschließlich über `ZahlstatusRegel`. „Offen“ heißt dort „offen, nicht überfällig“.
- **Durchschnitt:** Summe geteilt durch Anzahl, damit die Vorzeichenlogik gilt.
- **Gelöschte Stammdaten im Filter:** Der Filter bleibt wie gespeichert, das Ergebnis trägt einen Hinweis
  („Gefilterte Kategorie gibt es nicht mehr“). Die Kachel zeigt nie stillschweigend alles.

### Ergebnis

Der Server löst den Zeitraum auf und liefert Grenzen und Bezeichnungen mit; der Client rechnet keine Datumsgrenzen.

```text
AuswertungErgebnisDto
  Zeitraum            Von?, Bis?, Bezeichnung, Vergleichsbezeichnung?
  Zeilen[]            Schluessel, Bezeichnung, Id?, Farbe?, Logo?, Wert, Nebenwert?, Vorjahr?, AnzahlBelege, Teile[]
  Summe, SummeVorjahr?, AenderungProzent?, AnzahlBelege
  Mehrfachzuordnung, Hinweise[]
```

Besondere Schlüssel: `ohne` (leere Gruppe), `sonstige` (Top-N-Rest), `gesamt` (Gruppierung `Keine`). `Farbe` liefert
der Server nur für Kategorien; alle anderen Gruppen färbt die Oberfläche über die Tokens `--color-diagramm-1…8`.

### Drill-down

Jede Auswertungs-Kachel verlinkt auf die Belegliste mit ihrem Filter und dem vom Server aufgelösten Zeitraum; Zeilen
und Balken verlinken zusätzlich auf ihre Gruppe. Damit Kachel und Liste dieselbe Menge zeigen, bekommt die
Belegliste die Filter `Richtung` und `Belegarten`.

## 3. Dashboards speichern

### Entität `Dashboard`

| Feld | Bedeutung |
| --- | --- |
| `Id` | |
| `IstMobil` | Desktop (`false`) oder Handy (`true`); Unique-Index, also je eines |
| `Version` | `int`, Concurrency-Token |
| `Definition` | jsonb: `{ "schema": 1, "kacheln": [ … ] }` |
| `GeaendertAm` | Zeitpunkt der letzten Änderung |

Eine Kachel ist ein flacher Datensatz, weil der OpenAPI-Erzeuger keine Polymorphie kennt:

```text
KachelDto  Id, Titel, Art (Auswertung | Fertig), Layout (X, Y, B, H), Auswertung?, Fertig?
```

Genau eines der beiden Unterobjekte ist gesetzt, passend zu `Art`.

### Verhalten

- **Standard-Dashboards:** Ist die Tabelle leer, legt `DashboardsDienst` beim ersten Lesen „Überblick“ und „Mobil“
  an (`StandardDashboards`). Ein Migrations-Seed scheidet aus, weil die Integrationstests alle Tabellen leeren.
- **Tolerantes Lesen:** Kacheln werden einzeln gelesen. Eine unlesbare Kachel wird übersprungen und in
  `UebersprungeneKacheln` gezählt; der Editor warnt vor dem Speichern.
- **Speichern:** `PUT` schickt die bekannte `Version` mit. Weicht sie ab, antwortet der Server mit 409; die
  Oberfläche zeigt „Inzwischen von jemand anderem geändert“ mit „Neu laden“.
- **Zwei feste Dashboards:** Anlegen, Löschen, Umbenennen und Umsortieren gibt es nicht. Eine Migration hat
  ältere Daten auf das mobile und das erste übrige Dashboard reduziert und `Name` und `Reihenfolge` entfernt.
- **Prüfung:** Unbekannte Kategorie-, Korrespondent- und Tag-IDs lehnt das Speichern mit Feldfehler ab.
- **Audit:** Jedes Speichern wird protokolliert („Desktop“ bzw. „Handy“).

### Endpunkte

| Methode | Pfad | Richtlinie | Antwort |
| --- | --- | --- | --- |
| GET | `/api/dashboards` | Lesen | `DashboardDefinitionDto[]`: zuerst Desktop, dann Handy |
| PUT | `/api/dashboards/{id}` | Admin | `{ version, kacheln }` → `DashboardDefinitionDto`, 409 bei alter Version |
| GET | `/api/dashboards/{id}/kacheln/{kachelId}/daten?zeitraum&jahr` | Lesen | `AuswertungErgebnisDto` |
| POST | `/api/auswertung/abfrage` | Lesen | `AuswertungErgebnisDto` |

Die Anzeige lädt jede Kachel einzeln per GET: So hat jede ihren eigenen Lade- und Fehlerzustand, und der Service
Worker kann die Antworten für die Offline-Übersicht zwischenspeichern. Die Editor-Vorschau schickt den ungespeicherten
Entwurf per POST. Beide Wege rufen dieselbe Abfrage auf.

## 4. Oberfläche

### Anzeigen

- **Seitenkopf:** Am Desktop immer das Desktop-Dashboard, ohne Auswahl. Umschalter Monat/Quartal/Jahr (nur sichtbar,
  wenn eine Kachel den Zeitraum `Dashboard` nutzt) und Jahreswahl; „Bearbeiten“ nur für Admins am Desktop. Im
  Bearbeitungsmodus steht dort nur der Umschalter Desktop | Handy (gesperrt bei ungespeicherten Änderungen).
- **Raster:** CSS-Grid mit 12 Spalten und fester Zeilenhöhe. Der Inhalt einer Kachel scrollt, wenn er nicht passt.
- **Kachel-Hülle:** Titel, Link „Belege ansehen“, eigener Lade-, Fehler- und Leerzustand, Hinweis-Zeichen mit Text.
- **Anzeigearten:** Jedes Diagramm bringt eine `sr-only`-Tabelle mit. Die Änderung zum Vorjahr erscheint als Pfeil
  mit Text, nie nur als Farbe. Ein Ring mit negativen Werten zeigt einen Hinweis und die Tabelle.
- **Mobil:** `MobilDashboard` zeigt das mobile Dashboard einspaltig in Lesereihenfolge (oben nach unten, dann links
  nach rechts).

### Bearbeiten

- **Entwurf:** Der Bearbeitungsmodus arbeitet auf einer lokalen Kopie des Dashboards. „Speichern“ schreibt sie,
  „Verwerfen“ stellt den gespeicherten Stand wieder her. Neue Serverdaten ersetzen den Entwurf nicht. Wer mit
  ungespeicherten Änderungen die Seite verlässt, wird gefragt.
- **Raster:** Ziehen und Größe ändern mit der Maus über `react-grid-layout` 2.x, nur im Bearbeitungsmodus geladen.
  Beim Verschieben rückt die verlassene Zeile nach links auf und füllt den frei gewordenen Platz; danach rücken alle
  Kacheln nach oben und links auf. Größe ändern füllt nichts auf.
- **Handy-Dashboard:** Statt des Rasters steht ein Handy (390 px Bildschirm, wird es eng, verkleinert) mit
  Statusleiste, mobiler Kopfzeile, den Kacheln einspaltig in Lesereihenfolge und Bottom-Navigation. Kopfzeile und
  Navigation sind Kulisse (`inert`). Ein Klick wählt die Kachel, an der Lasche zieht man sie auf einen anderen Platz,
  Pfeil hoch/runter verschiebt sie um einen Platz. Umsortiert wird in der Liste; danach steht das Layout als Stapel
  (x = 0, y fortlaufend, Breite und Höhe bleiben). Das Panel zeigt statt Position und Größe „Reihenfolge auf dem
  Handy“ mit Platz und Knöpfen nach oben/unten.
- **Panel:** Ein Klick auf eine Kachel öffnet rechts das Panel mit Titel, Kennzahl, Nebenkennzahl, Gruppierung,
  Unterteilung, Zeitraum, Vorjahresvergleich, Limit, Filter und Anzeigeart. Unpassende Anzeigearten sind deaktiviert
  und nennen den Grund. Position und Größe lassen sich im Panel auch über Felder und Icon-Knöpfe ändern
  (Tastatur-Alternative).
- **Vorschau:** Jede Änderung zeigt die Kachel sofort im Raster mit echten Daten, um 300 ms entprellt; das Panel
  hat keine eigene Vorschau.
- **Katalog:** „Kachel hinzufügen“ bietet Vorlagen für Auswertungen und die Fertigkacheln an.
- **Leiste:** nur „Kachel hinzufügen“, „Verwerfen“ und „Speichern“; Desktop- und Handy-Dashboard wechselt der
  Umschalter im Seitenkopf.

## 5. Lieferung

| Phase | Ticket | Inhalt | Danach sichtbar |
| --- | --- | --- | --- |
| 1 | MCA-0112 | Abfrage-Engine, `POST /api/auswertung/abfrage` | nichts |
| 2 | MCA-0113 | Entität, Standard-Dashboards, CRUD, Kachel-Daten-GET | nichts |
| 3 | MCA-0114 | Darstellung lesend, Mobil-Dashboard | Reiter mit den bisherigen Inhalten |
| 4 | MCA-0115 | Editor | Admins bearbeiten vollständig |
| 5 | MCA-0116 | Aufräumen, Doku | – |

Phase 1 enthält Gleichwertigkeitstests: Jede Standard-Kachel liefert exakt den Wert, den das heutige `DashboardDto`
liefert. Phase 4 beginnt mit einer Probe von `react-grid-layout` 2.x unter React 19; fällt sie durch, gibt es
Position und Größe nur über Panel und Knöpfe.

## 6. Tests

- **Backend, Unit:** `AuswertungsZeit` (Stichtag und alle Zeiträume für laufendes, vergangenes und künftiges Jahr),
  `KachelRegeln` (Matrix, Layout), `ZahlstatusRegel` (neue Überladung), Lesen der Definition.
- **Backend, Integration:** jede Gruppierung und Kennzahl, Gutschrift, Tag-Mehrfachzuordnung, Top-N, Lückenfüllung,
  Vorjahr, Hinweise, Gleichwertigkeit zum `DashboardDto`; Dashboards: Standard anlegen, Rechte, 409-Fälle,
  Mobil-Markierung, tolerantes Lesen, Audit.
- **Vertrag:** `ApiEndpunkte.cs`, `docs/api/openapi.json`, `docs/api/kachel-regeln.json`.
- **Frontend, Vitest:** Renderer je Anzeigeart, Links, Layout, Entwurfs-Reducer, Panel per Tastatur, Seitentest mit
  den bisherigen Zusicherungen, Abdeckungstests für Hooks und MSW-Handler.
- **Frontend, e2e:** Dashboard (Auswahl, Klick in die Belegliste, kein Überlauf bei 1440 px), Mobil, Editor (ziehen,
  Größe ändern, speichern, neu laden).

# Lastschrift von Überweisungsrechnungen unterscheiden

Stand: 2026-11-30 · Status: abgestimmt, Umsetzung offen

## Problem

Der Zahlstatus hängt nur an Tags (Entscheidung R4-5): bezahlt = mindestens ein Zahlungs-Tag, offen = keiner,
überfällig = offen und Fälligkeit vor heute. Eine Lastschrift lässt sich damit nicht richtig abbilden:

- Ist der Tag „Lastschrift“ ein Zahlungs-Tag, gilt der Beleg schon beim Import als bezahlt.
- Ist er keiner, steht der Beleg unter „offen“ und rutscht nach „überfällig“, obwohl niemand etwas tun muss.

Außerdem liest der `ZahlungszielErkenner` kein Abbuchungsdatum („wird am 30.11.2026 eingezogen“), und der
`ERechnungParser` ignoriert den Zahlungsart-Code der E-Rechnung.

## Ziel

Lastschrift-Belege tauchen nicht mehr unter offen/überfällig auf. Eine Einstellung entscheidet, ob sie sofort als
bezahlt gelten oder bis zum Abbuchungsdatum den eigenen Zustand „wird eingezogen“ haben und danach als bezahlt.

Nicht im Umfang: Zahlungsabgleich mit Kontoauszügen, Vorgabe „bucht per Lastschrift ab“ am Korrespondenten,
weitere Zahlungsarten (Kreditkarte, PayPal), Export-Spalte für die Zahlungsart.

## 1. Erkennung und Speicherung

### Tag-Eigenschaft `IstLastschriftTag`

- Neue Spalte `Tag.IstLastschriftTag` (bool, Vorgabe `false`).
- Höchstens ein Tag trägt sie. Wer sie einem Tag gibt, nimmt sie dem bisherigen (wie `IstInbox` in
  `TagVerwaltung`).
- Ein Tag hat höchstens eine Sonderform: Inbox, Zahlung oder Lastschrift. `TagVerwaltung` lehnt Kombinationen mit
  `Fehler.Ungueltig` ab.
- `TagDto`, `TagAendernDto` und `TagKurzDto` bekommen das Feld `IstLastschriftTag`.

### Migration

Eine EF-Migration mit SQL-Datenteil:

1. Spalte `IstLastschriftTag` anlegen.
2. Gibt es einen Tag, dessen Name ohne Beachtung der Groß-/Kleinschreibung „lastschrift“ lautet: `IstLastschriftTag =
   true`, `IstZahlungsTag = false`, `IstInbox = false`. Name, Farbe und Matching bleiben.
3. Sonst einen Tag anlegen: Name „Lastschrift“, Farbe `lila`, `IstSystem = false`, Matching `Regex`, nicht
   groß-/kleinschreibungsempfindlich, Muster:
   `per (sepa-)?lastschrift|lastschrifteinzug|lastschriftverfahren|mandatsreferenz|wird .{0,40}(abgebucht|eingezogen)`
4. Einstellung `allgemein.lastschriftModus` mit dem Wert `SofortBezahlt` anlegen, falls sie fehlt.

Die feste ID des angelegten Tags kommt nicht nach `SystemIds`, denn ein übernommener Tag behält seine eigene ID.
Code findet den Lastschrift-Tag immer über `IstLastschriftTag`.

### Erkennung beim Import

- **Text:** Das vorhandene Tag-Matching im `ZuordnungSchritt` (Reihenfolge 700) setzt den Lastschrift-Tag wie jeden
  anderen Tag mit Matching. Dafür ist nichts Neues nötig.
- **E-Rechnung:** `ERechnungParser` liest `InvoiceDescriptor.PaymentMeans.TypeCode`. Bei
  `PaymentMeansTypeCodes.SEPADirectDebit` (59) oder `PaymentMeansTypeCodes.DirectDebit` (49) setzt er das neue Feld
  `ExtraktionsErgebnis.Lastschrift = true`. Das Feld kommt über den `VerarbeitungsKontext` zum `ZuordnungSchritt`.
  Der setzt den Lastschrift-Tag dann unabhängig vom Text, sofern es einen Tag mit `IstLastschriftTag` gibt.
- **Abbuchungsdatum:** `ZahlungszielErkenner.Faelligkeit` erkennt zusätzlich:
  - „wird am 30.11.2026 (per Lastschrift) eingezogen/abgebucht“
  - „Die Belastung erfolgt (frühestens) am 03.11.26“
  - „Abbuchung/Einzug am 30.11.2026“

  Das Datum gilt als Fälligkeit, und es bleibt die Regel „das späteste Datum gewinnt“. Ohne Datum liefert er
  weiter `null`, der vorhandene Negativ-Test mit „Zahlung per Lastschrift“ bleibt also grün.

### Bestand nachtaggen

Einmaliger Job nach dem Start, wenn die Einstellung `wartung.lastschriftNachgetaggt` fehlt:

- Er liest den Tag mit `IstLastschriftTag` und wendet dessen Matching auf den `Volltext` aller nicht gelöschten
  Belege an, die den Tag noch nicht haben.
- Treffer bekommen einen `BelegTag`. `GesetztAm` ist der Zeitpunkt des Jobs, `GesetztVonId` bleibt leer, wie bei
  Tags aus der Pipeline.
- Am Ende setzt er `wartung.lastschriftNachgetaggt = true`. Läuft er abgebrochen, wird er beim nächsten Start
  wiederholt. Er ist idempotent, weil vorhandene Tags übersprungen werden.
- Vorhandene E-Rechnungen werden nicht neu geparst, sie laufen nur über den Text.

## 2. Zahlstatus und Einstellung

### Einstellung

`allgemein.lastschriftModus` mit den Werten `SofortBezahlt` (Vorgabe) und `WirdEingezogen`. Sie steht in der Gruppe
„Allgemein“ und wird über `IEinstellungen` gelesen.

### Regel

Z = Beleg hat einen Zahlungs-Tag, L = Beleg hat den Lastschrift-Tag, F = `Faelligkeitsdatum`, D = Beleg ist Dublette.

| Zahlstatus       | Bedingung                                                             |
|------------------|-----------------------------------------------------------------------|
| `Bezahlt`        | Z, oder L und (Modus `SofortBezahlt` oder F ist null oder F ≤ heute)    |
| `WirdEingezogen` | nicht Z, L, Modus `WirdEingezogen`, F > heute                           |
| `Offen`          | nicht Z, nicht L, nicht D                                               |
| `Ueberfaellig`   | `Offen` und F < heute                                                  |

Dubletten sind wie bisher weder offen noch überfällig. Für bezahlt und wird eingezogen spielt die Dubletten-Eigenschaft
keine Rolle, genau wie heute bei bezahlt.

Der Zustand wird bei jeder Abfrage ausgerechnet. Es gibt keine gespeicherte Spalte und keinen Hintergrund-Job, der
Zustände umschreibt.

### Eine Stelle für die Regel

Heute wird „bezahlt = hat Zahlungs-Tag“ an sechs Stellen ausgewertet:

- `BelegAbfragen.NurBezahlte`/`NurOffene`
- `AuswertungsDienst.OffeneRechnungen`
- `BelegAbfrageDienst` (Mapping, Zeile ~563)
- `KorrespondentDienst` (Zeilen ~405 und ~445)
- `SuchDienst` (Zeile ~102)

Neu ist die statische Klasse `ZahlstatusRegel` in `Biber.Invoice.Infrastructure/Module/Belege/Lesen` mit zwei
Teilen:

- `Expression<Func<Beleg, bool>>`-Bausteine `Bezahlt(modus, heute)`, `WirdEingezogen(modus, heute)`, `Offen()` und
  `Ueberfaellig(heute)`, die EF in SQL übersetzen kann.
- `Zahlstatus? Ermitteln(bool zahlungsTag, bool lastschriftTag, DateOnly? faellig, bool dublette,
  LastschriftModus modus, DateOnly heute)` für das Mapping in den Speicher. Sie liefert `null` für eine Dublette,
  die weder bezahlt ist noch eingezogen wird. Das entspricht dem heutigen Verhalten, bei dem eine solche Dublette
  weder offen noch bezahlt ist. Das DTO-Feld ist deshalb nullable.

Das neue Enum `LastschriftModus` (`SofortBezahlt`, `WirdEingezogen`) liegt in `Biber.Invoice.Domain/Enums`.

Alle sechs Stellen nutzen danach diese Klasse. `BelegAbfragen.MitZahlstatus`/`MitAnsicht` bekommen den Modus als
Parameter.

Die Skonto-Kachel und der Skonto-Hinweis gelten nur für `Offen`. Damit fallen Lastschrift-Belege dort automatisch
heraus.

### API

- Das Enum `Zahlstatus` bekommt den Wert `WirdEingezogen`. Der Filter `zahlstatus=wirdEingezogen` wirkt über
  `MitZahlstatus`.
- Listen- und Detail-DTOs (`BelegLeseDtos`) bekommen das Feld `Zahlstatus? Zahlstatus`. `bool Ueberfaellig` bleibt
  bestehen, damit vorhandene Aufrufer weiter funktionieren.
- `DashboardDto` bekommt `DashboardKennzahlDto WirdEingezogen` mit Anzahl und Brutto-Summe der Rechnungen im
  Zustand `WirdEingezogen`.
- Die OpenAPI-Datei `docs/api/openapi.json` und `frontend/src/api/schema.d.ts` werden neu erzeugt.

## 3. Oberfläche

- **Tag-Dialog** (`features/tags/BearbeitenDialog.tsx`): Die Auswahl `sonderform` bekommt den Wert `lastschrift`
  („Lastschrift-Tag“). `TagTabelle` zeigt „Lastschrift-Tag“ an.
- **Einstellungen → Allgemein:** Auswahl „Lastschrift-Belege“ mit „Sofort bezahlt“ und „Wird eingezogen, danach
  bezahlt“. Ein kurzer Hilfetext erklärt, dass ohne erkanntes Abbuchungsdatum immer „bezahlt“ gilt.
- **Belegliste** (Tabelle, Karten, mobil):
  - `faelligText` zeigt bei `WirdEingezogen` „TT.MM.JJJJ · Einzug“.
  - `laufendesSkonto` prüft `beleg.zahlstatus === 'Offen'` statt die Zahlungs-Tags selbst auszuwerten.
- **Filter Zahlstatus:** `zahlstatusWerte` und `zahlstatusText` bekommen „wird eingezogen“.
- **Dashboard:** Die Karte „Offen & überfällig“ (`OffenKarte.tsx`) bekommt eine Zeile „Wird eingezogen · Anzahl ·
  Summe“ mit Link auf `/belege?zahlstatus=WirdEingezogen`. Sie erscheint nur, wenn die Anzahl größer als 0 ist. Das
  Kachel-Raster mit sechs Kacheln bleibt unverändert.
- **Beleg-Detail:** Wo heute „überfällig“ steht, steht bei `WirdEingezogen` „wird am TT.MM.JJJJ eingezogen“.
- **Korrespondenten-Detail:** Die Offen-Summen nutzen `ZahlstatusRegel`.
- **MCP** (`BelegTools`): Die Tools geben `zahlstatus` aus und nehmen „wirdEingezogen“ als Filter an.

## 4. Tests

Unit (`Biber.Invoice.UnitTests`):

- `ZahlstatusRegel.Ermitteln`: alle Kombinationen aus Z, L, Modus, F (gestern, heute, morgen, null) und Dublette,
  einschließlich `null` für eine offene Dublette.
- `ZahlungszielErkenner`: die neuen Formulierungen als Positiv-Fälle. Die vorhandenen Negativ-Fälle bleiben.
- Muster des Lastschrift-Tags: Treffer („Der Betrag wird am 30.11.2026 per Lastschrift eingezogen“, „Mandatsreferenz:
  …“) und Nicht-Treffer („Zahlung per Überweisung“, „Lastschrift nicht möglich“).
- `ERechnungParser`: CII-Datei mit `TypeCode` 59 liefert `Lastschrift = true`, mit 58 liefert sie `false`.

Integration (`Biber.Invoice.IntegrationTests`):

- Migration mit und ohne bestehenden Tag „Lastschrift“, einschließlich eines bisherigen Zahlungs-Tags.
- Nachtaggen: Treffer bekommen den Tag, der zweite Lauf ändert nichts, das Merkmal wird gesetzt.
- `TagVerwaltung`: zwei Sonderformen werden abgelehnt, die Eigenschaft wandert von einem Tag zum anderen.
- Pipeline: E-Rechnung mit Code 59 ohne Lastschrift-Text bekommt den Tag.
- Belegliste, Zähler, Dashboard und Korrespondenten-Summen in beiden Modi.

Frontend (Vitest):

- `faelligText` und `laufendesSkonto` mit `WirdEingezogen`.
- Filterleiste mit dem neuen Wert.
- Tag-Dialog mit der Sonderform „Lastschrift-Tag“.
- Zeile in der `OffenKarte`.

## Entscheidungen

| Frage                                | Entscheidung                                                       |
|--------------------------------------|--------------------------------------------------------------------|
| Verhalten                            | Einstellung: sofort bezahlt (Vorgabe) oder wird eingezogen → bezahlt |
| Speicherort                          | Tag-Eigenschaft `IstLastschriftTag` (passt zu R4-5)                 |
| Ohne erkannte Fälligkeit             | sofort bezahlt                                                     |
| Bestand                              | einmaliges Nachtaggen über den Volltext                            |
| Dashboard                            | Zeile in „Offen & überfällig“, keine eigene Kachel                 |

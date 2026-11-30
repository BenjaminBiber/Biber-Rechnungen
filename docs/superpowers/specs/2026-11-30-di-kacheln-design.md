# Erkannte Felder auf dem Beleg (DI-Kacheln)

Stand: 2026-11-30 · Status: abgestimmt, Umsetzung offen · Plan: `docs/superpowers/plans/2026-11-30-di-kacheln.md`

## Problem

Bei Belegen, die Document Intelligence (DI) ausliest, sieht man heute nur das Ergebnis unserer Abbildung: Die
Ansicht „Erkannte Felder“ im Panel „Original“ ist eine Tabelle mit acht Kopffeldern. Man sieht nicht, **wo** DI
etwas auf dem Blatt erkannt hat, und auch nicht die Felder, die wir nicht übernehmen (z. B. `PurchaseOrder`,
`CustomerId`, `BillingAddress`). Erkennungsfehler lassen sich so nur raten.

Ursache: `DocumentIntelligenceClient.AnalysierenAsync` bildet das `AnalyzeResult` sofort auf ein
`ExtraktionsErgebnis` ab und verwirft die Rohantwort samt Koordinaten.

## Ziel

Eine Ansicht wie im Azure Document Intelligence Studio: das Blatt mit farbigen Kacheln für alles, was DI erkannt
hat. Ein Klick auf eine Kachel oder einen Listeneintrag zeigt **alle** Werte des Elements. Umschaltbar sind drei
Ebenen: Felder, Tabellen und Text.

Nicht im Umfang:

- Werte aus der Ansicht in den Beleg übernehmen. Die Ansicht dient nur zur Einsicht.
- Wörter, Auswahlmarkierungen und Schlüssel-Wert-Paare von DI. Die Text-Ebene zeigt nur Zeilen.
- Ein Betrachter für das rohe JSON. Die Rohdatei lässt sich im Tab „Dateien“ herunterladen.
- Den Altbestand automatisch nachziehen. Alte Belege bekommen die Kacheln nur über „Erneut auslesen“.
- Die mobile Ansicht.
- E-Rechnungen (XRechnung, ZUGFeRD), weil sie keine Koordinaten haben.

## 1. Rohantwort speichern

### Client

- `AnalysierenAsync` gibt neben dem `ExtraktionsErgebnis` auch die Rohantwort als UTF-8-JSON zurück (`byte[]`,
  erzeugt mit `ModelReaderWriter.Write(AnalyzeResult)`). Dafür gibt es den neuen Rückgabetyp
  `DiAuslesung(ExtraktionsErgebnis Extraktion, byte[] Rohantwort)`.
- `Abbilden(AnalyzeResult)` bleibt unverändert.

### Ablage als abgeleitete Datei

- Neue Rolle `DateiRolle.DiAnalyse`. Die Spalte `Rolle` ist ein String mit höchstens 20 Zeichen, daher ist keine
  Migration nötig.
- `DocumentIntelligenceSchritt` legt nach erfolgreicher Analyse die Rohantwort gzip-komprimiert unter
  `Pfade:Daten/di-analyse/{belegId}.json.gz` ab. Das geschieht wie bei `KositSchritt.VisualisierungAblegenAsync`:
  - Die vorhandene `BelegDatei` mit Rolle `DiAnalyse` wird wiederverwendet oder neu angelegt.
  - Gesetzt werden `Pfad`, `MimeType = "application/gzip"`, `Sha256` der komprimierten Bytes, `Groesse` und
    `AbgelegtAm`.
  - Jeder DI-Lauf überschreibt die Datei.
- Scheitert das Ablegen (z. B. ein E/A-Fehler), schreibt der Schritt eine Warnung ins Log und läuft weiter. Die
  Extraktion hängt nicht an den Kacheln.
- Die Datei ist abgeleitet:
  - `IntegritaetsPruefer` prüft sie nicht (er prüft nur `Original` und `EingebettetesXml`).
  - `AufbewahrungsDienst` löscht sie mit dem Beleg, die Liste der abgeleiteten Rollen bekommt dafür `DiAnalyse`.
  - `BelegDateiQuelle` findet sie ohne Änderung unter `Pfade:Daten`.
- Andere Schritte, die DI überspringen (E-Rechnung, Seitenlimit, Monatslimit), lassen eine vorhandene Datei
  stehen.

## 2. Endpunkt `GET /api/belege/{id}/di-analyse`

- Leserecht wie die übrigen Beleg-Lesezugriffe. Die Route steht in `ApiRouten.Belege.DiAnalyse`.
- **404**, wenn der Beleg, die `BelegDatei` mit Rolle `DiAnalyse` oder die Datei auf der Platte fehlt.
- **500** mit Log-Eintrag, wenn die Datei sich nicht entpacken oder lesen lässt.
- Ablauf: Datei laden, entpacken, `ModelReaderWriter.Read<AnalyzeResult>` aufrufen, dann
  `DiAnalyseProjektion.Projizieren(AnalyzeResult)` (eine reine Funktion in einer eigenen Klasse).

### DTO `DiAnalyseDto`

| Feld | Inhalt |
| --- | --- |
| `analysiertAm` | `AbgelegtAm` der Datei |
| `modell`, `apiVersion` | aus dem `AnalyzeResult` |
| `konfidenzSchwelle` | `PruefEinstellungen.KonfidenzSchwelle` (Standard 0,8), wie bei der `KonfidenzPruefung` |
| `seiten[]` | `nummer`, `breite`, `hoehe`, `einheit` (`inch`/`pixel`), `winkel` |
| `felder[]` | Feldbaum, siehe unten |
| `tabellen[]` | `zeilen`, `spalten`, `bereiche[]`, `zellen[]` |
| `zeilen[]` | Textzeilen: `text`, `seite`, `polygon` |

**Feld** (`DiFeldDto`, rekursiv):

- `name`: DI-Name, z. B. `InvoiceTotal`. Bei Listeneinträgen ist das der Index, z. B. `[2]`.
- `pfad`: eindeutiger Pfad, z. B. `Items[2].Amount`. Er dient als Schlüssel für Auswahl und Farbe.
- `typ`: der `DocumentFieldType` in Kleinbuchstaben, z. B. `string`, `date`, `currency`, `address`, `list`,
  `dictionary`.
- `text`: `Content`, also der erkannte Text auf dem Blatt.
- `wert`: der typisierte Wert, lesbar formatiert. Datum als ISO, Betrag als `1234.50 EUR`, Adresse einzeilig,
  Zahl invariant. Bei `list` und `dictionary` ist er `null`.
- `wertDetails[]`: alle Bestandteile zusammengesetzter Werte als Paare aus `schluessel` und `wert`:
  - Währung: `Amount`, `CurrencyCode`, `CurrencySymbol`
  - Adresse: `HouseNumber`, `Road`, `PostalCode`, `City`, `State`, `CountryRegion`, `StreetAddress`, `Unit`,
    `CityDistrict`, `PoBox` u. a.

  Leere Bestandteile entfallen.
- `konfidenz`: Zahl oder `null`.
- `bereiche[]`: je `seite` und `polygon`. Das Polygon ist eine Punktliste mit x/y, auf 0..1 normiert durch
  Seitenbreite bzw. -höhe.
- `verwendetFuer`: unser Feld, in das der Wert einfließt, sonst `null`. Siehe Tabelle unten.
- `kinder[]`: Einträge von `list` bzw. `dictionary`.

**Tabelle**: Die Zellen haben `zeile`, `spalte`, `zeilenSpan`, `spaltenSpan`, `art` (`columnHeader`, `rowHeader`,
`content` …), `text` und `bereiche[]`, alles normiert wie bei den Feldern.

### Zuordnung „verwendet für“

Die Zuordnung ist eine feste Tabelle in `DiAnalyseProjektion`, direkt neben `DocumentIntelligenceClient.Abbilden`
gepflegt. Sie besagt, dass das Feld in unser Feld **einfließt**. Heuristiken wie das Aufteilen von Positionen
oder Kopfzeilen aus dem Volltext können den Wert verändern.

| DI-Feld | verwendet für |
| --- | --- |
| `InvoiceId` | Rechnungsnummer |
| `InvoiceDate` | Rechnungsdatum |
| `DueDate` | Fälligkeitsdatum |
| `ServiceDate` | Leistungsdatum |
| `ServiceStartDate` / `ServiceEndDate` | Leistung von / bis |
| `SubTotal` | Netto |
| `TotalTax` | Steuer |
| `InvoiceTotal` | Brutto, Währung |
| `TaxDetails` (`Rate`, `NetAmount`, `Amount`) | Steuerzeilen (Satz, Netto, Steuer) |
| `Items` (`Description`, `Quantity`, `Unit`, `UnitPrice`, `Amount`, `TaxRate`, `ProductCode`) | Positionen (Bezeichnung, Menge, Einheit, Einzelpreis, Gesamt, Steuersatz, Artikelnummer) |
| `VendorName` / `VendorAddress` / `VendorTaxId` | Aussteller / Anschrift / USt-IdNr. bzw. Steuernummer |
| `PaymentDetails` (`IBAN`, `SWIFT`) | Bankverbindung Aussteller (IBAN, BIC) |
| `CustomerName` / `CustomerAddress` | Empfänger / Anschrift Empfänger |

## 3. Frontend

### Einstieg im Panel „Original“ (`Viewer.tsx`)

- **„Analyse vorhanden“** heißt: `beleg.dateien` enthält eine Datei mit der Rolle `DiAnalyse`.
- **Ist eine Analyse vorhanden** und das Original ein PDF oder Bild, gibt es zwei Einstiege:
  - einen Icon-Knopf „Erkannte Felder auf dem Beleg“ in den Panel-Aktionen
  - im Modus „Erkannte Felder“ über der bisherigen Tabelle den Knopf „Auf dem Beleg anzeigen“

  Beide öffnen die Großansicht.
- **Fehlt die Analyse und ist `beleg.extraktion.quelle === 'DocumentIntelligence'`**, steht im Modus „Erkannte
  Felder“ über der Tabelle ein Hinweis: „Die Antwort von Document Intelligence wurde für diesen Beleg noch nicht
  gespeichert. Erneut auslesen verbraucht DI-Seiten und ersetzt Kopfdaten und Positionen durch das neue
  Ergebnis.“ (Das stimmt: `ExtraktionUebernehmenSchritt` überschreibt sie.) Daneben steht der
  Knopf „Erneut auslesen“. Er nutzt dieselbe Logik wie `MehrMenue` (`aenderungenSpeichern`, dann
  `useErneutAuslesen`, Toasts). Die Funktion wird dafür aus `MehrMenue` herausgezogen und von beiden Stellen
  genutzt.
- Belege aus anderen Quellen bekommen weder Einstieg noch Hinweis. Die bisherige Tabelle bleibt für alle Belege.

### API

- `useDiAnalyse(belegId, aktiv)` in `api/belege.ts`. Abgefragt wird nur bei geöffneter Großansicht.
- Typen kommen aus `gen:api`. Eine 404 wird zu `null`.

### Großansicht `DiAnalyseDialog`

Ein Vollbild-Dialog (Radix Dialog) und keine eigene Route. Das Formular im Tab „Daten“ und ungespeicherte
Änderungen bleiben so unberührt.

- **Kopf:** Dateiname, „analysiert am …“, Modell, Schließen.
- **Links das Blatt:**
  - `PdfSeite` bzw. das Bild mit Seitennavigation, Zoom (wie im Viewer, auch Strg/Umschalt + Mausrad) und
    Drehen.
  - Über der Seite liegt eine absolut positionierte SVG-Ebene mit `viewBox="0 0 1 1"` und
    `preserveAspectRatio="none"`. Die normierten Polygone werden so direkt gezeichnet.
  - Seite und Ebene stecken im selben Container. Gedreht wird per CSS-`transform` an diesem Container und nicht
    über die `rotate`-Eigenschaft von react-pdf. So bleiben die Kacheln deckungsgleich.
- **Rechts:**
  - ein Filterfeld, das in Name, Pfad, Text, Wert und „verwendet für“ sucht
  - die Reiter **Felder | Tabellen | Text**
  - die Liste des aktiven Reiters und darunter die Details des gewählten Elements

### Kacheln

- Gezeichnet wird nur die Ebene des aktiven Reiters, auf der angezeigten Seite.
- **Felder:**
  - Je Feld der obersten Ebene ein halbtransparentes Polygon mit farbigem Rand.
  - Die Farbe kommt aus einer festen Palette mit sechs Tönen aus den Design-Tokens. Sie wird stabil über den
    DI-Namen gewählt, so hat `InvoiceTotal` immer dieselbe Farbe. In der Liste steht derselbe Farbpunkt.
  - Listen wie `Items` zeigen je Eintrag eine Kachel. Ist ein Eintrag gewählt, erscheinen zusätzlich seine
    Unterfelder als Kacheln.
- **Tabellen:** Umriss jeder Tabelle in einer Farbe, Zellen als feines Raster. Kopfzellen sind kräftiger.
- **Text:** Jede Zeile ist eine dezente, graue Kachel.
- Die gewählte Kachel ist kräftiger gefüllt, beim Überfahren mit der Maus etwas kräftiger.
- Kacheln sind nur für die Maus gedacht (`aria-hidden`). Für Tastatur und Screenreader führt der Weg über die
  Liste, deren Einträge Knöpfe sind.

### Liste und Auswahl

- Kachel und Listeneintrag heben sich beim Überfahren gegenseitig hervor.
- Ein Klick auf eine Kachel wählt das Element aus, und die Liste scrollt hin. Ein Klick auf einen Listeneintrag
  wählt es aus, und das Blatt springt auf die Seite des ersten Bereichs.
- **Reiter Felder:**
  - aufklappbarer Baum mit Farbpunkt, DI-Name, Kurzwert und Konfidenz
  - Unter der Schwelle `konfidenzSchwelle` ist die Konfidenz orange.
  - „→ Rechnungsnummer“ erscheint, wenn `verwendetFuer` gesetzt ist.
  - Felder ohne Bereich tragen den Vermerk „ohne Position“ und haben keine Kachel.
- **Reiter Tabellen:** „Tabelle 1 · 5 × 7 · Seite 1“.
- **Reiter Text:** Zeilen nach Seiten gruppiert.

### Details

- **Feld:**
  - DI-Name, Pfad, „verwendet für“, Typ, erkannter Text, Wert, alle `wertDetails`, Konfidenz und Seite(n)
  - Zu jedem Wert ein Kopieren-Knopf.
  - Bei `list` und `dictionary` zeigen die Details die Kinder als Baum mit denselben Angaben.
- **Tabelle:**
  - Raster aller Zellen mit Spans, die Kopfzellen hervorgehoben.
  - Ein Klick auf eine Zelle hebt ihre Kachel auf dem Blatt hervor.
- **Textzeile:** Text, Seite und ein Kopieren-Knopf.

### Zustände

- Während des Ladens erscheint ein Skelett.
- Bei 404 (die Analyse wurde zwischenzeitlich entfernt) erscheint der Hinweis aus „Einstieg“.
- Bei anderen Fehlern erscheint „Die Analyse konnte nicht geladen werden.“ Die übrige Seite bleibt bedienbar.

### Tab „Dateien“

`rollenNamen` bekommt `DiAnalyse: 'DI-Analyse'`. Die Datei zeigt den Chip „abgeleitet“ und lässt sich als
`.json.gz` herunterladen.

## 4. Koordinaten und Randfälle

- **Einheiten:** DI liefert Polygone in Seiteneinheiten, `inch` bei PDF und `pixel` bei Bildern. Die Projektion
  teilt durch `Width` bzw. `Height` der Seite. Das Frontend kennt keine Einheiten.
- **Gedrehte Seiten:** Die Kacheln müssen deckungsgleich auf PDF-Seiten mit `/Rotate` und auf Handyfotos mit
  EXIF-Ausrichtung liegen. Das wird mit passenden Dateien aus `Beispiel-Rechnungen/` geprüft. Weichen die
  Koordinaten ab, gleicht `DiAnalyseProjektion` sie anhand der Seitenmaße aus, das Frontend bleibt einheitenfrei.
- **Mehrseitige Felder:** Ein Feld mit mehreren `BoundingRegions` erscheint auf jeder betroffenen Seite.
- **Veraltete Analyse:** Die Ansicht zeigt, was DI zum Zeitpunkt „analysiert am“ erkannt hat, auch wenn der Beleg
  danach von Hand korrigiert wurde. Das ist gewollt, es geht um Einsicht in die Erkennung.
- **Aufteilen:** Teilbelege laufen erneut durch die Pipeline und bekommen dabei eine eigene Analyse.
- **Größe:** Die Antwort enthält keine Wörter und Spans, die Zahl der Zeilen-Polygone ist für SVG unkritisch.

## 5. Tests

### Backend

- **Unit-Tests `DiAnalyseProjektion`** gegen kleine, handgemachte Antworten (`Testdateien/di/analyse-pdf.json`, `analyse-bild.json`):
  - Normierung der Polygone (alle Werte in 0..1, Stichprobe gegen handgerechneten Wert)
  - Feldbaum mit Pfaden (`Items[0].Amount`)
  - lesbarer Wert und `wertDetails` für Währung, Datum und Adresse
  - `verwendetFuer` für zugeordnete und nicht zugeordnete Felder
  - Tabellenzellen mit Spans
  - Textzeilen
  - Bild-Antwort mit Einheit `pixel`
- **Integrationstest `DiAnalyseAblageTests`** (Pipeline mit `FakeDiClient` und seiner `Rohantwort`):
  - Nach dem Lauf existieren die `BelegDatei` mit Rolle `DiAnalyse` und die `.json.gz`.
  - Ein zweiter Lauf überschreibt sie, statt eine zweite anzulegen.
  - Ein Ablagefehler lässt die Extraktion durchlaufen.
- **Integrationstest Endpunkt:**
  - 200 mit DTO
  - 404 ohne Analyse und 404 bei fehlender Datei
  - 500 bei kaputter Datei
- **Aufbewahrung:** Löschen räumt die Datei mit weg.

### Frontend (Vitest)

- Die SVG-Ebene zeichnet ein normiertes Polygon an der erwarteten Stelle, auch gedreht.
- Klick auf eine Kachel wählt den Listeneintrag. Klick auf einen Listeneintrag wechselt die Seite und hebt die
  Kachel hervor.
- Der Filter grenzt die Liste ein.
- Ohne Analyse und mit Quelle DI erscheinen Hinweis und Knopf. Bei anderer Quelle erscheint nichts.
- Der Reiterwechsel tauscht die gezeichnete Ebene.

### Mocks

Für `preview:mock` gibt es eine Mock-Analyse passend zu einer Mock-PDF in `src/mocks`.

## 6. Doku

- `docs/verfahrensdokumentation/verfahrensdokumentation.md`, Abschnitt Auslesen: Die Antwort von Document
  Intelligence wird als abgeleitete Datei gespeichert (nicht steuerlich maßgeblich, mit dem Beleg gelöscht) und
  dient der Einsicht in die Erkennung.
- `docs/api/openapi.json` neu erzeugen, dann `npm run gen:api`.

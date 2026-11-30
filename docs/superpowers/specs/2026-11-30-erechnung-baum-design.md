# Inhalt der E-Rechnung als Baum

Stand: 2026-11-30 · Status: abgestimmt, Umsetzung offen · Plan: `docs/superpowers/plans/2026-11-30-erechnung-baum.md`

## Problem

Bei E-Rechnungen (XRechnung, ZUGFeRD, Factur-X) zeigt die Ansicht „Erkannte Felder“ im Viewer nur eine Tabelle mit
rund zehn Kopffeldern, die wir übernommen haben. Was sonst in der XML steht – Positionen im Detail, Zahlungsangaben,
Referenzen, EXTENDED-Felder, Anhänge –, sieht man nur über die KoSIT-Visualisierung, und die zeigt auch nicht alles
und nicht, aus welchem Element ein Wert kommt.

## Ziel

Im Modus „Erkannte Felder“ ersetzt bei E-Rechnungen ein Baum die Tabelle. Der Baum zeigt die XML **1:1**: jedes
Element und jedes Attribut, nichts weggelassen. Wo EN 16931 einen Begriff festlegt, steht die deutsche Bezeichnung
mit der Nummer daneben (BT-1 Rechnungsnummer, BG-4 Verkäufer). Elemente, die in den Beleg übernommen werden, tragen
„→ Rechnungsnummer“, „→ Brutto“ usw. wie die DI-Kacheln. Belege ohne E-Rechnung bleiben unverändert.

Die Bezeichnungen kommen aus der offiziellen KoSIT-Visualisierung, die der Sidecar schon enthält: Ihre Stylesheets
bilden die Rechnung ins semantische Modell ab und schreiben an jedes Modellelement den **exakten Quellpfad**
(`xr:src`, z. B. `/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID`). Damit ist die Zuordnung ein
Textvergleich der Pfade und keine Schätzung. Die Stylesheets selbst nachzubauen geht nicht: Die Muster enthalten
XPath-2-Prädikate (`following-sibling`, `exists()`, Sequenzen).

Berechnet wird bei jedem Aufruf aus der gespeicherten XML. Es entsteht keine neue Datei, alte Belege funktionieren
sofort.

## 1. Sidecar: `POST /begriffe`

Neue Route in `docker/kosit` neben `/validate` und `/visualize`.

- Eingabe: die XML (Body, höchstens 20 MB wie bisher).
- Ablauf: sicher parsen (derselbe SAX-Parser wie `/visualize`), Stylesheet nach dem Wurzelelement wählen
  (`cii-xr.xsl`, `ubl-invoice-xr.xsl`, `ubl-creditnote-xr.xsl`), ins semantische Modell transformieren. Dann jedes
  Modellelement mit `xr:id` und `xr:src` ausgeben.
- Bezeichnung: aus `xsl/l10n/de.xml` der Visualisierung, Schlüssel `xr:<lokaler Name des Modellelements>`
  (z. B. `xr:Invoice_number` → „Rechnungsnummer“). Die Datei wird beim Start einmal gelesen. Fehlt ein Eintrag, ist
  die Bezeichnung leer.
- Antwort `200`, `application/xml; charset=utf-8`:

  ```xml
  <begriffe>
    <begriff id="BT-1" bezeichnung="Rechnungsnummer" src="/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID"/>
  </begriffe>
  ```

- Nicht darstellbar (kein XML, DOCTYPE, unbekanntes Wurzelelement, Fehler in der Transformation) → `422` (Text),
  leerer Body → `400`, wie bei `/visualize`.
- Umsetzung in Java ohne neue Abhängigkeit: Modell als `XdmNode` (wie in `Visualisierung.erzeugeHtml`), Ausgabe
  mit `javax.xml.stream.XMLStreamWriter`. Neue Klasse `Begriffe` (Modell + Bezeichnungen → Bytes), die Route ruft
  sie über `Visualisierung` auf.
- `README.md` und `test.sh` bekommen die Route. Das Image muss neu gebaut werden.

Die Modellelemente für Gruppen (`xr:SELLER` usw.) tragen kein `xr:src`. Gruppen beschriftet deshalb das Backend
(Abschnitt 2.4).

## 2. Backend

### 2.1 Endpunkt `GET /api/belege/{id}/erechnung-inhalt`

- Route `ApiRouten.Belege.ERechnungInhalt`, Richtlinie `Lesen`, Eintrag in `ApiEndpunkte` und `docs/api/openapi.json`.
- Welche Datei: die neueste `BelegDatei` mit Rolle `EingebettetesXml`, sonst das `Original`, wenn dessen MIME-Typ
  XML ist (`/xml/i`, wie `istXml` im Frontend).
- `404` (Problem): Beleg unbekannt, keine XML-Datei oder Datei fehlt auf der Platte.
- `422` (Problem, „Die XML-Datei ist nicht lesbar.“): kein wohlgeformtes XML oder DOCTYPE.
- Sidecar nicht erreichbar, Timeout, 5xx → `200` mit Baum ohne BT-Bezeichnungen und
  `beschriftung = PruefdienstNichtErreichbar`. `422`/`413` vom Sidecar → `beschriftung = NichtUnterstuetzt`.
  Bei unbekannter Syntax wird der Sidecar gar nicht erst gefragt (`NichtUnterstuetzt`).

### 2.2 DTO (`Contracts/Dto/Belege/ERechnungInhaltDtos.cs`)

```csharp
public sealed record ERechnungInhaltDto(
    ERechnungSyntax Syntax,
    string Datei,                       // Dateiname der gelesenen XML
    DateiRolle Rolle,                   // EingebettetesXml oder Original
    ERechnungBeschriftung Beschriftung,
    int Elemente,                       // Anzahl der Elemente im Baum
    ERechnungKnotenDto Wurzel);

public sealed record ERechnungKnotenDto(
    string Pfad,                        // exakt im Format von xr:src
    string Name,                        // Name wie in der Datei, mit Präfix
    string? Wert,                       // Text bei Elementen ohne Kindelemente, getrimmt ("" wenn leer); sonst null
    IReadOnlyList<ERechnungAttributDto> Attribute,
    IReadOnlyList<ERechnungBegriffDto> Begriffe,
    string? VerwendetFuer,
    ERechnungAnhangDto? Anhang,
    IReadOnlyList<ERechnungKnotenDto> Kinder);

public sealed record ERechnungAttributDto(string Name, string Wert, IReadOnlyList<ERechnungBegriffDto> Begriffe);

public sealed record ERechnungBegriffDto(string Id, string Bezeichnung);   // "BT-1"/"BG-4"

public sealed record ERechnungAnhangDto(long Bytes, string? Dateiname, string? MimeType);
```

Neue Enums in `Domain/Enums` (und in `EnumTests`):
`ERechnungSyntax { Cii, UblRechnung, UblGutschrift, Unbekannt }`,
`ERechnungBeschriftung { Vollstaendig, PruefdienstNichtErreichbar, NichtUnterstuetzt }`.

### 2.3 Baum aus der XML (`ERechnungBaum`, rein)

- Lesen mit `XmlReader`: `DtdProcessing.Prohibit`, `XmlResolver = null`, Kommentare und Processing Instructions
  übersprungen. xmlns-Deklarationen sind keine Attribute im Baum. Sonst bleibt alles drin.
- `Name` ist der Name wie in der Datei (`XmlReader.Name`, mit Präfix; bei Default-Namespace ohne Präfix, z. B.
  `Invoice`). Intern merkt sich jeder Knoten zusätzlich Namespace und lokalen Namen.
- `Pfad` folgt `xr:src-path` aus `common-xr.xsl`: für jeden Vorfahren und das Element selbst `/Name`, dazu `[n]`
  (ab 1), **nur** wenn das Elternelement mehrere Kindelemente mit demselben `Name` hat. Attribute: Pfad des Elements
  + `/@Name`.
- Syntax aus dem Wurzelelement: CII-Namespace `urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100`,
  UBL Invoice-2 bzw. CreditNote-2; alles andere `Unbekannt` (z. B. ZUGFeRD 1).
- Anhänge: Elemente `AttachmentBinaryObject` (CII) und `EmbeddedDocumentBinaryObject` (UBL) bekommen keinen
  `Wert`, sondern `Anhang` mit der dekodierten Größe (aus der Base64-Länge), `@filename` und `@mimeCode`. Ihre
  Attribute stehen trotzdem in `Attribute`.

### 2.4 Bezeichnungen, Gruppen und „verwendet für“

- **BT aus dem Sidecar:** Jeder Begriff mit `src` = Pfad eines Knotens oder Attributs hängt dort an. Mehrere Begriffe
  je Pfad sind möglich.
- **Gruppen (BG), feste Tabelle `ERechnungGruppen`:** Schlüssel ist der Elementname (Namespace + lokaler Name) und die
  BG der nächsten beschrifteten Vorfahrengruppe (oder keine). So bekommt eine Anschrift im Verkäufer BG-5, im Käufer
  BG-8. Ein Nachlass oder Zuschlag zählt nach dem Kindelement `ChargeIndicator` (CII `udt:Indicator`, UBL
  `cbc:ChargeIndicator`): Dokumentebene BG-20/21, in einer Position BG-27/28, im Preis (BG-29) keine Gruppe.

  | BG | Bezeichnung | CII | UBL |
  | --- | --- | --- | --- |
  | 1 | Bemerkung zur Rechnung | `IncludedNote` (keine Gruppe) | – |
  | 2 | Prozesssteuerung | `ExchangedDocumentContext` | – |
  | 3 | Vorausgegangene Rechnung | `InvoiceReferencedDocument` (keine Gruppe) | `BillingReference` |
  | 4 | Verkäufer | `SellerTradeParty` | `AccountingSupplierParty` |
  | 5 / 8 / 12 | Postanschrift des Verkäufers / Käufers / Steuervertreters | `PostalTradeAddress` in BG-4 / BG-7 / BG-11 | `PostalAddress` in BG-4 / BG-7 / BG-11 |
  | 6 / 9 | Kontakt des Verkäufers / Käufers | `DefinedTradeContact` in BG-4 / BG-7 | `Contact` in BG-4 / BG-7 |
  | 7 | Käufer | `BuyerTradeParty` | `AccountingCustomerParty` |
  | 10 | Zahlungsempfänger | `PayeeTradeParty` | `PayeeParty` |
  | 11 | Steuervertreter des Verkäufers | `SellerTaxRepresentativeTradeParty` | `TaxRepresentativeParty` |
  | 13 | Lieferinformationen | `ApplicableHeaderTradeDelivery` | `Delivery` |
  | 14 / 26 | Rechnungszeitraum / Abrechnungszeitraum der Position | `BillingSpecifiedPeriod` (keine Gruppe / in BG-25) | `InvoicePeriod` (keine Gruppe / in BG-25) |
  | 15 | Lieferanschrift | `PostalTradeAddress` in BG-13 | `Address` in BG-13 |
  | 16 | Zahlungsanweisungen | `SpecifiedTradeSettlementPaymentMeans` | `PaymentMeans` |
  | 17 | Überweisung | `PayeePartyCreditorFinancialAccount` in BG-16 | `PayeeFinancialAccount` in BG-16 |
  | 18 | Zahlungskarte | `ApplicableTradeSettlementFinancialCard` in BG-16 | `CardAccount` in BG-16 |
  | 19 | Lastschrift | `PayerPartyDebtorFinancialAccount` in BG-16 | `PaymentMandate` in BG-16 |
  | 20 / 21 | Nachlass / Zuschlag auf Dokumentenebene | `SpecifiedTradeAllowanceCharge` (keine Gruppe) | `AllowanceCharge` (keine Gruppe) |
  | 22 | Gesamtbeträge | `SpecifiedTradeSettlementHeaderMonetarySummation` | `LegalMonetaryTotal` |
  | 23 | Umsatzsteueraufschlüsselung | `ApplicableTradeTax` (keine Gruppe) | `TaxSubtotal` (keine Gruppe) |
  | 24 | Rechnungsbegründende Unterlagen | `AdditionalReferencedDocument` (keine Gruppe) | `AdditionalDocumentReference` (keine Gruppe) |
  | 25 | Rechnungsposition | `IncludedSupplyChainTradeLineItem` | `InvoiceLine`, `CreditNoteLine` |
  | 27 / 28 | Nachlass / Zuschlag auf Positionsebene | `SpecifiedTradeAllowanceCharge` in BG-25 | `AllowanceCharge` in BG-25 |
  | 29 | Preiseinzelheiten | `SpecifiedLineTradeAgreement` in BG-25 | `Price` in BG-25 |
  | 30 | Umsatzsteuer der Position | `ApplicableTradeTax` in BG-25 | `ClassifiedTaxCategory` in BG-31 |
  | 31 | Artikelinformationen | `SpecifiedTradeProduct` in BG-25 | `Item` in BG-25 |
  | 32 | Artikeleigenschaften | `ApplicableProductCharacteristic` in BG-31 | `AdditionalItemProperty` in BG-31 |

  Namespaces: CII `ram` = `urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100`,
  `rsm` für `ExchangedDocumentContext`; UBL `cac` = `urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2`.
  „keine Gruppe“: Es gibt keinen beschrifteten Vorfahren.

- **„verwendet für“, feste Tabelle `ERechnungVerwendung`:** nach dem ersten Begriff eines Knotens, der in der
  Tabelle steht, passend zu `ERechnungParser.Abbilden`. Nur Elemente, keine Attribute. Bezeichnungen wie bei den
  DI-Kacheln:

  | Begriff | verwendet für |
  | --- | --- |
  | BT-1, BT-2, BT-3 | Rechnungsnummer, Rechnungsdatum, Belegart |
  | BT-5, BT-9 | Währung, Fälligkeitsdatum |
  | BT-72, BT-73, BT-74 | Leistungsdatum, Leistung von, Leistung bis |
  | BT-109, BT-110, BT-112 | Netto, Steuer, Brutto |
  | BT-20 | Skonto |
  | BT-25 | Bezugsrechnung |
  | BT-81 | Lastschrift (aus der Zahlungsart) |
  | BG-4 | Aussteller |
  | BT-27, BT-35, BT-38, BT-37, BT-40 | Aussteller: Name, Straße, PLZ, Ort, Land |
  | BT-31, BT-32, BT-43 | Aussteller: USt-IdNr., Steuernummer, E-Mail |
  | BT-84, BT-86 | Bankverbindung Aussteller: IBAN, BIC |
  | BG-7 | Empfänger |
  | BT-44, BT-50, BT-53, BT-52, BT-55 | Empfänger: Name, Straße, PLZ, Ort, Land |
  | BT-48, BT-58 | Empfänger: USt-IdNr., E-Mail |
  | BT-91 | Bankverbindung Empfänger: IBAN |
  | BG-23 | Steuerzeilen |
  | BT-116, BT-117, BT-119 | Steuerzeile: Netto, Steuer, Satz |
  | BG-25 | Positionen |
  | BT-126, BT-153, BT-154, BT-129, BT-130 | Position: Nr., Bezeichnung, Bezeichnung, Menge, Einheit |
  | BT-146, BT-131, BT-152 | Position: Einzelpreis, Gesamt, Steuersatz |
  | BT-155, BT-156, BT-157 | Position: Artikelnummer |
  | BG-32 | Position: Merkmale |
  | BG-20, BG-21 | Ab-/Zuschläge |

  Dazu ohne BT das EXTENDED-Element `ram:ApplicableTradePaymentDiscountTerms` → „Skonto“, weil der Parser daraus das
  strukturierte Skonto liest.

### 2.5 Leser und Projektion

- `ERechnungInhaltProjektion` (rein): XML-Bytes + Begriffe (oder keine) + Beschriftung → `ERechnungInhaltDto`.
- `ERechnungInhaltLeser` (DB, Platte, Sidecar): findet die Datei über `BelegDateiQuelle`, liest die Bytes, fragt
  den Sidecar und ruft die Projektion. Registrierung im `ERechnungModul`.
- `IKositClient` bekommt `BegriffeAsync(byte[] xml, CancellationToken ct)` → `IReadOnlyList<KositBegriff>?`:
  `null` bei `422`/`413` (nicht unterstützt), `KositNichtErreichbarException` wie bisher. Record
  `KositBegriff(string Id, string Bezeichnung, string Pfad)` in `Domain/Pipeline`.

## 3. Frontend

### 3.1 Einstieg (`Viewer.tsx`)

Im Modus „Erkannte Felder“ zeigt der Viewer bei `beleg.istERechnung && xmlDatei(beleg)` den `ERechnungBaum` statt
der Tabelle `ErkannteFelder`. Der Name des Modus bleibt. Liefert der Endpunkt `404`, erscheint wie bisher die
Tabelle.

### 3.2 API

`useERechnungInhalt(id, aktiv)` in `src/api/belege.ts`, Schlüssel `belegeKeys.erechnungInhalt(id)`, `404` →
`null`. `staleTime: Infinity`, wenn `beschriftung === 'Vollstaendig'`, sonst der Standard. So holt ein späterer
Aufruf die Bezeichnungen nach, wenn der Prüfdienst wieder läuft. `schema.d.ts` per `npm run gen:api`.

### 3.3 `ERechnungBaum` (`src/features/belege/detail/erechnung/`)

- **Kopf:** Syntax („CII“, „UBL Rechnung“, „UBL Gutschrift“), Profil (Wert des Knotens mit BT-24, gekürzt, voller
  Text im `title`), Anzahl Elemente, Quelle („eingebettete XML factur-x.xml“ bzw. „Original rechnung.xml“).
- **Hinweis** bei `beschriftung !== 'Vollstaendig'` (`role="status"`):
  - `PruefdienstNichtErreichbar`: „Der Prüfdienst ist nicht erreichbar. Der Inhalt erscheint ohne die deutschen
    Bezeichnungen der Einzelfelder.“
  - `NichtUnterstuetzt`: „Für dieses Format liefert der Prüfdienst keine Bezeichnungen (z. B. ZUGFeRD 1). Der Inhalt
    erscheint ohne Bezeichnungen.“
- **Leiste:** Filterfeld (Bezeichnung, BT/BG, Elementname, Wert, Attributwerte; ohne Groß-/Kleinschreibung). Treffer
  erscheinen mit ihren Vorfahren aufgeklappt, alles andere ist ausgeblendet. Ohne Treffer: „Keine Treffer“. Dazu
  „Alle auf“ und „Alle zu“.
- **Zeile:** eingerückt nach Tiefe. Pfeil-Button bei Knoten mit Kindern (`aria-expanded`). Auswahl-Button
  (`aria-pressed`) mit erster Bezeichnung, sonst dem Elementnamen in Mono; Chip(s) mit BT/BG; Wert gekürzt bzw.
  „Anhang · 12 KB“; Chip „→ Rechnungsnummer“, wenn `verwendetFuer` gesetzt ist.
- **Details** direkt unter der gewählten Zeile: Elementname, Pfad, alle Begriffe, voller Wert, Attribute (Name,
  Wert, Begriffe), Anhang (Größe, Dateiname, MIME-Typ). Pfad und Wert mit Kopierknopf wie in den DI-Details.
  Nochmal klicken schließt die Details.
- **Startzustand:** Aufgeklappt sind die Wurzel und alle Vorfahren von Knoten mit `verwendetFuer`, aber nichts in
  einer BG-25-Position und keine Position selbst.
- **Zustände:** Laden als Skeleton, Fehler als Alert mit dem Problem-Titel.
- Reine Logik (Filter, sichtbare Knoten, Startzustand, Größenangabe) in `baum.ts`, getestet ohne DOM.

### 3.4 Mocks

`GET /api/belege/{id}/erechnung-inhalt` im MSW-Handler: für E-Rechnungen ein Baum aus einer Fixture
(`src/mocks/fixtures/erechnungInhalt.ts`), gebaut aus den Belegdaten des Mocks (Nummer, Datum, Beträge, Aussteller,
Positionen) im CII-Aufbau, mit Begriffen, Gruppen und `verwendetFuer`. Für andere Belege `404`.

## 4. Tests

- **Sidecar:** `test.sh` prüft `/begriffe` für CII und UBL (BT-1 mit Pfad und „Rechnungsnummer“, 422 für kein XML
  und DOCTYPE, 400 für leeren Body). `KositSidecarTests`: `BegriffeAsync` liefert für `xrechnung-cii.xml` BT-1 mit
  `/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID` und „Rechnungsnummer“, für UBL den UBL-Pfad.
- **Backend, Unit:**
  - `ERechnungBaum`: Pfade mit und ohne Index, Default-Namespace (UBL), Attributpfade, Anhang statt Base64, DOCTYPE
    abgelehnt, Kommentare und xmlns weggelassen, Syntaxerkennung.
  - `ERechnungGruppen`: Verkäufer/Käufer mit Anschrift, Nachlass/Zuschlag nach Ebene und ChargeIndicator, Preis ohne
    Gruppe; CII und UBL.
  - `ERechnungInhaltProjektion` mit den Test-XMLs aus `Testdateien/erechnung`: Begriffe hängen am richtigen Knoten;
    die Knoten mit „Rechnungsnummer“, „Rechnungsdatum“ und „Brutto“ tragen genau die Werte, die `ERechnungParser`
    liest.
  - `KositClient.BegriffeAsync`: Antwort lesen, `422` → `null`.
- **Backend, Integration:** Endpunkt mit Fake-`IKositClient`: `200` mit Begriffen, eingebettete XML vor Original,
  `404` ohne XML, `422` bei kaputter XML, Prüfdienst weg → `PruefdienstNichtErreichbar`, `401` ohne Anmeldung.
  OpenAPI-Vertrag und `FakeKosit` in `KositSchrittTests` angepasst.
- **Frontend (Vitest):** `baum.ts` (Filter, Startzustand, Alle auf/zu); `ERechnungBaum` (Kopf, Hinweis, Auswahl mit
  Details, Kopieren); `Viewer` zeigt bei E-Rechnungen den Baum, bei DI-Belegen die Tabelle.
- **Browsercheck:** Mock-Server und, mit neu gebautem Sidecar, die XML-Beispiele aus `Beispiel-Rechnungen/`
  (kostet keine DI-Seiten).

## 5. Doku

Verfahrensdokumentation, Version 1.2: Die Ansicht zeigt den Inhalt der gespeicherten XML vollständig, mit den
Bezeichnungen der KoSIT-Visualisierung. Sie speichert nichts und ändert nichts am Beleg.

## Nicht Teil

Anhänge aus dem Baum herunterladen, Werte im Baum bearbeiten, Rohansicht der XML als Text, eigene deutsche Namen
für Strukturelemente ohne BT/BG (z. B. `ram:ApplicableHeaderTradeAgreement`).

# Inhalt der E-Rechnung als Baum – Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Im Modus „Erkannte Felder“ zeigt der Viewer bei E-Rechnungen die gespeicherte XML 1:1 als Baum, beschriftet mit den deutschen BT/BG-Bezeichnungen der KoSIT-Visualisierung und mit „→ Feld“ für übernommene Werte.

**Architecture:** Der KoSIT-Sidecar bekommt `POST /begriffe`: Er transformiert die Rechnung mit den offiziellen Stylesheets ins semantische Modell und gibt je Begriff (`xr:id`) den exakten Quellpfad (`xr:src`) mit deutscher Bezeichnung aus. Das Backend liest die XML selbst als Baum mit Pfaden im selben Format (`xr:src-path`), hängt die Begriffe per Pfadgleichheit an und liefert `GET /api/belege/{id}/erechnung-inhalt`. Das Frontend zeigt den Baum mit Filter und Details.

**Tech Stack:** Java 21 + SaxonJ-HE 12.9 (Sidecar), .NET 10 Minimal APIs, xUnit + Shouldly, Testcontainers; React 19, TanStack Query, Tailwind v4, Vitest + MSW.

**Spec:** `docs/superpowers/specs/2026-11-30-erechnung-baum-design.md`

## Global Constraints

- Pfadformat exakt wie KoSIT `xr:src-path` (`common-xr.xsl`): `/Name` je Vorfahr und Element, `[n]` (ab 1) nur bei gleichnamigen Geschwistern (Vergleich über `name()` mit Präfix), Attribute `…/@Name`.
- Begriffe mit dem Wurzelpfad werden verworfen (UBL hängt BG-2, BG-16, BT-23, BT-24 an `/ubl:Invoice`).
- Route `GET /api/belege/{id}/erechnung-inhalt`, Richtlinie `Lesen`; 404 ohne Beleg/XML/Datei, 422 „Die XML-Datei ist nicht lesbar.“, Sidecar weg → 200 mit `PruefdienstNichtErreichbar`, Sidecar 4xx oder unbekannte Syntax → 200 mit `NichtUnterstuetzt`.
- Höchstens 25 Ebenen XML-Tiefe (sonst 422), damit Rekursion und JSON-Tiefe (64) sicher bleiben.
- Hinweistexte wörtlich: „Der Prüfdienst ist nicht erreichbar. Der Inhalt erscheint ohne Bezeichnungen und ohne Zuordnung zu den Feldern des Belegs.“ / „Für dieses Format liefert der Prüfdienst keine Bezeichnungen (z. B. ZUGFeRD 1). Der Inhalt erscheint ohne Bezeichnungen.“
- Uncommittete Änderungen des Benutzers (AbZuschlag, Hochladen) nicht anfassen. Dateien, die beide betreffen (`docs/api/openapi.json`, `frontend/src/api/schema.d.ts`, `frontend/src/api/typen.ts`, `docs/verfahrensdokumentation/verfahrensdokumentation.md`), werden nur mit dem eigenen Anteil committet: Skript `teilcommit.sh` im Scratchpad (eigener Index, Benutzerstand vor Beginn gesichert unter `scratchpad/benutzerstand/`). Die gestagte Löschung `frontend/src/features/hochladen/UploadListe.tsx` bleibt in keinem Commit.
- Commit-Nachrichten enden mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Builds: Api mit `--artifacts-path` im Scratchpad (Rider sperrt `bin`); Integrationstests mit `--artifacts-path backend/tests/bin/claude-artefakte` (danach löschen); Unit-Tests ohne.
- Codeblöcke mit `<!-- datei: pfad -->` darüber sind vollständige Dateien; beim Umsetzen werden sie per Skript aus dem Plan übernommen.

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `docker/kosit/app/src/cc/biber/kosit/Begriffe.java` (neu) | Modell + `de.xml` → `<begriffe>` |
| `docker/kosit/app/src/cc/biber/kosit/Visualisierung.java` | lädt `de.xml`, `erzeugeBegriffe` |
| `docker/kosit/app/src/cc/biber/kosit/KositDienst.java` | Route `/begriffe` |
| `docker/kosit/test.sh`, `docker/kosit/README.md` | Prüfungen, Doku |
| `backend/src/Biber.Invoice.Domain/Pipeline/IKositClient.cs` | `BegriffeAsync`, `KositBegriff` |
| `backend/src/Biber.Invoice.Infrastructure/Module/Kosit/KositClient.cs` | `BegriffeAsync` |
| `backend/src/Biber.Invoice.Domain/Enums/ERechnungSyntax.cs`, `ERechnungBeschriftung.cs` (neu) | Enums |
| `backend/src/Biber.Invoice.Contracts/Dto/Belege/ERechnungInhaltDtos.cs` (neu) | DTOs |
| `backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/Inhalt/ERechnungBaum.cs` (neu) | XML → Baum mit Pfaden, Syntax, Profil |
| `…/Inhalt/ERechnungGruppen.cs`, `ERechnungVerwendung.cs` (neu) | Tabellen BG-Namen, „verwendet für“ |
| `…/Inhalt/ERechnungInhaltProjektion.cs` (neu) | Baum + Begriffe → DTO |
| `…/Inhalt/ERechnungInhaltLeser.cs` (neu) | Datei wählen, Sidecar fragen |
| `backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/ERechnungModul.cs` | Registrierung |
| `backend/src/Biber.Invoice.Contracts/ApiRouten.cs`, `backend/src/Biber.Invoice.Api/Module/Belege/BelegLeseEndpunkte.cs` | Route, Endpunkt |
| `backend/tests/Biber.Invoice.UnitTests/Vertrag/ApiEndpunkte.cs`, `docs/api/openapi.json` | Vertrag |
| Tests: `UnitTests/ERechnungInhalt/*`, `UnitTests/Kosit/KositClientBegriffeTests.cs`, `IntegrationTests/Belege/ERechnungInhaltEndpunktTests.cs`, `IntegrationTests/Kosit/KositSidecarTests.cs`, `IntegrationTests/Kosit/KositSchrittTests.cs`, `UnitTests/EnumTests.cs` | |
| `frontend/src/api/schema.d.ts`, `typen.ts`, `belege.ts` | Typen, Hook |
| `frontend/src/mocks/fixtures/erechnungInhalt.ts` (neu), `frontend/src/mocks/handlers/belege.ts` | Mock |
| `frontend/src/features/belege/detail/Angabe.tsx` (neu), `diAnalyse/Details.tsx` | gemeinsame Angabe/Kopierknopf |
| `frontend/src/features/belege/detail/erechnung/baum.ts`, `ERechnungBaum.tsx` (+ Tests, neu) | Logik, Ansicht |
| `frontend/src/features/belege/detail/Viewer.tsx` (+ Test) | Einstieg |
| `docs/verfahrensdokumentation/verfahrensdokumentation.md` | Version 1.2 |

---

### Task 1: Sidecar-Route `POST /begriffe`

**Files:**
- Create: `docker/kosit/app/src/cc/biber/kosit/Begriffe.java`
- Modify: `docker/kosit/app/src/cc/biber/kosit/Visualisierung.java`, `docker/kosit/app/src/cc/biber/kosit/KositDienst.java`, `docker/kosit/test.sh`, `docker/kosit/README.md`

**Interfaces:**
- Produces: `POST /begriffe` → `200 application/xml; charset=utf-8` mit `<begriffe><begriff id bezeichnung src/></begriffe>`, `422` nicht darstellbar, `400` leerer Body.

- [ ] **Step 1: Prüfungen in `test.sh` ergänzen** (nach dem Block `== /visualize`, vor der Auswertung):

```bash
echo "== /begriffe"
s="$(post /begriffe "$TESTDATEN/xrechnung-cii.xml" "$ARBEIT/cii-begriffe.xml")"
pruefe_status "Begriffe CII" 200 "$s"
pruefe_inhalt "Begriffe CII: BT-1 mit Pfad und Bezeichnung" "$ARBEIT/cii-begriffe.xml" \
  'id="BT-1" bezeichnung="Rechnungsnummer" src="/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID"'
pruefe_inhalt "Begriffe CII: BG-4 mit Pfad" "$ARBEIT/cii-begriffe.xml" \
  'id="BG-4" bezeichnung="" src="/rsm:CrossIndustryInvoice/rsm:SupplyChainTradeTransaction/ram:ApplicableHeaderTradeAgreement/ram:SellerTradeParty"'

s="$(post /begriffe "$TESTDATEN/xrechnung-ubl.xml" "$ARBEIT/ubl-begriffe.xml")"
pruefe_status "Begriffe UBL" 200 "$s"
pruefe_inhalt "Begriffe UBL: BT-1 mit Pfad" "$ARBEIT/ubl-begriffe.xml" 'id="BT-1" bezeichnung="Rechnungsnummer" src="/ubl:Invoice/cbc:ID"'

ct="$(curl -s -o /dev/null -w '%{content_type}' -X POST --data-binary "@$TESTDATEN/xrechnung-cii.xml" "$BASIS/begriffe")"
pruefe_status "Content-Type /begriffe" "application/xml; charset=utf-8" "$ct"

s="$(post /begriffe "$TESTDATEN/kein-xml.txt" "$ARBEIT/keinxml-begriffe.txt")"
pruefe_status "Begriffe kein XML" 422 "$s"

s="$(post /begriffe "$ARBEIT/leer.xml" "$ARBEIT/leer-begriffe.txt")"
pruefe_status "leerer Body /begriffe" 400 "$s"

s="$(post /begriffe "$TESTDATEN/externe-entitaet.xml" "$ARBEIT/xxe-begriffe.txt")"
pruefe_status "externe Entität /begriffe abgelehnt" 422 "$s"
pruefe_nicht "externe Entität /begriffe nicht aufgelöst" "$ARBEIT/xxe-begriffe.txt" "root:x:0:0"
```

- [ ] **Step 2: Laufen lassen, Fehlschlag sehen**

Run: `bash docker/kosit/test.sh` — Expected: `FEHLER Begriffe CII: erwartet 200, erhalten 404` usw.

- [ ] **Step 3: `Begriffe.java` anlegen**

<!-- datei: docker/kosit/app/src/cc/biber/kosit/Begriffe.java -->
```java
package cc.biber.kosit;

import net.sf.saxon.s9api.Axis;
import net.sf.saxon.s9api.QName;
import net.sf.saxon.s9api.XdmNode;
import net.sf.saxon.s9api.XdmNodeKind;
import net.sf.saxon.s9api.XdmSequenceIterator;

import javax.xml.stream.XMLOutputFactory;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamWriter;
import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Liest aus dem semantischen Modell der KoSIT-Visualisierung je Element mit {@code xr:id} (BT-n oder BG-n) den
 * exakten Quellpfad {@code xr:src} und schreibt die Liste als
 * {@code <begriffe><begriff id="BT-1" bezeichnung="Rechnungsnummer" src="/rsm:…/ram:ID"/></begriffe>}.
 *
 * Die deutschen Bezeichnungen stammen aus {@code l10n/de.xml} der Visualisierung
 * ({@code <entry key="xr:Invoice_number" id="BT-1">Rechnungsnummer</entry>}), gesucht über
 * {@code xr:<lokaler Name>}, sonst über die Id. Gruppen (BG) stehen dort nicht; ihre Bezeichnung bleibt leer.
 */
final class Begriffe {

    static final String NS_XR = "urn:ce.eu:en16931:2017:xoev-de:kosit:standard:xrechnung-1";
    private static final QName XR_ID = new QName(NS_XR, "id");
    private static final QName XR_SRC = new QName(NS_XR, "src");
    private static final QName KEY = new QName("key");
    private static final QName ID = new QName("id");

    private final Map<String, String> nachSchluessel = new HashMap<>();
    private final Map<String, String> nachId = new HashMap<>();

    Begriffe(XdmNode l10n) {
        XdmSequenceIterator<XdmNode> knoten = l10n.axisIterator(Axis.DESCENDANT);
        while (knoten.hasNext()) {
            XdmNode eintrag = knoten.next();
            if (eintrag.getNodeKind() != XdmNodeKind.ELEMENT || !"entry".equals(eintrag.getNodeName().getLocalName())) {
                continue;
            }
            String text = eintrag.getStringValue().trim();
            String schluessel = eintrag.getAttributeValue(KEY);
            String id = eintrag.getAttributeValue(ID);
            if (schluessel != null) nachSchluessel.putIfAbsent(schluessel, text);
            if (id != null) nachId.putIfAbsent(id, text);
        }
    }

    byte[] schreibe(XdmNode modell) throws XMLStreamException {
        ByteArrayOutputStream ausgabe = new ByteArrayOutputStream();
        XMLStreamWriter schreiber = XMLOutputFactory.newInstance().createXMLStreamWriter(ausgabe, "UTF-8");
        schreiber.writeStartDocument("UTF-8", "1.0");
        schreiber.writeStartElement("begriffe");
        XdmSequenceIterator<XdmNode> knoten = modell.axisIterator(Axis.DESCENDANT);
        while (knoten.hasNext()) {
            XdmNode element = knoten.next();
            if (element.getNodeKind() != XdmNodeKind.ELEMENT) continue;
            String id = element.getAttributeValue(XR_ID);
            String src = element.getAttributeValue(XR_SRC);
            if (id == null || id.isBlank() || src == null || src.isBlank()) continue;
            schreiber.writeEmptyElement("begriff");
            schreiber.writeAttribute("id", id);
            schreiber.writeAttribute("bezeichnung", bezeichnung(element.getNodeName().getLocalName(), id));
            schreiber.writeAttribute("src", src);
        }
        schreiber.writeEndElement();
        schreiber.writeEndDocument();
        schreiber.close();
        return ausgabe.toByteArray();
    }

    private String bezeichnung(String lokalerName, String id) {
        String text = nachSchluessel.get("xr:" + lokalerName);
        if (text == null) text = nachId.get(id);
        return text == null ? "" : text;
    }
}
```

- [ ] **Step 4: `Visualisierung.java` erweitern**

Import ergänzen: `import javax.xml.stream.XMLStreamException;`. Feld `private final Begriffe begriffe;`. Im Konstruktor nach dem Kompilieren:

```java
        begriffe = new Begriffe(processor.newDocumentBuilder().build(xslOrdner.resolve("l10n").resolve("de.xml").toFile()));
```

Neue Methode nach `erzeugeHtml`:

```java
    /** Begriffe (BT/BG) des semantischen Modells mit Quellpfad, siehe {@link Begriffe}. */
    byte[] erzeugeBegriffe(byte[] xml) throws NichtDarstellbarException {
        XdmNode dokument = parse(xml);
        XsltExecutable zuModell = waehleStylesheet(dokument);
        try {
            XdmDestination modell = new XdmDestination();
            transformiere(zuModell, dokument, modell);
            return begriffe.schreibe(modell.getXdmNode());
        } catch (SaxonApiException | XMLStreamException e) {
            throw new NichtDarstellbarException(e.getMessage());
        }
    }
```

Klassen-Javadoc um einen Satz ergänzen: „{@link #erzeugeBegriffe} liefert statt HTML die Begriffe des Modells mit Quellpfad.“

- [ ] **Step 5: Route in `KositDienst.java`**

Im `switch (pfad)` nach `case "/visualize"`:

```java
                case "/begriffe" -> {
                    if (!erlaube(exchange, methode, "POST")) return;
                    byte[] body = leseBody(exchange);
                    if (body == null) return;
                    try {
                        sende(exchange, 200, "application/xml; charset=utf-8", visualisierung.erzeugeBegriffe(body));
                    } catch (Visualisierung.NichtDarstellbarException e) {
                        sendeText(exchange, 422, "Nicht darstellbar: " + e.getMessage());
                    }
                }
```

Javadoc-Liste: `<li>{@code POST /begriffe} – 200 mit den Begriffen (BT/BG) und ihren Quellpfaden, 422 wenn nicht darstellbar, 400 bei leerem Body</li>`.

- [ ] **Step 6: README-Tabelle** um eine Zeile nach `/visualize` ergänzen:

```markdown
| `POST /begriffe` (Body wie `/visualize`) | `200` mit `application/xml; charset=utf-8`: `<begriffe><begriff id="BT-1" bezeichnung="Rechnungsnummer" src="/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID"/>…</begriffe>`, je Element des semantischen Modells mit `xr:id` (BT und BG) der exakte Quellpfad (`xr:src`) und die deutsche Bezeichnung aus `l10n/de.xml` (bei Gruppen leer). Fehler wie bei `/visualize`. |
```

Im XXE-Absatz „`/visualize` parst“ → „`/visualize` und `/begriffe` parsen“.

- [ ] **Step 7: Prüfen**

Run: `bash docker/kosit/test.sh` — Expected: alle Zeilen `OK`, `0 Fehler`.

- [ ] **Step 8: Commit** — `teilcommit.sh "KoSIT-Sidecar: Route /begriffe mit Quellpfaden der Begriffe" docker/kosit/app/src/cc/biber/kosit/Begriffe.java docker/kosit/app/src/cc/biber/kosit/Visualisierung.java docker/kosit/app/src/cc/biber/kosit/KositDienst.java docker/kosit/test.sh docker/kosit/README.md`

---

### Task 2: `IKositClient.BegriffeAsync`

**Files:**
- Modify: `backend/src/Biber.Invoice.Domain/Pipeline/IKositClient.cs`, `backend/src/Biber.Invoice.Infrastructure/Module/Kosit/KositClient.cs`, `backend/tests/Biber.Invoice.IntegrationTests/Kosit/KositSchrittTests.cs`, `backend/tests/Biber.Invoice.IntegrationTests/Kosit/KositSidecarTests.cs`
- Create: `backend/tests/Biber.Invoice.UnitTests/Kosit/KositClientBegriffeTests.cs`

**Interfaces:**
- Produces: `public sealed record KositBegriff(string Id, string Bezeichnung, string Pfad);` (Namespace `Biber.Invoice.Domain.Pipeline`); `Task<IReadOnlyList<KositBegriff>?> IKositClient.BegriffeAsync(byte[] xml, CancellationToken ct)` – `null` bei 4xx, `KositNichtErreichbarException` bei Verbindungsfehler, Timeout, 5xx oder unlesbarer Antwort.

- [ ] **Step 1: Unit-Test schreiben**

<!-- datei: backend/tests/Biber.Invoice.UnitTests/Kosit/KositClientBegriffeTests.cs -->
```csharp
using System.Net;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Kosit;

namespace Biber.Invoice.UnitTests.Kosit;

/// <summary><see cref="KositClient.BegriffeAsync"/>: Antwort lesen, 4xx → null, 5xx und Unlesbares → nicht erreichbar.</summary>
public sealed class KositClientBegriffeTests
{
    private sealed class FesteAntwort(HttpStatusCode status, string inhalt) : HttpMessageHandler
    {
        public string? Pfad { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage anfrage, CancellationToken ct)
        {
            Pfad = anfrage.RequestUri!.AbsolutePath;
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(inhalt) });
        }
    }

    private static (KositClient Client, FesteAntwort Handler) Client(HttpStatusCode status, string inhalt)
    {
        var handler = new FesteAntwort(status, inhalt);
        return (new KositClient(new HttpClient(handler) { BaseAddress = new Uri("http://kosit:8080/") }), handler);
    }

    [Fact]
    public async Task Liest_die_Begriffe_in_der_Reihenfolge_der_Antwort()
    {
        var (client, handler) = Client(HttpStatusCode.OK, """
            <?xml version="1.0" encoding="UTF-8"?>
            <begriffe><begriff id="BT-1" bezeichnung="Rechnungsnummer" src="/a/b"/><begriff id="BG-4" bezeichnung="" src="/a/c[1]"/><begriff id="" bezeichnung="x" src="/a"/></begriffe>
            """);

        var begriffe = await client.BegriffeAsync([1], CancellationToken.None);

        handler.Pfad.ShouldBe("/begriffe");
        begriffe.ShouldNotBeNull().ShouldBe([new KositBegriff("BT-1", "Rechnungsnummer", "/a/b"), new KositBegriff("BG-4", "", "/a/c[1]")]);
    }

    [Theory]
    [InlineData(HttpStatusCode.UnprocessableEntity)]
    [InlineData(HttpStatusCode.RequestEntityTooLarge)]
    [InlineData(HttpStatusCode.BadRequest)]
    public async Task Nicht_darstellbar_liefert_null(HttpStatusCode status)
    {
        var (client, _) = Client(status, "Nicht darstellbar");

        (await client.BegriffeAsync([1], CancellationToken.None)).ShouldBeNull();
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError, "kaputt")]
    [InlineData(HttpStatusCode.OK, "kein xml")]
    public async Task Fehler_des_Dienstes_gelten_als_nicht_erreichbar(HttpStatusCode status, string inhalt)
    {
        var (client, _) = Client(status, inhalt);

        await Should.ThrowAsync<KositNichtErreichbarException>(() => client.BegriffeAsync([1], CancellationToken.None));
    }
}
```

- [ ] **Step 2: Fehlschlag sehen** — Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter KositClientBegriffeTests` — Expected: Build-Fehler `KositClient enthält keine Definition für BegriffeAsync`.

- [ ] **Step 3: Schnittstelle** – in `IKositClient.cs` nach `VisualisierenAsync`:

```csharp
    /// <summary>Begriffe (BT/BG) der Rechnung mit exaktem Quellpfad aus dem semantischen Modell der KoSIT-Visualisierung.</summary>
    /// <returns><c>null</c>, wenn der Sidecar die Rechnung nicht darstellen kann (422, 413, 400).</returns>
    /// <exception cref="KositNichtErreichbarException">Verbindungsfehler, Timeout, 5xx oder unlesbare Antwort.</exception>
    Task<IReadOnlyList<KositBegriff>?> BegriffeAsync(byte[] xml, CancellationToken ct);
```

und am Dateiende:

```csharp
/// <summary>Ein Begriff aus EN 16931 (<c>BT-1</c>, <c>BG-4</c>) mit deutscher Bezeichnung (bei Gruppen leer) und Quellpfad im Format von <c>xr:src</c>.</summary>
public sealed record KositBegriff(string Id, string Bezeichnung, string Pfad);
```

Interface-Kommentar: „Validierung, HTML-Visualisierung und Begriffe von E-Rechnungen.“

- [ ] **Step 4: Implementierung** – in `KositClient.cs` nach `VisualisierenAsync`:

```csharp
    public async Task<IReadOnlyList<KositBegriff>?> BegriffeAsync(byte[] xml, CancellationToken ct)
    {
        using var antwort = await SendenAsync("begriffe", xml, ct);
        if (!antwort.IsSuccessStatusCode)
        {
            return null;
        }

        try
        {
            var dokument = XDocument.Parse(await antwort.Content.ReadAsStringAsync(ct));
            return dokument.Root!.Elements("begriff")
                .Select(b => new KositBegriff(
                    (string?)b.Attribute("id") ?? "", (string?)b.Attribute("bezeichnung") ?? "", (string?)b.Attribute("src") ?? ""))
                .Where(b => b.Id.Length > 0 && b.Pfad.Length > 0)
                .ToList();
        }
        catch (XmlException ex)
        {
            throw new KositNichtErreichbarException("KoSIT-Begriffe: Antwort ist kein XML.", ex);
        }
    }
```

Klassenkommentar ergänzen: „<c>POST /begriffe</c> liefert die Begriffe mit Quellpfad.“

- [ ] **Step 5: `FakeKosit` in `KositSchrittTests.cs`** ergänzen:

```csharp
        public Task<IReadOnlyList<KositBegriff>?> BegriffeAsync(byte[] xml, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<KositBegriff>?>([]);
```

- [ ] **Step 6: Sidecar-Tests** in `KositSidecarTests` (gleiche Klasse, nach `Visualisierung_enthaelt_die_Rechnungsnummer`):

```csharp
    [Theory]
    [InlineData("xrechnung-cii.xml", "/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID")]
    [InlineData("xrechnung-ubl.xml", "/ubl:Invoice/cbc:ID")]
    public async Task Begriffe_liefern_BT_1_mit_Pfad_und_Bezeichnung(string datei, string pfad)
    {
        var begriffe = await sidecar.Client.BegriffeAsync(Testdatei(datei), CancellationToken.None);

        begriffe.ShouldNotBeNull().ShouldContain(new KositBegriff("BT-1", "Rechnungsnummer", pfad));
    }

    [Fact]
    public async Task Begriffe_fuer_kein_XML_sind_null() =>
        (await sidecar.Client.BegriffeAsync(Testdatei("kein-xml.txt"), CancellationToken.None)).ShouldBeNull();
```

`using Biber.Invoice.Domain.Pipeline;` ergänzen.

- [ ] **Step 7: Prüfen**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter KositClientBegriffeTests` — Expected: 6 bestanden.
Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --artifacts-path backend/tests/bin/claude-artefakte --filter "FullyQualifiedName~Kosit"` — Expected: alle bestanden (Sidecar-Image wird gebaut).

- [ ] **Step 8: Commit** — `teilcommit.sh "KoSIT-Client: Begriffe mit Quellpfad abrufen" <die fünf Dateien>`

---

### Task 3: Baum, Gruppen, Verwendung, Projektion (rein)

**Files:**
- Create: `backend/src/Biber.Invoice.Domain/Enums/ERechnungSyntax.cs`, `backend/src/Biber.Invoice.Domain/Enums/ERechnungBeschriftung.cs`, `backend/src/Biber.Invoice.Contracts/Dto/Belege/ERechnungInhaltDtos.cs`, `backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/Inhalt/ERechnungBaum.cs`, `…/Inhalt/ERechnungGruppen.cs`, `…/Inhalt/ERechnungVerwendung.cs`, `…/Inhalt/ERechnungInhaltProjektion.cs`
- Test: `backend/tests/Biber.Invoice.UnitTests/ERechnungInhalt/ERechnungBaumTests.cs`, `…/ERechnungInhaltProjektionTests.cs`, `backend/tests/Biber.Invoice.UnitTests/EnumTests.cs`, `backend/tests/Biber.Invoice.IntegrationTests/Kosit/KositSidecarTests.cs`

**Interfaces:**
- Consumes: `KositBegriff` (Task 2).
- Produces: `XmlKnoten` (Name, Namespace, LokalerName, Pfad, Wert, Anhang, Attribute, Kinder), `XmlAttribut(string Name, string Wert)`; `ERechnungBaum.Lesen(byte[]) : XmlKnoten` (wirft `XmlException`), `ERechnungBaum.Syntax(XmlKnoten)`, `ERechnungBaum.Profil(XmlKnoten) : string?`, `ERechnungBaum.Elemente(XmlKnoten) : int`; `ERechnungGruppen.Bezeichnung(string id) : string?`; `ERechnungVerwendung.Fuer(IEnumerable<string> ids, string ns, string lokalerName) : string?`; `ERechnungInhaltProjektion.Projizieren(XmlKnoten wurzel, IReadOnlyList<KositBegriff>? begriffe, ERechnungBeschriftung beschriftung, string datei, DateiRolle rolle) : ERechnungInhaltDto`.

- [ ] **Step 1: Enums und DTOs**

<!-- datei: backend/src/Biber.Invoice.Domain/Enums/ERechnungSyntax.cs -->
```csharp
namespace Biber.Invoice.Domain.Enums;

/// <summary>Syntax einer E-Rechnung nach dem Wurzelelement der XML.</summary>
public enum ERechnungSyntax
{
    Cii,
    UblRechnung,
    UblGutschrift,
    Unbekannt,
}
```

<!-- datei: backend/src/Biber.Invoice.Domain/Enums/ERechnungBeschriftung.cs -->
```csharp
namespace Biber.Invoice.Domain.Enums;

/// <summary>Ob der Baum einer E-Rechnung die Begriffe (BT/BG) des KoSIT-Prüfdiensts trägt.</summary>
public enum ERechnungBeschriftung
{
    Vollstaendig,
    PruefdienstNichtErreichbar,
    NichtUnterstuetzt,
}
```

<!-- datei: backend/src/Biber.Invoice.Contracts/Dto/Belege/ERechnungInhaltDtos.cs -->
```csharp
using Biber.Invoice.Domain.Enums;

namespace Biber.Invoice.Contracts.Dto.Belege;

/// <summary>Die gespeicherte XML einer E-Rechnung als Baum, beschriftet mit den Begriffen aus EN 16931.</summary>
/// <param name="Profil">CII: <c>GuidelineSpecifiedDocumentContextParameter/ID</c>, UBL: <c>CustomizationID</c>.</param>
/// <param name="Datei">Dateiname der gelesenen XML.</param>
/// <param name="Rolle"><c>EingebettetesXml</c> oder <c>Original</c>.</param>
/// <param name="Elemente">Anzahl der Elemente im Baum.</param>
public sealed record ERechnungInhaltDto(
    ERechnungSyntax Syntax,
    string? Profil,
    string Datei,
    DateiRolle Rolle,
    ERechnungBeschriftung Beschriftung,
    int Elemente,
    ERechnungKnotenDto Wurzel);

/// <summary>Ein Element der XML.</summary>
/// <param name="Pfad">Exakt im Format von KoSIT <c>xr:src</c>, z. B. <c>/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID</c>.</param>
/// <param name="Name">Name wie in der Datei, mit Präfix.</param>
/// <param name="Wert">Getrimmter Text bei Elementen ohne Kindelemente ("" wenn leer); sonst und bei Anhängen <c>null</c>.</param>
/// <param name="VerwendetFuer">Feld des Belegs, das aus diesem Element übernommen wird.</param>
public sealed record ERechnungKnotenDto(
    string Pfad,
    string Name,
    string? Wert,
    IReadOnlyList<ERechnungAttributDto> Attribute,
    IReadOnlyList<ERechnungBegriffDto> Begriffe,
    string? VerwendetFuer,
    ERechnungAnhangDto? Anhang,
    IReadOnlyList<ERechnungKnotenDto> Kinder);

/// <summary>Ein Attribut eines Elements (ohne xmlns-Deklarationen).</summary>
public sealed record ERechnungAttributDto(string Name, string Wert, IReadOnlyList<ERechnungBegriffDto> Begriffe);

/// <summary>Ein Begriff aus EN 16931, z. B. <c>BT-1</c> „Rechnungsnummer“ oder <c>BG-4</c> „Verkäufer“.</summary>
public sealed record ERechnungBegriffDto(string Id, string Bezeichnung);

/// <summary>Eingebettete Datei (Base64) statt Wert: dekodierte Größe, Dateiname und MIME-Typ aus den Attributen.</summary>
public sealed record ERechnungAnhangDto(long Bytes, string? Dateiname, string? MimeType);
```

`EnumTests.Erwartet` ergänzen (nach `DateiRolle`):

```csharp
        { "ERechnungSyntax", ["Cii", "UblRechnung", "UblGutschrift", "Unbekannt"] },
        { "ERechnungBeschriftung", ["Vollstaendig", "PruefdienstNichtErreichbar", "NichtUnterstuetzt"] },
```

- [ ] **Step 2: Tests für den Baum**

<!-- datei: backend/tests/Biber.Invoice.UnitTests/ERechnungInhalt/ERechnungBaumTests.cs -->
```csharp
using System.Text;
using System.Xml;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

namespace Biber.Invoice.UnitTests.ERechnungInhalt;

/// <summary><see cref="ERechnungBaum"/>: XML 1:1 mit Pfaden im Format von KoSIT <c>xr:src-path</c>.</summary>
public sealed class ERechnungBaumTests
{
    internal static byte[] Testdatei(string datei) =>
        File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Testdateien", "erechnung", datei));

    private static XmlKnoten Lies(string xml) => ERechnungBaum.Lesen(Encoding.UTF8.GetBytes(xml));

    internal static IEnumerable<XmlKnoten> Alle(XmlKnoten knoten) => [knoten, .. knoten.Kinder.SelectMany(Alle)];

    [Fact]
    public void Index_nur_bei_gleichnamigen_Geschwistern()
    {
        var wurzel = Lies("""<a:R xmlns:a="urn:a"><a:X>1</a:X><a:Y><a:Z>2</a:Z></a:Y><a:X>3</a:X></a:R>""");

        Alle(wurzel).Select(k => k.Pfad).ShouldBe(["/a:R", "/a:R/a:X[1]", "/a:R/a:Y", "/a:R/a:Y/a:Z", "/a:R/a:X[2]"]);
    }

    [Fact]
    public void Default_Namespace_ohne_Praefix_und_Attribute_ohne_xmlns()
    {
        var wurzel = Lies("""
            <Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cbc="urn:cbc"><cbc:Q unitCode="C62">2</cbc:Q></Invoice>
            """);

        wurzel.Name.ShouldBe("Invoice");
        wurzel.Attribute.ShouldBeEmpty();
        var menge = wurzel.Kinder.ShouldHaveSingleItem();
        menge.Pfad.ShouldBe("/Invoice/cbc:Q");
        menge.Namespace.ShouldBe("urn:cbc");
        menge.LokalerName.ShouldBe("Q");
        menge.Wert.ShouldBe("2");
        menge.Attribute.ShouldBe([new XmlAttribut("unitCode", "C62")]);
        ERechnungBaum.Syntax(wurzel).ShouldBe(ERechnungSyntax.UblRechnung);
    }

    [Fact]
    public void Werte_sind_getrimmt_Container_ohne_Wert_leere_Elemente_mit_leerem_Text()
    {
        var wurzel = Lies("<R><A>  x y \n</A><B/><C><D/></C></R>");

        wurzel.Wert.ShouldBeNull();
        wurzel.Kinder.Select(k => k.Wert).ShouldBe(["x y", "", null]);
    }

    [Fact]
    public void Kommentare_und_Processing_Instructions_fehlen()
    {
        var wurzel = Lies("<?xml version=\"1.0\"?><!-- k --><R><?pi x?><A><!-- k -->1</A></R>");

        wurzel.Kinder.ShouldHaveSingleItem().Wert.ShouldBe("1");
        ERechnungBaum.Elemente(wurzel).ShouldBe(2);
    }

    [Fact]
    public void Anhang_mit_Groesse_statt_Base64()
    {
        var wurzel = Lies("""<R><AttachmentBinaryObject mimeCode="application/pdf" filename="a.pdf">TWFu TWE=</AttachmentBinaryObject></R>""");

        var anhang = wurzel.Kinder.ShouldHaveSingleItem();
        anhang.Wert.ShouldBeNull();
        anhang.Anhang.ShouldBe(new ERechnungAnhangDto(5, "a.pdf", "application/pdf"));
        anhang.Attribute.Count.ShouldBe(2);
    }

    [Theory]
    [InlineData("<!DOCTYPE R [<!ENTITY x \"y\">]><R>&x;</R>")]
    [InlineData("kein xml")]
    [InlineData("")]
    public void Unlesbares_wird_abgelehnt(string xml) => Should.Throw<XmlException>(() => Lies(xml));

    [Fact]
    public void Zu_tief_verschachtelt_wird_abgelehnt() =>
        Should.Throw<XmlException>(() =>
            Lies(string.Concat(Enumerable.Repeat("<a>", 26)) + string.Concat(Enumerable.Repeat("</a>", 26))));

    [Fact]
    public void Fuenfundzwanzig_Ebenen_gehen() =>
        ERechnungBaum.Elemente(
            Lies(string.Concat(Enumerable.Repeat("<a>", 25)) + string.Concat(Enumerable.Repeat("</a>", 25)))).ShouldBe(25);

    [Theory]
    [InlineData("xrechnung-cii.xml", ERechnungSyntax.Cii)]
    [InlineData("xrechnung-ubl-invoice.xml", ERechnungSyntax.UblRechnung)]
    [InlineData("ubl-creditnote.xml", ERechnungSyntax.UblGutschrift)]
    public void Syntax_und_Profil_aus_der_Wurzel(string datei, ERechnungSyntax syntax)
    {
        var wurzel = ERechnungBaum.Lesen(Testdatei(datei));

        ERechnungBaum.Syntax(wurzel).ShouldBe(syntax);
        ERechnungBaum.Profil(wurzel).ShouldBe("urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0");
    }

    [Fact]
    public void Unbekannte_Wurzel_ohne_Profil()
    {
        var wurzel = Lies("<R><CustomizationID>x</CustomizationID></R>");

        ERechnungBaum.Syntax(wurzel).ShouldBe(ERechnungSyntax.Unbekannt);
        ERechnungBaum.Profil(wurzel).ShouldBeNull();
    }
}
```

- [ ] **Step 3: Tests für Gruppen, Verwendung und Projektion**

<!-- datei: backend/tests/Biber.Invoice.UnitTests/ERechnungInhalt/ERechnungInhaltProjektionTests.cs -->
```csharp
using System.Globalization;
using System.Text;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.ERechnung;
using Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

namespace Biber.Invoice.UnitTests.ERechnungInhalt;

/// <summary><see cref="ERechnungInhaltProjektion"/>: Begriffe per Pfad, Gruppennamen, „verwendet für“, Wurzelbegriffe verworfen.</summary>
public sealed class ERechnungInhaltProjektionTests
{
    private const string CiiNummer = "/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID";
    private const string CiiDatum = "/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:IssueDateTime/udt:DateTimeString";
    private const string CiiVerkaeufer =
        "/rsm:CrossIndustryInvoice/rsm:SupplyChainTradeTransaction/ram:ApplicableHeaderTradeAgreement/ram:SellerTradeParty";
    private const string CiiBrutto =
        "/rsm:CrossIndustryInvoice/rsm:SupplyChainTradeTransaction/ram:ApplicableHeaderTradeSettlement/ram:SpecifiedTradeSettlementHeaderMonetarySummation/ram:GrandTotalAmount";

    private static ERechnungInhaltDto Projizieren(
        string datei, IReadOnlyList<KositBegriff>? begriffe, ERechnungBeschriftung beschriftung = ERechnungBeschriftung.Vollstaendig) =>
        ERechnungInhaltProjektion.Projizieren(
            ERechnungBaum.Lesen(ERechnungBaumTests.Testdatei(datei)), begriffe, beschriftung, datei, DateiRolle.EingebettetesXml);

    private static IEnumerable<ERechnungKnotenDto> Alle(ERechnungKnotenDto k) => [k, .. k.Kinder.SelectMany(Alle)];

    private static ERechnungKnotenDto Knoten(ERechnungInhaltDto inhalt, string pfad) =>
        Alle(inhalt.Wurzel).Single(k => k.Pfad == pfad);

    [Fact]
    public void Gruppen_haben_alle_32_Bezeichnungen()
    {
        Enumerable.Range(1, 32).Select(n => ERechnungGruppen.Bezeichnung($"BG-{n}")).ShouldAllBe(b => !string.IsNullOrEmpty(b));
        ERechnungGruppen.Bezeichnung("BG-4").ShouldBe("Verkäufer");
        ERechnungGruppen.Bezeichnung("BG-33").ShouldBeNull();
        ERechnungGruppen.Bezeichnung("BT-1").ShouldBeNull();
    }

    [Fact]
    public void Begriffe_haengen_am_Knoten_mit_gleichem_Pfad()
    {
        var inhalt = Projizieren("xrechnung-cii.xml", [
            new("BT-1", "Rechnungsnummer", CiiNummer),
            new("BG-4", "", CiiVerkaeufer),
            new("BG-4", "", CiiVerkaeufer),
        ]);

        inhalt.Syntax.ShouldBe(ERechnungSyntax.Cii);
        inhalt.Profil.ShouldBe("urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0");
        inhalt.Beschriftung.ShouldBe(ERechnungBeschriftung.Vollstaendig);
        inhalt.Datei.ShouldBe("xrechnung-cii.xml");
        inhalt.Rolle.ShouldBe(DateiRolle.EingebettetesXml);
        inhalt.Elemente.ShouldBe(Alle(inhalt.Wurzel).Count());
        var nummer = Knoten(inhalt, CiiNummer);
        nummer.Begriffe.ShouldBe([new ERechnungBegriffDto("BT-1", "Rechnungsnummer")]);
        nummer.VerwendetFuer.ShouldBe("Rechnungsnummer");
        var verkaeufer = Knoten(inhalt, CiiVerkaeufer);
        verkaeufer.Begriffe.ShouldBe([new ERechnungBegriffDto("BG-4", "Verkäufer")]);
        verkaeufer.VerwendetFuer.ShouldBe("Aussteller");
        verkaeufer.Wert.ShouldBeNull();
        Alle(inhalt.Wurzel).Count(k => k.Begriffe.Count > 0).ShouldBe(2);
    }

    [Fact]
    public void Begriffe_an_Attributen_bleiben_beim_Attribut()
    {
        var mitAttribut = Alle(Projizieren("xrechnung-cii.xml", null).Wurzel).First(k => k.Attribute.Count > 0);
        var attribut = mitAttribut.Attribute[0];

        var inhalt = Projizieren("xrechnung-cii.xml", [new("BT-99", "Test", $"{mitAttribut.Pfad}/@{attribut.Name}")]);

        var knoten = Knoten(inhalt, mitAttribut.Pfad);
        knoten.Attribute[0].Begriffe.ShouldBe([new ERechnungBegriffDto("BT-99", "Test")]);
        knoten.Begriffe.ShouldBeEmpty();
    }

    [Fact]
    public void Begriffe_an_der_Wurzel_werden_verworfen()
    {
        var inhalt = Projizieren("xrechnung-ubl-invoice.xml", [new("BT-24", "Spezifikationskennung", "/ubl:Invoice")]);

        inhalt.Wurzel.Pfad.ShouldBe("/ubl:Invoice");
        inhalt.Wurzel.Begriffe.ShouldBeEmpty();
    }

    [Fact]
    public void Ohne_Begriffe_gibt_es_keine_Zuordnung_ausser_dem_Skonto_Element()
    {
        var xml = """
            <rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100">
              <rsm:ExchangedDocument><ram:ID>RE-1</ram:ID></rsm:ExchangedDocument>
              <ram:ApplicableTradePaymentDiscountTerms><ram:CalculationPercent>2</ram:CalculationPercent></ram:ApplicableTradePaymentDiscountTerms>
            </rsm:CrossIndustryInvoice>
            """;

        var inhalt = ERechnungInhaltProjektion.Projizieren(
            ERechnungBaum.Lesen(Encoding.UTF8.GetBytes(xml)), null, ERechnungBeschriftung.PruefdienstNichtErreichbar, "x.xml", DateiRolle.Original);

        inhalt.Beschriftung.ShouldBe(ERechnungBeschriftung.PruefdienstNichtErreichbar);
        Alle(inhalt.Wurzel).ShouldAllBe(k => k.Begriffe.Count == 0);
        Alle(inhalt.Wurzel).Where(k => k.VerwendetFuer != null).Select(k => (k.Name, k.VerwendetFuer))
            .ShouldBe([("ram:ApplicableTradePaymentDiscountTerms", "Skonto")]);
    }

    [Fact]
    public void Verwendung_nach_dem_ersten_Begriff_der_Tabelle()
    {
        ERechnungVerwendung.Fuer(["BT-999", "BT-112"], "urn:x", "X").ShouldBe("Brutto");
        ERechnungVerwendung.Fuer(["BG-25"], "urn:x", "X").ShouldBe("Positionen");
        ERechnungVerwendung.Fuer(["BT-999"], "urn:x", "X").ShouldBeNull();
    }

    [Theory]
    [InlineData("xrechnung-cii.xml", CiiNummer, CiiDatum, CiiBrutto, "yyyyMMdd")]
    [InlineData("xrechnung-ubl-invoice.xml", "/ubl:Invoice/cbc:ID", "/ubl:Invoice/cbc:IssueDate",
        "/ubl:Invoice/cac:LegalMonetaryTotal/cbc:TaxInclusiveAmount", "yyyy-MM-dd")]
    public void Werte_stimmen_mit_dem_Parser_ueberein(string datei, string nummer, string datum, string brutto, string format)
    {
        var geparst = new ERechnungParser().Parsen(ERechnungBaumTests.Testdatei(datei));

        var inhalt = Projizieren(datei, [
            new("BT-1", "Rechnungsnummer", nummer), new("BT-2", "Rechnungsdatum", datum), new("BT-112", "Gesamtbetrag", brutto),
        ]);

        Knoten(inhalt, nummer).Wert.ShouldBe(geparst.Rechnungsnummer);
        Knoten(inhalt, nummer).VerwendetFuer.ShouldBe("Rechnungsnummer");
        DateOnly.ParseExact(Knoten(inhalt, datum).Wert!, format, CultureInfo.InvariantCulture).ShouldBe(geparst.Rechnungsdatum!.Value);
        Knoten(inhalt, datum).VerwendetFuer.ShouldBe("Rechnungsdatum");
        decimal.Parse(Knoten(inhalt, brutto).Wert!, CultureInfo.InvariantCulture).ShouldBe(geparst.Brutto!.Value);
        Knoten(inhalt, brutto).VerwendetFuer.ShouldBe("Brutto");
    }
}
```

- [ ] **Step 4: Fehlschlag sehen** — Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~ERechnungInhalt|FullyQualifiedName~EnumTests"` — Expected: Build-Fehler (Typen fehlen).

- [ ] **Step 5: Baum**

<!-- datei: backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/Inhalt/ERechnungBaum.cs -->
```csharp
using System.Text;
using System.Xml;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;

namespace Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

/// <summary>Ein Element der XML. <see cref="Pfad"/> folgt KoSIT <c>xr:src-path</c> (siehe <see cref="ERechnungBaum"/>).</summary>
public sealed class XmlKnoten
{
    /// <summary>Name wie in der Datei, mit Präfix.</summary>
    public required string Name { get; init; }

    public required string Namespace { get; init; }

    public required string LokalerName { get; init; }

    public string Pfad { get; internal set; } = "";

    /// <summary>Getrimmter Text eines Elements ohne Kindelemente; <c>null</c> bei Elementen mit Kindern und bei Anhängen.</summary>
    public string? Wert { get; internal set; }

    public ERechnungAnhangDto? Anhang { get; internal set; }

    public List<XmlAttribut> Attribute { get; } = [];

    public List<XmlKnoten> Kinder { get; } = [];
}

/// <summary>Ein Attribut mit Namen wie in der Datei; xmlns-Deklarationen gehören nicht dazu.</summary>
public sealed record XmlAttribut(string Name, string Wert);

/// <summary>
/// Liest eine XML 1:1 als Baum: jedes Element, jedes Attribut, Kommentare und Processing Instructions nicht.
/// Pfade wie KoSIT <c>xr:src-path</c>: <c>/Name</c> je Vorfahr und Element, <c>[n]</c> nur bei gleichnamigen
/// Geschwistern. Anhänge (<c>AttachmentBinaryObject</c>, <c>EmbeddedDocumentBinaryObject</c>) tragen statt des
/// Base64-Texts ihre Größe.
/// </summary>
public static class ERechnungBaum
{
    public const int MaxTiefe = 25;

    private const string NsCii = "urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100";
    private const string NsUblRechnung = "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2";
    private const string NsUblGutschrift = "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2";
    private const string NsRam = "urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100";
    private const string NsCbc = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";

    private static readonly XmlReaderSettings Einstellungen = new()
    {
        DtdProcessing = DtdProcessing.Prohibit,
        XmlResolver = null,
        IgnoreComments = true,
        IgnoreProcessingInstructions = true,
    };

    /// <exception cref="XmlException">Kein wohlgeformtes XML, DOCTYPE oder tiefer als <see cref="MaxTiefe"/> Ebenen.</exception>
    public static XmlKnoten Lesen(byte[] xml)
    {
        using var strom = new MemoryStream(xml, writable: false);
        using var leser = XmlReader.Create(strom, Einstellungen);
        var offen = new Stack<(XmlKnoten Knoten, StringBuilder Text)>();
        XmlKnoten? wurzel = null;
        while (leser.Read())
        {
            switch (leser.NodeType)
            {
                case XmlNodeType.Element:
                    if (offen.Count >= MaxTiefe)
                    {
                        throw new XmlException($"Die XML ist tiefer als {MaxTiefe} Ebenen verschachtelt.");
                    }

                    var knoten = new XmlKnoten { Name = leser.Name, Namespace = leser.NamespaceURI, LokalerName = leser.LocalName };
                    AttributeLesen(leser, knoten);
                    if (offen.TryPeek(out var eltern))
                    {
                        eltern.Knoten.Kinder.Add(knoten);
                    }
                    else
                    {
                        wurzel = knoten;
                    }

                    if (leser.IsEmptyElement)
                    {
                        Abschliessen(knoten, "");
                    }
                    else
                    {
                        offen.Push((knoten, new StringBuilder()));
                    }

                    break;
                case XmlNodeType.Text or XmlNodeType.CDATA or XmlNodeType.Whitespace or XmlNodeType.SignificantWhitespace:
                    if (offen.TryPeek(out var aktuell))
                    {
                        aktuell.Text.Append(leser.Value);
                    }

                    break;
                case XmlNodeType.EndElement:
                    var (fertig, text) = offen.Pop();
                    Abschliessen(fertig, text.ToString());
                    break;
            }
        }

        if (wurzel is null)
        {
            throw new XmlException("Die XML hat kein Wurzelelement.");
        }

        PfadeSetzen(wurzel, "/" + wurzel.Name);
        return wurzel;
    }

    public static ERechnungSyntax Syntax(XmlKnoten wurzel) => (wurzel.Namespace, wurzel.LokalerName) switch
    {
        (NsCii, "CrossIndustryInvoice") => ERechnungSyntax.Cii,
        (NsUblRechnung, "Invoice") => ERechnungSyntax.UblRechnung,
        (NsUblGutschrift, "CreditNote") => ERechnungSyntax.UblGutschrift,
        _ => ERechnungSyntax.Unbekannt,
    };

    /// <summary>Spezifikationskennung (BT-24): CII <c>ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID</c>, UBL <c>CustomizationID</c>.</summary>
    public static string? Profil(XmlKnoten wurzel)
    {
        var knoten = Syntax(wurzel) switch
        {
            ERechnungSyntax.Cii => Kind(Kind(Kind(wurzel, NsCii, "ExchangedDocumentContext"), NsRam, "GuidelineSpecifiedDocumentContextParameter"), NsRam, "ID"),
            ERechnungSyntax.UblRechnung or ERechnungSyntax.UblGutschrift => Kind(wurzel, NsCbc, "CustomizationID"),
            _ => null,
        };
        return string.IsNullOrEmpty(knoten?.Wert) ? null : knoten.Wert;
    }

    public static int Elemente(XmlKnoten wurzel) => 1 + wurzel.Kinder.Sum(Elemente);

    /// <summary>Größe der dekodierten Daten aus der Länge des Base64-Texts (ohne Leerraum, abzüglich Padding).</summary>
    internal static long Base64Bytes(string text)
    {
        long zeichen = 0, padding = 0;
        foreach (var c in text)
        {
            if (char.IsWhiteSpace(c))
            {
                continue;
            }

            zeichen++;
            if (c == '=')
            {
                padding++;
            }
        }

        return Math.Max(0, zeichen / 4 * 3 - padding);
    }

    private static void AttributeLesen(XmlReader leser, XmlKnoten knoten)
    {
        if (!leser.MoveToFirstAttribute())
        {
            return;
        }

        do
        {
            if (leser.Prefix != "xmlns" && leser.Name != "xmlns")
            {
                knoten.Attribute.Add(new XmlAttribut(leser.Name, leser.Value));
            }
        }
        while (leser.MoveToNextAttribute());

        leser.MoveToElement();
    }

    private static void Abschliessen(XmlKnoten knoten, string text)
    {
        if (knoten.Kinder.Count > 0)
        {
            return;
        }

        if (knoten.LokalerName is "AttachmentBinaryObject" or "EmbeddedDocumentBinaryObject")
        {
            knoten.Anhang = new ERechnungAnhangDto(Base64Bytes(text), AttributWert(knoten, "filename"), AttributWert(knoten, "mimeCode"));
            return;
        }

        knoten.Wert = text.Trim();
    }

    private static string? AttributWert(XmlKnoten knoten, string name) =>
        knoten.Attribute.FirstOrDefault(a => a.Name == name)?.Wert;

    private static XmlKnoten? Kind(XmlKnoten? knoten, string ns, string lokalerName) =>
        knoten?.Kinder.FirstOrDefault(k => k.Namespace == ns && k.LokalerName == lokalerName);

    private static void PfadeSetzen(XmlKnoten knoten, string pfad)
    {
        knoten.Pfad = pfad;
        var anzahl = knoten.Kinder.CountBy(k => k.Name).ToDictionary();
        var gesehen = new Dictionary<string, int>();
        foreach (var kind in knoten.Kinder)
        {
            var index = gesehen[kind.Name] = gesehen.GetValueOrDefault(kind.Name) + 1;
            PfadeSetzen(kind, anzahl[kind.Name] > 1 ? $"{pfad}/{kind.Name}[{index}]" : $"{pfad}/{kind.Name}");
        }
    }
}
```

- [ ] **Step 6: Tabellen**

<!-- datei: backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/Inhalt/ERechnungGruppen.cs -->
```csharp
namespace Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

/// <summary>Deutsche Namen der Gruppen (BG) aus EN 16931; <c>l10n/de.xml</c> der KoSIT-Visualisierung hat keine.</summary>
public static class ERechnungGruppen
{
    private static readonly Dictionary<string, string> Namen = new()
    {
        ["BG-1"] = "Bemerkung zur Rechnung",
        ["BG-2"] = "Prozesssteuerung",
        ["BG-3"] = "Vorausgegangene Rechnung",
        ["BG-4"] = "Verkäufer",
        ["BG-5"] = "Postanschrift des Verkäufers",
        ["BG-6"] = "Kontakt des Verkäufers",
        ["BG-7"] = "Käufer",
        ["BG-8"] = "Postanschrift des Käufers",
        ["BG-9"] = "Kontakt des Käufers",
        ["BG-10"] = "Zahlungsempfänger",
        ["BG-11"] = "Steuervertreter des Verkäufers",
        ["BG-12"] = "Postanschrift des Steuervertreters",
        ["BG-13"] = "Lieferinformationen",
        ["BG-14"] = "Rechnungszeitraum",
        ["BG-15"] = "Lieferanschrift",
        ["BG-16"] = "Zahlungsanweisungen",
        ["BG-17"] = "Überweisung",
        ["BG-18"] = "Zahlungskarte",
        ["BG-19"] = "Lastschrift",
        ["BG-20"] = "Nachlass auf Dokumentenebene",
        ["BG-21"] = "Zuschlag auf Dokumentenebene",
        ["BG-22"] = "Gesamtbeträge",
        ["BG-23"] = "Umsatzsteueraufschlüsselung",
        ["BG-24"] = "Rechnungsbegründende Unterlagen",
        ["BG-25"] = "Rechnungsposition",
        ["BG-26"] = "Abrechnungszeitraum der Position",
        ["BG-27"] = "Nachlass auf Positionsebene",
        ["BG-28"] = "Zuschlag auf Positionsebene",
        ["BG-29"] = "Preiseinzelheiten",
        ["BG-30"] = "Umsatzsteuer der Position",
        ["BG-31"] = "Artikelinformationen",
        ["BG-32"] = "Artikeleigenschaften",
    };

    public static string? Bezeichnung(string id) => Namen.GetValueOrDefault(id);
}
```

<!-- datei: backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/Inhalt/ERechnungVerwendung.cs -->
```csharp
namespace Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

/// <summary>
/// Welches Feld des Belegs aus einem Element übernommen wird, passend zu <see cref="ERechnungParser"/>. Bezeichnungen
/// wie bei den DI-Kacheln. Maßgeblich ist der erste Begriff eines Elements, der in der Tabelle steht.
/// </summary>
public static class ERechnungVerwendung
{
    private const string NsRam = "urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100";

    private static readonly Dictionary<string, string> NachBegriff = new()
    {
        ["BT-1"] = "Rechnungsnummer",
        ["BT-2"] = "Rechnungsdatum",
        ["BT-3"] = "Belegart",
        ["BT-5"] = "Währung",
        ["BT-9"] = "Fälligkeitsdatum",
        ["BT-72"] = "Leistungsdatum",
        ["BT-73"] = "Leistung von",
        ["BT-74"] = "Leistung bis",
        ["BT-109"] = "Netto",
        ["BT-110"] = "Steuer",
        ["BT-112"] = "Brutto",
        ["BT-20"] = "Skonto",
        ["BT-25"] = "Bezugsrechnung",
        ["BT-81"] = "Lastschrift (aus der Zahlungsart)",
        ["BG-4"] = "Aussteller",
        ["BT-27"] = "Aussteller: Name",
        ["BT-35"] = "Aussteller: Straße",
        ["BT-38"] = "Aussteller: PLZ",
        ["BT-37"] = "Aussteller: Ort",
        ["BT-40"] = "Aussteller: Land",
        ["BT-31"] = "Aussteller: USt-IdNr.",
        ["BT-32"] = "Aussteller: Steuernummer",
        ["BT-43"] = "Aussteller: E-Mail",
        ["BT-84"] = "Bankverbindung Aussteller: IBAN",
        ["BT-86"] = "Bankverbindung Aussteller: BIC",
        ["BG-7"] = "Empfänger",
        ["BT-44"] = "Empfänger: Name",
        ["BT-50"] = "Empfänger: Straße",
        ["BT-53"] = "Empfänger: PLZ",
        ["BT-52"] = "Empfänger: Ort",
        ["BT-55"] = "Empfänger: Land",
        ["BT-48"] = "Empfänger: USt-IdNr.",
        ["BT-58"] = "Empfänger: E-Mail",
        ["BT-91"] = "Bankverbindung Empfänger: IBAN",
        ["BG-23"] = "Steuerzeilen",
        ["BT-116"] = "Steuerzeile: Netto",
        ["BT-117"] = "Steuerzeile: Steuer",
        ["BT-119"] = "Steuerzeile: Satz",
        ["BG-25"] = "Positionen",
        ["BT-126"] = "Position: Nr.",
        ["BT-153"] = "Position: Bezeichnung",
        ["BT-154"] = "Position: Bezeichnung",
        ["BT-129"] = "Position: Menge",
        ["BT-130"] = "Position: Einheit",
        ["BT-146"] = "Position: Einzelpreis",
        ["BT-131"] = "Position: Gesamt",
        ["BT-152"] = "Position: Steuersatz",
        ["BT-155"] = "Position: Artikelnummer",
        ["BT-156"] = "Position: Artikelnummer",
        ["BT-157"] = "Position: Artikelnummer",
        ["BG-32"] = "Position: Merkmale",
        ["BG-20"] = "Ab-/Zuschläge",
        ["BG-21"] = "Ab-/Zuschläge",
    };

    /// <param name="begriffe">Ids der Begriffe des Elements in der Reihenfolge des Sidecars.</param>
    public static string? Fuer(IEnumerable<string> begriffe, string ns, string lokalerName) =>
        begriffe.Select(id => NachBegriff.GetValueOrDefault(id)).FirstOrDefault(v => v is not null)
        ?? (ns == NsRam && lokalerName == "ApplicableTradePaymentDiscountTerms" ? "Skonto" : null);
}
```

- [ ] **Step 7: Projektion**

<!-- datei: backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/Inhalt/ERechnungInhaltProjektion.cs -->
```csharp
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;

namespace Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

/// <summary>
/// Baum + Begriffe des Sidecars → <see cref="ERechnungInhaltDto"/>. Ein Begriff hängt am Element oder Attribut mit
/// genau seinem Pfad; doppelte Ids zählen einmal, Begriffe an der Wurzel werden verworfen (UBL hängt dort
/// Sammelbegriffe an). Leere Bezeichnungen von Gruppen kommen aus <see cref="ERechnungGruppen"/>.
/// </summary>
public static class ERechnungInhaltProjektion
{
    public static ERechnungInhaltDto Projizieren(
        XmlKnoten wurzel, IReadOnlyList<KositBegriff>? begriffe, ERechnungBeschriftung beschriftung, string datei, DateiRolle rolle)
    {
        var nachPfad = (begriffe ?? [])
            .Where(b => b.Pfad != wurzel.Pfad)
            .GroupBy(b => b.Pfad)
            .ToDictionary(
                g => g.Key,
                g => (IReadOnlyList<ERechnungBegriffDto>)g.DistinctBy(b => b.Id).Select(b => new ERechnungBegriffDto(b.Id, Bezeichnung(b))).ToList());
        return new ERechnungInhaltDto(
            ERechnungBaum.Syntax(wurzel),
            ERechnungBaum.Profil(wurzel),
            datei,
            rolle,
            beschriftung,
            ERechnungBaum.Elemente(wurzel),
            Knoten(wurzel, nachPfad));
    }

    private static string Bezeichnung(KositBegriff begriff) =>
        string.IsNullOrWhiteSpace(begriff.Bezeichnung) ? ERechnungGruppen.Bezeichnung(begriff.Id) ?? "" : begriff.Bezeichnung;

    private static ERechnungKnotenDto Knoten(XmlKnoten knoten, Dictionary<string, IReadOnlyList<ERechnungBegriffDto>> nachPfad)
    {
        var begriffe = nachPfad.GetValueOrDefault(knoten.Pfad) ?? [];
        return new ERechnungKnotenDto(
            knoten.Pfad,
            knoten.Name,
            knoten.Wert,
            knoten.Attribute
                .Select(a => new ERechnungAttributDto(a.Name, a.Wert, nachPfad.GetValueOrDefault($"{knoten.Pfad}/@{a.Name}") ?? []))
                .ToList(),
            begriffe,
            ERechnungVerwendung.Fuer(begriffe.Select(b => b.Id), knoten.Namespace, knoten.LokalerName),
            knoten.Anhang,
            knoten.Kinder.Select(k => Knoten(k, nachPfad)).ToList());
    }
}
```

- [ ] **Step 8: Sidecar-Gegenprobe** in `KositSidecarTests` (Pfade aus dem echten Sidecar finden ihren Knoten):

```csharp
    [Theory]
    [InlineData("xrechnung-cii.xml")]
    [InlineData("xrechnung-ubl.xml")]
    public async Task Jeder_Begriff_des_Sidecars_findet_seinen_Knoten_im_Baum(string datei)
    {
        var xml = Testdatei(datei);
        var wurzel = ERechnungBaum.Lesen(xml);
        IEnumerable<XmlKnoten> Alle(XmlKnoten k) => [k, .. k.Kinder.SelectMany(Alle)];
        var pfade = Alle(wurzel).SelectMany(k => k.Attribute.Select(a => $"{k.Pfad}/@{a.Name}").Prepend(k.Pfad)).ToHashSet();

        var begriffe = (await sidecar.Client.BegriffeAsync(xml, CancellationToken.None)).ShouldNotBeNull();

        begriffe.Where(b => b.Pfad != wurzel.Pfad && !pfade.Contains(b.Pfad)).ShouldBeEmpty();
        begriffe.ShouldContain(b => b.Id == "BG-4");
        begriffe.ShouldContain(b => b.Id == "BG-25");
    }
```

`using Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;` ergänzen.

- [ ] **Step 9: Prüfen**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~ERechnungInhalt|FullyQualifiedName~EnumTests"` — Expected: alle bestanden.
Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --artifacts-path backend/tests/bin/claude-artefakte --filter "FullyQualifiedName~KositSidecarTests"` — Expected: alle bestanden. Schlägt die Gegenprobe fehl, zeigt die Meldung die Pfade, die das Baumformat nicht trifft – dann `ERechnungBaum.PfadeSetzen` anpassen, nicht den Test.

- [ ] **Step 10: Commit** — `teilcommit.sh "E-Rechnung-Baum: XML als Baum mit KoSIT-Pfaden, Begriffe und Verwendung" <alle Dateien des Tasks>`

---

### Task 4: Leser und Endpunkt

**Files:**
- Create: `backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/Inhalt/ERechnungInhaltLeser.cs`, `backend/tests/Biber.Invoice.IntegrationTests/Belege/ERechnungInhaltEndpunktTests.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/ERechnungModul.cs`, `backend/src/Biber.Invoice.Contracts/ApiRouten.cs:58`, `backend/src/Biber.Invoice.Api/Module/Belege/BelegLeseEndpunkte.cs`, `backend/tests/Biber.Invoice.UnitTests/Vertrag/ApiEndpunkte.cs:116`, `docs/api/openapi.json`

**Interfaces:**
- Consumes: Task 2 und 3.
- Produces: `GET /api/belege/{id}/erechnung-inhalt` → `ERechnungInhaltDto`; `ApiRouten.Belege.ERechnungInhalt`.

- [ ] **Step 1: Integrationstests**

<!-- datei: backend/tests/Biber.Invoice.IntegrationTests/Belege/ERechnungInhaltEndpunktTests.cs -->
```csharp
using System.Net;
using System.Security.Cryptography;
using System.Text;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Biber.Invoice.IntegrationTests.Belege;

/// <summary><c>GET /api/belege/{id}/erechnung-inhalt</c>: Dateiwahl, Begriffe vom Sidecar, Fehlerfälle.</summary>
[Collection("Api")]
public sealed class ERechnungInhaltEndpunktTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private static readonly DateTimeOffset Jetzt = new(2026, 11, 30, 8, 0, 0, TimeSpan.Zero);
    private const string PfadNummer = "/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID";

    private static string Cii(string nummer) => $"""
        <?xml version="1.0" encoding="UTF-8"?>
        <rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100">
          <rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
          <rsm:ExchangedDocument><ram:ID>{nummer}</ram:ID></rsm:ExchangedDocument>
        </rsm:CrossIndustryInvoice>
        """;

    private readonly FakeKosit _kosit = new();

    public async Task InitializeAsync()
    {
        fabrik.Zeit.Setze(Jetzt);
        await fabrik.ZuruecksetzenAsync();
        foreach (var rolle in Enum.GetValues<Rolle>())
        {
            var benutzer = Testdaten.Benutzer();
            benutzer.Id = ApiFabrik.BenutzerId(rolle);
            await fabrik.SpeichernAsync(benutzer);
        }
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private static string Route(Guid id) => ApiRouten.Belege.ERechnungInhalt.Replace("{id}", id.ToString());

    private ApiFabrik MitKosit() => fabrik.MitDiensten(d =>
    {
        d.RemoveAll<IKositClient>();
        d.AddSingleton<IKositClient>(_kosit);
    });

    private async Task DateiAsync(Guid belegId, DateiRolle rolle, string name, string? inhalt, string mimeType, int minutenFrueher = 0)
    {
        var pfad = $"{belegId}/{name}";
        var bytes = Encoding.UTF8.GetBytes(inhalt ?? "");
        if (inhalt is not null)
        {
            var absolut = Path.Combine(fabrik.TempOrdner, "ablage", pfad);
            Directory.CreateDirectory(Path.GetDirectoryName(absolut)!);
            await File.WriteAllBytesAsync(absolut, bytes);
        }

        await fabrik.SpeichernAsync(new BelegDatei
        {
            Id = Guid.NewGuid(),
            BelegId = belegId,
            Rolle = rolle,
            Pfad = pfad,
            Sha256 = Convert.ToHexStringLower(SHA256.HashData(bytes)),
            Groesse = bytes.Length,
            MimeType = mimeType,
            AbgelegtAm = Jetzt.AddMinutes(-minutenFrueher),
        });
    }

    private static IEnumerable<ERechnungKnotenDto> Alle(ERechnungKnotenDto k) => [k, .. k.Kinder.SelectMany(Alle)];

    private async Task<ERechnungInhaltDto> LadenAsync(ApiFabrik mit, Guid id)
    {
        var antwort = await mit.ErzeugeClient(Rolle.NurLesen).GetAsync(Route(id));
        antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await antwort.Content.LesenAsync<ERechnungInhaltDto>()).ShouldNotBeNull();
    }

    [Fact]
    public async Task Liefert_die_eingebettete_XML_mit_Begriffen()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(beleg.Id, DateiRolle.Original, "rechnung.pdf", "%PDF", "application/pdf");
        await DateiAsync(beleg.Id, DateiRolle.EingebettetesXml, "factur-x.xml", Cii("RE-1"), "application/xml");
        await using var mit = MitKosit();

        var inhalt = await LadenAsync(mit, beleg.Id);

        inhalt.Syntax.ShouldBe(ERechnungSyntax.Cii);
        inhalt.Profil.ShouldBe("urn:cen.eu:en16931:2017");
        inhalt.Rolle.ShouldBe(DateiRolle.EingebettetesXml);
        inhalt.Datei.ShouldBe("factur-x.xml");
        inhalt.Beschriftung.ShouldBe(ERechnungBeschriftung.Vollstaendig);
        inhalt.Elemente.ShouldBe(6);
        var nummer = Alle(inhalt.Wurzel).Single(k => k.Pfad == PfadNummer);
        nummer.Wert.ShouldBe("RE-1");
        nummer.Begriffe.ShouldBe([new ERechnungBegriffDto("BT-1", "Rechnungsnummer")]);
        nummer.VerwendetFuer.ShouldBe("Rechnungsnummer");
    }

    [Fact]
    public async Task Ohne_eingebettete_XML_das_Original_wenn_es_XML_ist()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(beleg.Id, DateiRolle.Original, "xrechnung.xml", Cii("RE-ORIG"), "application/xml");
        await using var mit = MitKosit();

        var inhalt = await LadenAsync(mit, beleg.Id);

        inhalt.Rolle.ShouldBe(DateiRolle.Original);
        Alle(inhalt.Wurzel).Single(k => k.Pfad == PfadNummer).Wert.ShouldBe("RE-ORIG");
    }

    [Fact]
    public async Task Die_neueste_eingebettete_XML_gilt()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(beleg.Id, DateiRolle.EingebettetesXml, "alt.xml", Cii("RE-ALT"), "application/xml", minutenFrueher: 10);
        await DateiAsync(beleg.Id, DateiRolle.EingebettetesXml, "neu.xml", Cii("RE-NEU"), "application/xml");
        await using var mit = MitKosit();

        var inhalt = await LadenAsync(mit, beleg.Id);

        Alle(inhalt.Wurzel).Single(k => k.Pfad == PfadNummer).Wert.ShouldBe("RE-NEU");
    }

    [Fact]
    public async Task Ohne_XML_ohne_Beleg_oder_ohne_Datei_404()
    {
        var nurPdf = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(nurPdf.Id, DateiRolle.Original, "rechnung.pdf", "%PDF", "application/pdf");
        var ohneDatei = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(ohneDatei.Id, DateiRolle.EingebettetesXml, "weg.xml", null, "application/xml");
        await using var mit = MitKosit();
        var client = mit.ErzeugeClient(Rolle.NurLesen);

        (await client.GetAsync(Route(nurPdf.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(Route(ohneDatei.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(Route(Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Kaputte_XML_422()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(beleg.Id, DateiRolle.EingebettetesXml, "kaputt.xml", "<rsm:Cross", "application/xml");
        await using var mit = MitKosit();

        var antwort = await mit.ErzeugeClient(Rolle.NurLesen).GetAsync(Route(beleg.Id));

        antwort.StatusCode.ShouldBe(HttpStatusCode.UnprocessableEntity);
        (await antwort.Content.LesenAsync<ProblemDetails>()).ShouldNotBeNull().Title.ShouldBe("Die XML-Datei ist nicht lesbar.");
    }

    [Fact]
    public async Task Pruefdienst_weg_liefert_den_Baum_ohne_Begriffe()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(beleg.Id, DateiRolle.EingebettetesXml, "factur-x.xml", Cii("RE-1"), "application/xml");
        _kosit.NichtErreichbar = true;
        await using var mit = MitKosit();

        var inhalt = await LadenAsync(mit, beleg.Id);

        inhalt.Beschriftung.ShouldBe(ERechnungBeschriftung.PruefdienstNichtErreichbar);
        Alle(inhalt.Wurzel).ShouldAllBe(k => k.Begriffe.Count == 0);
        Alle(inhalt.Wurzel).Single(k => k.Pfad == PfadNummer).Wert.ShouldBe("RE-1");
    }

    [Fact]
    public async Task Sidecar_lehnt_ab_oder_Syntax_unbekannt_NichtUnterstuetzt()
    {
        var abgelehnt = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(abgelehnt.Id, DateiRolle.EingebettetesXml, "factur-x.xml", Cii("RE-1"), "application/xml");
        var zugferd1 = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(zugferd1.Id, DateiRolle.EingebettetesXml, "zugferd.xml", "<rsm:CrossIndustryDocument xmlns:rsm=\"urn:ferd:CrossIndustryDocument:invoice:1p0\"/>", "application/xml");
        _kosit.Begriffe = null;
        await using var mit = MitKosit();

        (await LadenAsync(mit, abgelehnt.Id)).Beschriftung.ShouldBe(ERechnungBeschriftung.NichtUnterstuetzt);
        var unbekannt = await LadenAsync(mit, zugferd1.Id);
        unbekannt.Syntax.ShouldBe(ERechnungSyntax.Unbekannt);
        unbekannt.Beschriftung.ShouldBe(ERechnungBeschriftung.NichtUnterstuetzt);
        _kosit.Aufrufe.ShouldBe(1);
    }

    [Fact]
    public async Task Anonym_401() =>
        (await fabrik.ErzeugeAnonymenClient().GetAsync(Route(Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

    private sealed class FakeKosit : IKositClient
    {
        public IReadOnlyList<KositBegriff>? Begriffe { get; set; } = [new("BT-1", "Rechnungsnummer", PfadNummer)];
        public bool NichtErreichbar { get; set; }
        public int Aufrufe { get; private set; }

        public Task<KositErgebnis> ValidierenAsync(byte[] xml, CancellationToken ct) => throw new NotSupportedException();

        public Task<string> VisualisierenAsync(byte[] xml, CancellationToken ct) => throw new NotSupportedException();

        public Task<IReadOnlyList<KositBegriff>?> BegriffeAsync(byte[] xml, CancellationToken ct)
        {
            Aufrufe++;
            return NichtErreichbar ? throw new KositNichtErreichbarException("weg") : Task.FromResult(Begriffe);
        }
    }
}
```

- [ ] **Step 2: Fehlschlag sehen** — Build-Fehler `ApiRouten.Belege enthält keine Definition für ERechnungInhalt`.

- [ ] **Step 3: Route und Vertrag**

`ApiRouten.Belege` nach `DiAnalyse`:

```csharp
        public const string ERechnungInhalt = "/api/belege/{id}/erechnung-inhalt";
```

`ApiEndpunkte` nach der DiAnalyse-Zeile:

```csharp
        Get(Belege.ERechnungInhalt, R.Lesen, "Inhalt der gespeicherten E-Rechnungs-XML als Baum, beschriftet mit den Begriffen aus EN 16931") with { Antwort = typeof(ERechnungInhaltDto) },
```

- [ ] **Step 4: Leser**

<!-- datei: backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/Inhalt/ERechnungInhaltLeser.cs -->
```csharp
using System.Xml;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Belege.Lesen;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

/// <summary>
/// Liest die XML einer E-Rechnung als Baum (<see cref="ERechnungBaum"/>) und beschriftet ihn mit den Begriffen des
/// KoSIT-Sidecars. Datei: die neueste eingebettete XML, sonst das Original, wenn es XML ist. <c>null</c>: keine
/// XML oder die Datei fehlt. Unlesbare XML → <see cref="ERechnungUnlesbarAusnahme"/>. Ist der Sidecar nicht
/// erreichbar oder lehnt er ab, kommt der Baum ohne Begriffe. Speichert nichts.
/// </summary>
public sealed class ERechnungInhaltLeser(
    BiberDbContext db,
    BelegDateiQuelle quelle,
    IKositClient kosit,
    ILogger<ERechnungInhaltLeser> log)
{
    public async Task<ERechnungInhaltDto?> LesenAsync(Guid belegId, CancellationToken ct)
    {
        var kandidaten = await db.BelegDateien.AsNoTracking()
            .Where(d => d.BelegId == belegId && (d.Rolle == DateiRolle.EingebettetesXml || d.Rolle == DateiRolle.Original))
            .OrderByDescending(d => d.AbgelegtAm)
            .Select(d => new { d.Id, d.Rolle, d.MimeType })
            .ToListAsync(ct);
        var eintrag = kandidaten.FirstOrDefault(d => d.Rolle == DateiRolle.EingebettetesXml)
            ?? kandidaten.FirstOrDefault(d =>
                d.Rolle == DateiRolle.Original && (d.MimeType ?? "").Contains("xml", StringComparison.OrdinalIgnoreCase));
        if (eintrag is null || await quelle.DateiAsync(belegId, eintrag.Id, ct) is not { } datei)
        {
            return null;
        }

        var xml = await File.ReadAllBytesAsync(datei.Pfad, ct);
        XmlKnoten wurzel;
        try
        {
            wurzel = ERechnungBaum.Lesen(xml);
        }
        catch (XmlException ex)
        {
            log.LogWarning(ex, "XML von Beleg {Beleg} ist nicht lesbar", belegId);
            throw new ERechnungUnlesbarAusnahme(belegId, ex);
        }

        var (begriffe, beschriftung) = await BeschriftenAsync(belegId, xml, ERechnungBaum.Syntax(wurzel), ct);
        return ERechnungInhaltProjektion.Projizieren(wurzel, begriffe, beschriftung, datei.Dateiname, eintrag.Rolle);
    }

    private async Task<(IReadOnlyList<KositBegriff>? Begriffe, ERechnungBeschriftung Beschriftung)> BeschriftenAsync(
        Guid belegId, byte[] xml, ERechnungSyntax syntax, CancellationToken ct)
    {
        if (syntax == ERechnungSyntax.Unbekannt)
        {
            return (null, ERechnungBeschriftung.NichtUnterstuetzt);
        }

        try
        {
            return await kosit.BegriffeAsync(xml, ct) is { } begriffe
                ? (begriffe, ERechnungBeschriftung.Vollstaendig)
                : (null, ERechnungBeschriftung.NichtUnterstuetzt);
        }
        catch (KositNichtErreichbarException ex)
        {
            log.LogWarning(ex, "KoSIT nicht erreichbar; Inhalt von Beleg {Beleg} ohne Begriffe", belegId);
            return (null, ERechnungBeschriftung.PruefdienstNichtErreichbar);
        }
    }
}

/// <summary>Die gespeicherte XML ist nicht wohlgeformt, hat einen DOCTYPE oder ist zu tief verschachtelt.</summary>
public sealed class ERechnungUnlesbarAusnahme(Guid belegId, Exception innerException)
    : Exception($"Die XML von Beleg {belegId} ist nicht lesbar.", innerException);
```

(Ist `BelegDatei.MimeType` nicht nullable oder `AusgelieferteDatei.Dateiname` nullable, `?? ""` bzw. `?? Path.GetFileName(datei.Pfad)` passend setzen.)

`ERechnungModul.Registrieren`: `dienste.AddScoped<ERechnungInhaltLeser>();` und `using Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;`.

- [ ] **Step 5: Endpunkt** in `BelegLeseEndpunkte`:

```csharp
        app.MapGet(ApiRouten.Belege.ERechnungInhalt, ERechnungInhaltAsync).RequireAuthorization(Richtlinien.Lesen);
```

```csharp
    private static async Task<IResult> ERechnungInhaltAsync(Guid id, ERechnungInhaltLeser leser, CancellationToken ct)
    {
        try
        {
            return await leser.LesenAsync(id, ct) is { } inhalt ? TypedResults.Ok(inhalt) : NichtGefunden();
        }
        catch (ERechnungUnlesbarAusnahme)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status422UnprocessableEntity, title: "Die XML-Datei ist nicht lesbar.");
        }
    }
```

`using Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;`; Klassenkommentar: „…, DI-Analyse und Inhalt der E-Rechnung, …“.

- [ ] **Step 6: Vertrag erzeugen** — Run: `BIBER_OPENAPI_SCHREIBEN=1 dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests`, danach ohne die Variable: alle bestanden. `git diff docs/api/openapi.json` zeigt nur den neuen Pfad und die fünf Schemas plus zwei Enums neben den Änderungen des Benutzers.

- [ ] **Step 7: Prüfen** — Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --artifacts-path backend/tests/bin/claude-artefakte --filter "FullyQualifiedName~ERechnungInhaltEndpunktTests|FullyQualifiedName~Autorisierung"` — Expected: alle bestanden.

- [ ] **Step 8: Commit** — `teilcommit.sh "E-Rechnung-Baum: Endpunkt erechnung-inhalt" <Dateien des Tasks inkl. docs/api/openapi.json>`

---

### Task 5: Frontend-API und Mock

**Files:**
- Modify: `frontend/src/api/schema.d.ts` (generiert), `frontend/src/api/typen.ts`, `frontend/src/api/belege.ts`, `frontend/src/mocks/handlers/belege.ts`
- Create: `frontend/src/mocks/fixtures/erechnungInhalt.ts`

**Interfaces:**
- Produces: Typen `ERechnungInhalt`, `ERechnungKnoten`, `ERechnungBegriff`, `ERechnungSyntax`, `ERechnungBeschriftung`; `belegeKeys.erechnungInhalt(id)`; `useERechnungInhalt(id: string, aktiv: boolean)` → `UseQueryResult<ERechnungInhalt | null>`; Fixture-Helfer `baueKnoten(bau: KnotenBau, elternPfad?: string, index?: number): ERechnungKnoten` und `erechnungInhalt(beleg: BelegDetail): ERechnungInhalt | null`.

- [ ] **Step 1:** `cd frontend && npm run gen:api`; `git diff src/api/schema.d.ts` zeigt den neuen Pfad und die Schemas.

- [ ] **Step 2:** `typen.ts` nach `DiFeld`:

```ts
export type ERechnungInhalt = S['ERechnungInhaltDto']
export type ERechnungKnoten = S['ERechnungKnotenDto']
export type ERechnungBegriff = S['ERechnungBegriffDto']
export type ERechnungSyntax = S['ERechnungSyntax']
export type ERechnungBeschriftung = S['ERechnungBeschriftung']
```

- [ ] **Step 3:** `belege.ts`: Schlüssel `erechnungInhalt: (id: string) => ['belege', 'erechnung-inhalt', id] as const,` und nach `useDiAnalyse`:

```ts
/**
 * Inhalt der E-Rechnungs-XML als Baum; `null`, wenn der Beleg keine XML hat (404). Fehlen die Bezeichnungen, weil
 * der Prüfdienst nicht erreichbar war, gilt das Ergebnis sofort als veraltet und wird beim nächsten Öffnen neu geholt.
 */
export function useERechnungInhalt(id: string, aktiv: boolean) {
  return useQuery({
    queryKey: belegeKeys.erechnungInhalt(id),
    enabled: aktiv,
    staleTime: (abfrage) => (abfrage.state.data?.beschriftung === 'Vollstaendig' ? Infinity : 0),
    queryFn: async ({ signal }) => {
      try {
        return await daten(api.GET('/api/belege/{id}/erechnung-inhalt', { params: { path: { id } }, signal }))
      } catch (fehler) {
        if (fehler instanceof ApiFehler && fehler.status === 404) return null
        throw fehler
      }
    },
  })
}
```

- [ ] **Step 4: Fixture**

<!-- datei: frontend/src/mocks/fixtures/erechnungInhalt.ts -->
```ts
import type { BelegDetail, ERechnungAnhang, ERechnungInhalt, ERechnungKnoten } from '@/api/typen'

type Begriff = [id: string, bezeichnung: string]

/** Kurzform eines Knotens; Pfade und Indizes ergänzt `baueKnoten` wie KoSIT `xr:src-path`. */
export interface KnotenBau {
  name: string
  wert?: string
  begriffe?: Begriff[]
  verwendetFuer?: string
  attribute?: Array<[name: string, wert: string, begriffe?: Begriff[]]>
  anhang?: ERechnungAnhang
  kinder?: KnotenBau[]
}

const begriffe = (liste: Begriff[] = []) => liste.map(([id, bezeichnung]) => ({ id, bezeichnung }))

export function baueKnoten(bau: KnotenBau, elternPfad = '', index?: number): ERechnungKnoten {
  const pfad = `${elternPfad}/${bau.name}${index ? `[${index}]` : ''}`
  const kinder = bau.kinder ?? []
  const anzahl = new Map<string, number>()
  for (const k of kinder) anzahl.set(k.name, (anzahl.get(k.name) ?? 0) + 1)
  const gesehen = new Map<string, number>()
  return {
    pfad,
    name: bau.name,
    wert: kinder.length > 0 || bau.anhang ? null : (bau.wert ?? ''),
    attribute: (bau.attribute ?? []).map(([name, wert, b]) => ({ name, wert, begriffe: begriffe(b) })),
    begriffe: begriffe(bau.begriffe),
    verwendetFuer: bau.verwendetFuer ?? null,
    anhang: bau.anhang ?? null,
    kinder: kinder.map((k) => {
      const n = (gesehen.get(k.name) ?? 0) + 1
      gesehen.set(k.name, n)
      return baueKnoten(k, pfad, (anzahl.get(k.name) ?? 0) > 1 ? n : undefined)
    }),
  }
}

function zaehlen(knoten: ERechnungKnoten): number {
  return 1 + knoten.kinder.reduce((summe, k) => summe + zaehlen(k), 0)
}

const betrag = (wert: number) => wert.toFixed(2)
const datum = (iso: string) => iso.replaceAll('-', '')

/** Inhalt im CII-Aufbau aus den Daten eines Mock-Belegs; `null` ohne eingebettete XML. */
export function erechnungInhalt(beleg: BelegDetail): ERechnungInhalt | null {
  const xml = beleg.dateien.find((d) => d.rolle === 'EingebettetesXml')
  if (!beleg.istERechnung || !xml) return null
  const eur: [string, string] = ['currencyID', beleg.waehrung]
  const wurzel = baueKnoten({
    name: 'rsm:CrossIndustryInvoice',
    kinder: [
      {
        name: 'rsm:ExchangedDocumentContext',
        begriffe: [['BG-2', 'Prozesssteuerung']],
        kinder: [
          {
            name: 'ram:GuidelineSpecifiedDocumentContextParameter',
            kinder: [
              {
                name: 'ram:ID',
                wert: 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
                begriffe: [['BT-24', 'Spezifikationskennung']],
              },
            ],
          },
        ],
      },
      {
        name: 'rsm:ExchangedDocument',
        kinder: [
          { name: 'ram:ID', wert: beleg.rechnungsnummer ?? '', begriffe: [['BT-1', 'Rechnungsnummer']], verwendetFuer: 'Rechnungsnummer' },
          { name: 'ram:TypeCode', wert: '380', begriffe: [['BT-3', 'Code für den Rechnungstyp']], verwendetFuer: 'Belegart' },
          {
            name: 'ram:IssueDateTime',
            kinder: [
              {
                name: 'udt:DateTimeString',
                wert: datum(beleg.rechnungsdatum ?? ''),
                attribute: [['format', '102']],
                begriffe: [['BT-2', 'Rechnungsdatum']],
                verwendetFuer: 'Rechnungsdatum',
              },
            ],
          },
        ],
      },
      {
        name: 'rsm:SupplyChainTradeTransaction',
        kinder: [
          ...beleg.positionen.map(
            (p): KnotenBau => ({
              name: 'ram:IncludedSupplyChainTradeLineItem',
              begriffe: [['BG-25', 'Rechnungsposition']],
              verwendetFuer: 'Positionen',
              kinder: [
                {
                  name: 'ram:AssociatedDocumentLineDocument',
                  kinder: [{ name: 'ram:LineID', wert: String(p.nr), begriffe: [['BT-126', 'Kennung der Rechnungsposition']], verwendetFuer: 'Position: Nr.' }],
                },
                {
                  name: 'ram:SpecifiedTradeProduct',
                  begriffe: [['BG-31', 'Artikelinformationen']],
                  kinder: [{ name: 'ram:Name', wert: p.text, begriffe: [['BT-153', 'Artikelname']], verwendetFuer: 'Position: Bezeichnung' }],
                },
                {
                  name: 'ram:SpecifiedLineTradeDelivery',
                  kinder: [
                    {
                      name: 'ram:BilledQuantity',
                      wert: String(p.menge ?? 1),
                      attribute: [['unitCode', p.einheit ?? 'C62', [['BT-130', 'Einheit']]]],
                      begriffe: [['BT-129', 'Menge']],
                      verwendetFuer: 'Position: Menge',
                    },
                  ],
                },
                {
                  name: 'ram:SpecifiedLineTradeSettlement',
                  kinder: [
                    {
                      name: 'ram:SpecifiedTradeSettlementLineMonetarySummation',
                      kinder: [{ name: 'ram:LineTotalAmount', wert: betrag(p.gesamt), begriffe: [['BT-131', 'Nettobetrag der Rechnungsposition']], verwendetFuer: 'Position: Gesamt' }],
                    },
                  ],
                },
              ],
            }),
          ),
          {
            name: 'ram:ApplicableHeaderTradeAgreement',
            kinder: [
              {
                name: 'ram:SellerTradeParty',
                begriffe: [['BG-4', 'Verkäufer']],
                verwendetFuer: 'Aussteller',
                kinder: [{ name: 'ram:Name', wert: beleg.korrespondent?.name ?? '', begriffe: [['BT-27', 'Name']], verwendetFuer: 'Aussteller: Name' }],
              },
              {
                name: 'ram:AdditionalReferencedDocument',
                begriffe: [['BG-24', 'Rechnungsbegründende Unterlagen']],
                kinder: [
                  { name: 'ram:IssuerAssignedID', wert: 'LS-4711', begriffe: [['BT-122', 'Kennung der rechnungsbegründenden Unterlage']] },
                  {
                    name: 'ram:AttachmentBinaryObject',
                    attribute: [['mimeCode', 'application/pdf'], ['filename', 'lieferschein.pdf']],
                    begriffe: [['BT-125', 'Anhangsdokument']],
                    anhang: { bytes: 48_213, dateiname: 'lieferschein.pdf', mimeType: 'application/pdf' },
                  },
                ],
              },
            ],
          },
          {
            name: 'ram:ApplicableHeaderTradeSettlement',
            kinder: [
              { name: 'ram:InvoiceCurrencyCode', wert: beleg.waehrung, begriffe: [['BT-5', 'Code für die Rechnungswährung']], verwendetFuer: 'Währung' },
              {
                name: 'ram:SpecifiedTradeSettlementHeaderMonetarySummation',
                begriffe: [['BG-22', 'Gesamtbeträge']],
                kinder: [
                  { name: 'ram:TaxBasisTotalAmount', wert: betrag(beleg.netto ?? 0), begriffe: [['BT-109', 'Summe ohne Umsatzsteuer']], verwendetFuer: 'Netto' },
                  { name: 'ram:TaxTotalAmount', wert: betrag(beleg.steuer ?? 0), attribute: [eur], begriffe: [['BT-110', 'Summe Umsatzsteuer']], verwendetFuer: 'Steuer' },
                  { name: 'ram:GrandTotalAmount', wert: betrag(beleg.brutto ?? 0), begriffe: [['BT-112', 'Gesamtbetrag einschließlich Umsatzsteuer']], verwendetFuer: 'Brutto' },
                ],
              },
            ],
          },
        ],
      },
    ],
  })
  return {
    syntax: 'Cii',
    profil: 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
    datei: xml.pfad.split('/').pop() ?? 'rechnung.xml',
    rolle: 'EingebettetesXml',
    beschriftung: 'Vollstaendig',
    elemente: zaehlen(wurzel),
    wurzel,
  }
}
```

(`ERechnungAnhang` als weiteren Alias `export type ERechnungAnhang = S['ERechnungAnhangDto']` in `typen.ts` aufnehmen. Nullable Felder des Belegs je nach `BelegDetail`-Typ mit `??` absichern, wie oben.)

- [ ] **Step 5: Handler** in `belegeRouten` nach der DI-Analyse-Route:

```ts
  route('get', '/api/belege/{id}/erechnung-inhalt', 'Lesen', ({ params }) => {
    const beleg = findeBeleg(params.id)
    if (!beleg) return nichtGefunden('Beleg')
    const inhalt = erechnungInhalt(beleg)
    return inhalt ? HttpResponse.json(inhalt) : nichtGefunden('XML-Datei')
  }),
```

`import { erechnungInhalt } from '../fixtures/erechnungInhalt'`.

- [ ] **Step 6: Prüfen** — Run: `npx tsc -b --noEmit && npx eslint src/api src/mocks && npx prettier --check src/api/typen.ts src/api/belege.ts src/mocks/fixtures/erechnungInhalt.ts src/mocks/handlers/belege.ts` — Expected: ohne Fehler.

- [ ] **Step 7: Commit** — `teilcommit.sh "E-Rechnung-Baum: Frontend-API und Mock" frontend/src/api/schema.d.ts frontend/src/api/typen.ts frontend/src/api/belege.ts frontend/src/mocks/fixtures/erechnungInhalt.ts frontend/src/mocks/handlers/belege.ts`

---

### Task 6: Baumlogik `baum.ts`

**Files:**
- Create: `frontend/src/features/belege/detail/erechnung/baum.ts`, `frontend/src/features/belege/detail/erechnung/baum.test.ts`

**Interfaces:**
- Consumes: `ERechnungKnoten`, `baueKnoten` (Task 5).
- Produces: `BaumZeile { knoten; tiefe }`, `FilterErgebnis { relevant; treffer; aufgeklappt }`, `startAufgeklappt(wurzel): Set<string>`, `allePfadeMitKindern(wurzel): Set<string>`, `filtern(wurzel, suche): FilterErgebnis | null`, `sichtbareZeilen(wurzel, aufgeklappt, filter): BaumZeile[]`, `groesse(bytes): string`, `kurz(text, max): string`.

- [ ] **Step 1: Tests**

<!-- datei: frontend/src/features/belege/detail/erechnung/baum.test.ts -->
```ts
import { describe, expect, it } from 'vitest'
import { baueKnoten } from '@/mocks/fixtures/erechnungInhalt'
import { allePfadeMitKindern, filtern, groesse, kurz, sichtbareZeilen, startAufgeklappt } from './baum'

const wurzel = baueKnoten({
  name: 'R',
  kinder: [
    { name: 'Kopf', kinder: [{ name: 'ID', wert: 'RE-1', begriffe: [['BT-1', 'Rechnungsnummer']], verwendetFuer: 'Rechnungsnummer' }, { name: 'Notiz', wert: 'Bitte zahlen' }] },
    {
      name: 'Pos',
      begriffe: [['BG-25', 'Rechnungsposition']],
      verwendetFuer: 'Positionen',
      kinder: [{ name: 'Name', wert: 'Hosting', verwendetFuer: 'Position: Bezeichnung' }],
    },
    {
      name: 'Pos',
      begriffe: [['BG-25', 'Rechnungsposition']],
      verwendetFuer: 'Positionen',
      kinder: [{ name: 'Menge', wert: '2', attribute: [['unitCode', 'HUR', [['BT-130', 'Einheit']]]] }],
    },
    { name: 'Leer', kinder: [{ name: 'X', wert: '' }] },
  ],
})

const pfade = (zeilen: ReturnType<typeof sichtbareZeilen>) => zeilen.map((z) => `${'  '.repeat(z.tiefe)}${z.knoten.pfad}`)

describe('startAufgeklappt', () => {
  it('klappt die Wurzel und die Vorfahren übernommener Felder auf, aber keine Position', () => {
    expect([...startAufgeklappt(wurzel)].sort()).toEqual(['/R', '/R/Kopf'])
  })
})

describe('sichtbareZeilen', () => {
  it('zeigt Kinder nur unter aufgeklappten Knoten', () => {
    expect(pfade(sichtbareZeilen(wurzel, startAufgeklappt(wurzel), null))).toEqual([
      '/R',
      '  /R/Kopf',
      '    /R/Kopf/ID',
      '    /R/Kopf/Notiz',
      '  /R/Pos[1]',
      '  /R/Pos[2]',
      '  /R/Leer',
    ])
  })

  it('zeigt mit „Alle auf“ alles', () => {
    expect(sichtbareZeilen(wurzel, allePfadeMitKindern(wurzel), null)).toHaveLength(11)
  })
})

describe('filtern', () => {
  it('liefert nichts ohne Suchtext', () => {
    expect(filtern(wurzel, '  ')).toBeNull()
  })

  it('findet Bezeichnung, Wert und Attributwert ohne Groß-/Kleinschreibung', () => {
    expect([...filtern(wurzel, 'rechnungsnummer')!.treffer]).toEqual(['/R/Kopf/ID'])
    expect([...filtern(wurzel, 'BITTE')!.treffer]).toEqual(['/R/Kopf/Notiz'])
    expect([...filtern(wurzel, 'hur')!.treffer]).toEqual(['/R/Pos[2]/Menge'])
  })

  it('sucht BT/BG-Nummern exakt', () => {
    expect([...filtern(wurzel, 'bt-1')!.treffer]).toEqual(['/R/Kopf/ID'])
    expect([...filtern(wurzel, 'BT-130')!.treffer]).toEqual(['/R/Pos[2]/Menge'])
    expect([...filtern(wurzel, 'bg-25')!.treffer]).toEqual(['/R/Pos[1]', '/R/Pos[2]'])
  })

  it('zeigt Treffer mit aufgeklappten Vorfahren und unter einem Treffer alles, sobald er aufgeklappt wird', () => {
    const filter = filtern(wurzel, 'bg-25')!
    expect([...filter.aufgeklappt]).toEqual(['/R'])
    expect(pfade(sichtbareZeilen(wurzel, filter.aufgeklappt, filter))).toEqual(['/R', '  /R/Pos[1]', '  /R/Pos[2]'])
    expect(pfade(sichtbareZeilen(wurzel, new Set([...filter.aufgeklappt, '/R/Pos[1]']), filter))).toEqual([
      '/R',
      '  /R/Pos[1]',
      '    /R/Pos[1]/Name',
      '  /R/Pos[2]',
    ])
  })

  it('meldet keine Treffer', () => {
    expect(filtern(wurzel, 'gibt es nicht')!.treffer.size).toBe(0)
  })
})

describe('groesse und kurz', () => {
  it('formatiert Bytes', () => {
    expect(groesse(850)).toBe('850 B')
    expect(groesse(48_213)).toBe('47 KB')
    expect(groesse(1_572_864)).toBe('1,5 MB')
  })

  it('kürzt lange Texte mit Auslassungszeichen', () => {
    expect(kurz('abc', 5)).toBe('abc')
    expect(kurz('abcdefgh', 5)).toBe('abcd…')
  })
})
```

- [ ] **Step 2: Fehlschlag sehen** — Run: `npx vitest run src/features/belege/detail/erechnung/baum.test.ts` — Expected: FAIL, Modul `./baum` fehlt.

- [ ] **Step 3: Implementierung**

<!-- datei: frontend/src/features/belege/detail/erechnung/baum.ts -->
```ts
import type { ERechnungKnoten } from '@/api/typen'

/** Eine sichtbare Zeile des Baums. */
export interface BaumZeile {
  knoten: ERechnungKnoten
  tiefe: number
}

/** Ergebnis eines Filters: Treffer, Treffer samt Vorfahren und die beim Filtern aufgeklappten Vorfahren. */
export interface FilterErgebnis {
  relevant: Set<string>
  treffer: Set<string>
  aufgeklappt: Set<string>
}

function* alle(knoten: ERechnungKnoten): Generator<ERechnungKnoten> {
  yield knoten
  for (const kind of knoten.kinder) yield* alle(kind)
}

const istPosition = (knoten: ERechnungKnoten) => knoten.begriffe.some((b) => b.id === 'BG-25')

/** Wurzel und alle Vorfahren übernommener Felder; Positionen (BG-25) bleiben zu, auch was in ihnen steht. */
export function startAufgeklappt(wurzel: ERechnungKnoten): Set<string> {
  const auf = new Set<string>([wurzel.pfad])
  const besuchen = (knoten: ERechnungKnoten, vorfahren: string[]) => {
    if (knoten.verwendetFuer) for (const pfad of vorfahren) auf.add(pfad)
    if (istPosition(knoten)) return
    for (const kind of knoten.kinder) besuchen(kind, [...vorfahren, knoten.pfad])
  }
  besuchen(wurzel, [])
  return auf
}

export function allePfadeMitKindern(wurzel: ERechnungKnoten): Set<string> {
  return new Set([...alle(wurzel)].filter((k) => k.kinder.length > 0).map((k) => k.pfad))
}

function texte(knoten: ERechnungKnoten): string[] {
  return [
    knoten.name,
    knoten.wert ?? '',
    knoten.verwendetFuer ?? '',
    knoten.anhang?.dateiname ?? '',
    ...knoten.begriffe.map((b) => b.bezeichnung),
    ...knoten.attribute.flatMap((a) => [a.name, a.wert, ...a.begriffe.map((b) => b.bezeichnung)]),
  ]
}

function ids(knoten: ERechnungKnoten): string[] {
  return [...knoten.begriffe, ...knoten.attribute.flatMap((a) => a.begriffe)].map((b) => b.id.toLowerCase())
}

/**
 * Filtert nach Bezeichnung, Elementname, Wert und Attributen (ohne Groß-/Kleinschreibung); eine BT/BG-Nummer
 * („BT-1“) trifft nur genau diesen Begriff. `null` ohne Suchtext.
 */
export function filtern(wurzel: ERechnungKnoten, suche: string): FilterErgebnis | null {
  const q = suche.trim().toLocaleLowerCase('de')
  if (!q) return null
  const nachId = /^b[gt]-\d+$/.test(q)
  const passt = (knoten: ERechnungKnoten) =>
    nachId ? ids(knoten).includes(q) : texte(knoten).some((t) => t.toLocaleLowerCase('de').includes(q))
  const ergebnis: FilterErgebnis = { relevant: new Set(), treffer: new Set(), aufgeklappt: new Set() }
  const besuchen = (knoten: ERechnungKnoten, vorfahren: string[]) => {
    if (passt(knoten)) {
      ergebnis.treffer.add(knoten.pfad)
      ergebnis.relevant.add(knoten.pfad)
      for (const pfad of vorfahren) {
        ergebnis.relevant.add(pfad)
        ergebnis.aufgeklappt.add(pfad)
      }
    }
    for (const kind of knoten.kinder) besuchen(kind, [...vorfahren, knoten.pfad])
  }
  besuchen(wurzel, [])
  return ergebnis
}

/**
 * Zeilen in Dokumentreihenfolge: Kinder nur unter aufgeklappten Knoten. Mit Filter nur Treffer und ihre
 * Vorfahren; unter einem Treffer erscheint alles, sobald er aufgeklappt ist.
 */
export function sichtbareZeilen(
  wurzel: ERechnungKnoten,
  aufgeklappt: Set<string>,
  filter: FilterErgebnis | null,
): BaumZeile[] {
  const zeilen: BaumZeile[] = []
  const besuchen = (knoten: ERechnungKnoten, tiefe: number, unterTreffer: boolean) => {
    if (filter && !unterTreffer && !filter.relevant.has(knoten.pfad)) return
    zeilen.push({ knoten, tiefe })
    if (knoten.kinder.length === 0 || !aufgeklappt.has(knoten.pfad)) return
    const darunter = unterTreffer || (filter?.treffer.has(knoten.pfad) ?? false)
    for (const kind of knoten.kinder) besuchen(kind, tiefe + 1, darunter)
  }
  besuchen(wurzel, 0, false)
  return zeilen
}

export function groesse(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`
}

export function kurz(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
```

- [ ] **Step 4: Prüfen** — Run: `npx vitest run src/features/belege/detail/erechnung/baum.test.ts` — Expected: PASS.

- [ ] **Step 5: Commit** — `teilcommit.sh "E-Rechnung-Baum: Filter, Startzustand und sichtbare Zeilen als reine Logik" frontend/src/features/belege/detail/erechnung/baum.ts frontend/src/features/belege/detail/erechnung/baum.test.ts`

---

### Task 7: Ansicht `ERechnungBaum`

**Files:**
- Create: `frontend/src/features/belege/detail/Angabe.tsx`, `frontend/src/features/belege/detail/erechnung/ERechnungBaum.tsx`, `frontend/src/features/belege/detail/erechnung/ERechnungBaum.test.tsx`
- Modify: `frontend/src/features/belege/detail/diAnalyse/Details.tsx` (KopierKnopf, Angabe, `liste` entfernen und aus `../Angabe` importieren)

**Interfaces:**
- Consumes: Task 5 und 6.
- Produces: `Angabe({ titel, kopieren?, children })`, `angabenListe` (Klassen), `ERechnungBaum({ belegId, ersatz })`, `ERechnungInhaltAnsicht({ inhalt })`.

- [ ] **Step 1: `Angabe.tsx`** – die bisherigen Funktionen aus `Details.tsx` unverändert verschieben:

<!-- datei: frontend/src/features/belege/detail/Angabe.tsx -->
```tsx
import type { ReactNode } from 'react'
import { Icon } from '@/components/Icon'
import { useToast } from '@/components/toast'

/** Klassen für die `<dl>` mit {@link Angabe}n: Titel links, Inhalt rechts. */
export const angabenListe = 'm-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]'

function KopierKnopf({ text, label }: { text: string; label: string }) {
  const toast = useToast()
  async function kopieren() {
    try {
      await navigator.clipboard.writeText(text)
      toast.erfolg('Kopiert')
    } catch {
      toast.fehler('Kopieren nicht möglich')
    }
  }
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => void kopieren()}
      className="inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gedaempft-stark hover:bg-hover"
    >
      <Icon name="content_copy" className="text-[16px]" />
    </button>
  )
}

/** Eine Angabe der Liste; mit `kopieren` steht daneben „<titel> kopieren“. */
export function Angabe({ titel, kopieren, children }: { titel: string; kopieren?: string | null; children: ReactNode }) {
  return (
    <>
      <dt className="text-gedaempft">{titel}</dt>
      <dd className="m-0 flex min-w-0 items-start gap-1">
        <span className="min-w-0 flex-1 break-words">{children}</span>
        {kopieren && <KopierKnopf text={kopieren} label={`${titel} kopieren`} />}
      </dd>
    </>
  )
}
```

In `Details.tsx`: `KopierKnopf`, `Angabe` und `const liste` löschen, `import { Angabe, angabenListe } from '../Angabe'`, `className={liste}` → `className={angabenListe}`; nicht mehr benötigte Importe (`useToast`, ggf. `Icon`, `ReactNode`) entfernen.

Run: `npx vitest run src/features/belege/detail/diAnalyse` — Expected: PASS (reines Verschieben).

- [ ] **Step 2: Tests**

<!-- datei: frontend/src/features/belege/detail/erechnung/ERechnungBaum.test.tsx -->
```tsx
import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ERechnungInhalt } from '@/api/typen'
import { baueKnoten } from '@/mocks/fixtures/erechnungInhalt'
import { renderMitApp } from '@/test/render'
import { ERechnungInhaltAnsicht } from './ERechnungBaum'

const wurzel = baueKnoten({
  name: 'rsm:CrossIndustryInvoice',
  kinder: [
    {
      name: 'rsm:ExchangedDocument',
      kinder: [
        { name: 'ram:ID', wert: 'RE-2026-0815', begriffe: [['BT-1', 'Rechnungsnummer']], verwendetFuer: 'Rechnungsnummer' },
        { name: 'ram:IncludedNote', kinder: [{ name: 'ram:Content', wert: 'Danke für den Auftrag' }] },
      ],
    },
    {
      name: 'ram:IncludedSupplyChainTradeLineItem',
      begriffe: [['BG-25', 'Rechnungsposition']],
      verwendetFuer: 'Positionen',
      kinder: [{ name: 'ram:BilledQuantity', wert: '2', attribute: [['unitCode', 'HUR', [['BT-130', 'Einheit']]]] }],
    },
    {
      name: 'ram:AttachmentBinaryObject',
      attribute: [['filename', 'lieferschein.pdf']],
      anhang: { bytes: 48_213, dateiname: 'lieferschein.pdf', mimeType: 'application/pdf' },
    },
  ],
})

const inhalt = (anders: Partial<ERechnungInhalt> = {}): ERechnungInhalt => ({
  syntax: 'Cii',
  profil: 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
  datei: 'factur-x.xml',
  rolle: 'EingebettetesXml',
  beschriftung: 'Vollstaendig',
  elemente: 8,
  wurzel,
  ...anders,
})

const zeile = (name: string) => screen.getByRole('button', { name: new RegExp(name) })

describe('ERechnungInhaltAnsicht', () => {
  it('zeigt Kopf und den Startzustand mit dem übernommenen Feld', () => {
    renderMitApp(<ERechnungInhaltAnsicht inhalt={inhalt()} />)

    const kopf = screen.getByRole('list', { name: 'Angaben zur E-Rechnung' })
    expect(kopf).toHaveTextContent('SyntaxCII')
    expect(kopf).toHaveTextContent('Elemente8')
    expect(kopf).toHaveTextContent('Quelleeingebettete XML factur-x.xml')
    expect(within(kopf).getByTitle(/xrechnung_3\.0$/)).toBeInTheDocument()
    expect(zeile('Rechnungsnummer')).toHaveTextContent('BT-1')
    expect(zeile('Rechnungsnummer')).toHaveTextContent('RE-2026-0815')
    expect(zeile('Rechnungsnummer')).toHaveTextContent('→ Rechnungsnummer')
    expect(zeile('Rechnungsposition')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ram:BilledQuantity/ })).not.toBeInTheDocument()
    expect(zeile('ram:AttachmentBinaryObject')).toHaveTextContent('Anhang · 47 KB')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('zeigt den Hinweis, wenn der Prüfdienst fehlt', () => {
    renderMitApp(<ERechnungInhaltAnsicht inhalt={inhalt({ beschriftung: 'PruefdienstNichtErreichbar' })} />)

    expect(screen.getByRole('status')).toHaveTextContent(
      'Der Prüfdienst ist nicht erreichbar. Der Inhalt erscheint ohne Bezeichnungen und ohne Zuordnung zu den Feldern des Belegs.',
    )
  })

  it('klappt auf und zu und zeigt Details mit Kopierknopf', async () => {
    const schreiben = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: schreiben }, configurable: true })
    const { nutzer } = renderMitApp(<ERechnungInhaltAnsicht inhalt={inhalt()} />)

    await nutzer.click(screen.getByRole('button', { name: 'ram:IncludedSupplyChainTradeLineItem aufklappen' }))
    await nutzer.click(zeile('ram:BilledQuantity'))
    expect(zeile('ram:BilledQuantity')).toHaveAttribute('aria-pressed', 'true')
    const details = screen.getByRole('group', { name: 'Details zu ram:BilledQuantity' })
    expect(details).toHaveTextContent('/rsm:CrossIndustryInvoice/ram:IncludedSupplyChainTradeLineItem/ram:BilledQuantity')
    expect(details).toHaveTextContent('@unitCode')
    expect(details).toHaveTextContent('HURBT-130 Einheit')

    await nutzer.click(within(details).getByRole('button', { name: 'Wert kopieren' }))
    expect(schreiben).toHaveBeenCalledWith('2')

    await nutzer.click(zeile('ram:BilledQuantity'))
    expect(screen.queryByRole('group', { name: /Details zu/ })).not.toBeInTheDocument()
  })

  it('filtert und klappt mit „Alle auf“/„Alle zu“', async () => {
    const { nutzer } = renderMitApp(<ERechnungInhaltAnsicht inhalt={inhalt()} />)

    await nutzer.type(screen.getByRole('searchbox', { name: 'Filtern' }), 'danke')
    expect(zeile('ram:Content')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Rechnungsnummer/ })).not.toBeInTheDocument()

    await nutzer.clear(screen.getByRole('searchbox', { name: 'Filtern' }))
    await nutzer.type(screen.getByRole('searchbox', { name: 'Filtern' }), 'gibt es nicht')
    expect(screen.getByText('Keine Treffer.')).toBeInTheDocument()

    await nutzer.clear(screen.getByRole('searchbox', { name: 'Filtern' }))
    await nutzer.click(screen.getByRole('button', { name: 'Alle auf' }))
    expect(zeile('ram:BilledQuantity')).toBeInTheDocument()
    await nutzer.click(screen.getByRole('button', { name: 'Alle zu' }))
    expect(screen.queryByRole('button', { name: /Rechnungsnummer/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'rsm:ExchangedDocument aufklappen' })).toHaveAttribute('aria-expanded', 'false')
  })
})
```

(Liefert `renderMitApp` kein `nutzer`, `userEvent.setup()` aus `@testing-library/user-event` verwenden.)

- [ ] **Step 3: Fehlschlag sehen** — Run: `npx vitest run src/features/belege/detail/erechnung/ERechnungBaum.test.tsx` — Expected: FAIL, Modul fehlt.

- [ ] **Step 4: Ansicht**

<!-- datei: frontend/src/features/belege/detail/erechnung/ERechnungBaum.tsx -->
```tsx
import { type ReactNode, useMemo, useState } from 'react'
import { useERechnungInhalt } from '@/api/belege'
import { ApiFehler } from '@/api/client'
import type { ERechnungInhalt, ERechnungKnoten, ERechnungSyntax } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LadeBereich, SkelettText } from '@/components/ui/skelett'
import { Angabe, angabenListe } from '../Angabe'
import { allePfadeMitKindern, type BaumZeile, filtern, groesse, kurz, sichtbareZeilen, startAufgeklappt } from './baum'

const syntaxNamen: Record<ERechnungSyntax, string> = {
  Cii: 'CII',
  UblRechnung: 'UBL Rechnung',
  UblGutschrift: 'UBL Gutschrift',
  Unbekannt: 'Unbekannt',
}

const hinweise = {
  PruefdienstNichtErreichbar:
    'Der Prüfdienst ist nicht erreichbar. Der Inhalt erscheint ohne Bezeichnungen und ohne Zuordnung zu den Feldern des Belegs.',
  NichtUnterstuetzt:
    'Für dieses Format liefert der Prüfdienst keine Bezeichnungen (z. B. ZUGFeRD 1). Der Inhalt erscheint ohne Bezeichnungen.',
} as const

const klappKnopf =
  'inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gedaempft-stark hover:bg-hover'
const eintragKnopf =
  'flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1 text-left text-[13px] text-text hover:bg-hover aria-pressed:bg-akzent-zart'

/** Inhalt der E-Rechnungs-XML als Baum; ohne XML (404) erscheint `ersatz`. */
export function ERechnungBaum({ belegId, ersatz }: { belegId: string; ersatz: ReactNode }) {
  const abfrage = useERechnungInhalt(belegId, true)
  if (abfrage.isPending)
    return (
      <LadeBereich label="Inhalt wird geladen" className="flex flex-col gap-2">
        <SkelettText zeilen={12} hoehe={12} />
      </LadeBereich>
    )
  if (abfrage.isError)
    return (
      <p role="alert" className="m-0 text-sm text-rot-text">
        {abfrage.error instanceof ApiFehler && abfrage.error.status === 422
          ? abfrage.error.titel
          : 'Der Inhalt der E-Rechnung konnte nicht geladen werden.'}
      </p>
    )
  if (!abfrage.data) return <>{ersatz}</>
  return <ERechnungInhaltAnsicht key={belegId} inhalt={abfrage.data} />
}

export function ERechnungInhaltAnsicht({ inhalt }: { inhalt: ERechnungInhalt }) {
  const { wurzel } = inhalt
  const [suche, setSuche] = useState('')
  const [auf, setAuf] = useState(() => startAufgeklappt(wurzel))
  const [filterAuf, setFilterAuf] = useState<Set<string>>(() => new Set())
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)
  const filter = useMemo(() => filtern(wurzel, suche), [wurzel, suche])
  const aktivAuf = filter ? filterAuf : auf
  const setzeAuf = filter ? setFilterAuf : setAuf
  const zeilen = useMemo(() => sichtbareZeilen(wurzel, aktivAuf, filter), [wurzel, aktivAuf, filter])

  function sucheAendern(wert: string) {
    setSuche(wert)
    setFilterAuf(filtern(wurzel, wert)?.aufgeklappt ?? new Set())
  }

  function umschalten(pfad: string) {
    setzeAuf((alt) => {
      const neu = new Set(alt)
      if (neu.has(pfad)) neu.delete(pfad)
      else neu.add(pfad)
      return neu
    })
  }

  return (
    <section aria-label="Inhalt der E-Rechnung" className="flex min-h-0 flex-1 flex-col gap-2">
      <Kopf inhalt={inhalt} />
      {inhalt.beschriftung !== 'Vollstaendig' && (
        <p role="status" className="m-0 rounded-md bg-orange-flaeche px-3 py-2 text-[13px] text-orange-text">
          {hinweise[inhalt.beschriftung]}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Input
          type="search"
          aria-label="Filtern"
          placeholder="Bezeichnung, BT/BG, Element oder Wert"
          value={suche}
          onChange={(e) => sucheAendern(e.target.value)}
          className="min-w-0 flex-1"
        />
        <Button size="klein" onClick={() => setzeAuf(allePfadeMitKindern(wurzel))}>
          Alle auf
        </Button>
        <Button size="klein" onClick={() => setzeAuf(new Set([wurzel.pfad]))}>
          Alle zu
        </Button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-auto">
        {filter && filter.treffer.size === 0 ? (
          <p className="gedaempft m-0 p-2 text-sm">Keine Treffer.</p>
        ) : (
          <ul aria-label="Elemente der E-Rechnung" className="m-0 list-none p-0">
            {zeilen.map((z) => (
              <Zeile
                key={z.knoten.pfad}
                zeile={z}
                auf={aktivAuf.has(z.knoten.pfad)}
                gewaehlt={gewaehlt === z.knoten.pfad}
                onUmschalten={umschalten}
                onWaehlen={(pfad) => setGewaehlt((alt) => (alt === pfad ? null : pfad))}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function Kopf({ inhalt }: { inhalt: ERechnungInhalt }) {
  const quelle = `${inhalt.rolle === 'EingebettetesXml' ? 'eingebettete XML' : 'Original'} ${inhalt.datei}`
  return (
    <dl aria-label="Angaben zur E-Rechnung" role="list" className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
      <KopfAngabe titel="Syntax">{syntaxNamen[inhalt.syntax]}</KopfAngabe>
      {inhalt.profil && (
        <KopfAngabe titel="Profil">
          <span title={inhalt.profil}>{inhalt.profil}</span>
        </KopfAngabe>
      )}
      <KopfAngabe titel="Elemente">{inhalt.elemente.toLocaleString('de-DE')}</KopfAngabe>
      <KopfAngabe titel="Quelle">{quelle}</KopfAngabe>
    </dl>
  )
}

function KopfAngabe({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <div role="listitem" className="flex min-w-0 max-w-full gap-1">
      <dt className="text-gedaempft">{titel}</dt>
      <dd className="m-0 min-w-0 truncate">{children}</dd>
    </div>
  )
}

function Zeile({
  zeile,
  auf,
  gewaehlt,
  onUmschalten,
  onWaehlen,
}: {
  zeile: BaumZeile
  auf: boolean
  gewaehlt: boolean
  onUmschalten: (pfad: string) => void
  onWaehlen: (pfad: string) => void
}) {
  const { knoten, tiefe } = zeile
  const titel = knoten.begriffe[0]?.bezeichnung || null
  return (
    <li>
      <div className="flex items-center gap-0.5" style={{ paddingLeft: tiefe * 16 }}>
        {knoten.kinder.length > 0 ? (
          <button
            type="button"
            className={klappKnopf}
            aria-expanded={auf}
            aria-label={`${knoten.name} ${auf ? 'zuklappen' : 'aufklappen'}`}
            onClick={() => onUmschalten(knoten.pfad)}
          >
            <Icon name={auf ? 'expand_more' : 'chevron_right'} className="text-[18px]" />
          </button>
        ) : (
          <span className="w-6 flex-none" />
        )}
        <button
          type="button"
          className={eintragKnopf}
          aria-pressed={gewaehlt}
          title={knoten.pfad}
          onClick={() => onWaehlen(knoten.pfad)}
        >
          {titel ? (
            <span className="flex-none">{titel}</span>
          ) : (
            <span className="flex-none font-mono text-xs">{knoten.name}</span>
          )}
          {knoten.begriffe.map((b) => (
            <span key={b.id} className="flex-none rounded bg-hover px-1 font-mono text-[11px] text-gedaempft">
              {b.id}
            </span>
          ))}
          <Kurzinhalt knoten={knoten} />
          {knoten.verwendetFuer && (
            <span className="ml-auto flex-none text-xs text-akzent-text">→ {knoten.verwendetFuer}</span>
          )}
        </button>
      </div>
      {gewaehlt && <Details knoten={knoten} tiefe={tiefe} />}
    </li>
  )
}

function Kurzinhalt({ knoten }: { knoten: ERechnungKnoten }) {
  const attribute = knoten.attribute.map((a) => `${a.name}=${a.wert}`).join(' ')
  const wert = knoten.anhang ? `Anhang · ${groesse(knoten.anhang.bytes)}` : knoten.wert ? kurz(knoten.wert, 80) : ''
  if (!wert && !attribute) return null
  return (
    <span className="min-w-0 truncate">
      {wert && <span className="text-text">{wert}</span>}
      {attribute && <span className="ml-1.5 font-mono text-[11px] text-gedaempft">{attribute}</span>}
    </span>
  )
}

function Details({ knoten, tiefe }: { knoten: ERechnungKnoten; tiefe: number }) {
  const anhang = knoten.anhang
  return (
    <div
      role="group"
      aria-label={`Details zu ${knoten.name}`}
      className="my-1 mr-1 rounded-md border border-solid border-rand p-2"
      style={{ marginLeft: tiefe * 16 + 28 }}
    >
      <dl className={angabenListe}>
        <Angabe titel="Element">{knoten.name}</Angabe>
        <Angabe titel="Pfad" kopieren={knoten.pfad}>
          <span className="font-mono text-xs">{knoten.pfad}</span>
        </Angabe>
        {knoten.begriffe.map((b) => (
          <Angabe key={b.id} titel={b.id}>
            {b.bezeichnung || '—'}
          </Angabe>
        ))}
        {knoten.verwendetFuer && <Angabe titel="Verwendet für">{knoten.verwendetFuer}</Angabe>}
        {knoten.wert !== null && (
          <Angabe titel="Wert" kopieren={knoten.wert || null}>
            {knoten.wert || '—'}
          </Angabe>
        )}
        {anhang && (
          <Angabe titel="Anhang">
            {[groesse(anhang.bytes), anhang.dateiname, anhang.mimeType].filter(Boolean).join(' · ')}
          </Angabe>
        )}
        {knoten.attribute.map((a) => (
          <Angabe key={a.name} titel={`@${a.name}`} kopieren={a.wert}>
            {a.wert}
            {a.begriffe.length > 0 && (
              <span className="ml-2 text-xs text-gedaempft">
                {a.begriffe.map((b) => `${b.id} ${b.bezeichnung}`.trim()).join(', ')}
              </span>
            )}
          </Angabe>
        ))}
      </dl>
    </div>
  )
}
```

- [ ] **Step 5: Prüfen** — Run: `npx vitest run src/features/belege/detail/erechnung src/features/belege/detail/diAnalyse && npx eslint src/features/belege/detail && npx prettier --check src/features/belege/detail` — Expected: PASS, keine Meldungen.

- [ ] **Step 6: Commit** — `teilcommit.sh "E-Rechnung-Baum: Ansicht mit Kopf, Filter und Details" frontend/src/features/belege/detail/Angabe.tsx frontend/src/features/belege/detail/diAnalyse/Details.tsx frontend/src/features/belege/detail/erechnung/ERechnungBaum.tsx frontend/src/features/belege/detail/erechnung/ERechnungBaum.test.tsx`

---

### Task 8: Einstieg im Viewer

**Files:**
- Modify: `frontend/src/features/belege/detail/Viewer.tsx`, `frontend/src/features/belege/detail/Viewer.test.tsx`

- [ ] **Step 1: Test** in `Viewer.test.tsx` nach „schaltet auf „Erkannte Felder“ …“ (b1 ist eine XRechnung mit eingebetteter XML im Mock; Name im Kopf wie bei den übrigen b1-Tests):

```tsx
  it('zeigt bei E-Rechnungen unter „Erkannte Felder“ den Inhalt der XML', async () => {
    const { nutzer } = renderBelegDetail(`/belege/${belegIds.b1}`)
    await kopfGeladen(B1_NAME)
    await nutzer.click(within(viewer()).getByRole('button', { name: 'Erkannte Felder' }))

    const baum = await within(viewer()).findByRole('region', { name: 'Inhalt der E-Rechnung' })
    expect(within(baum).getByRole('button', { name: /^Rechnungsnummer/ })).toHaveTextContent('→ Rechnungsnummer')
    expect(within(viewer()).queryByRole('table', { name: 'Erkannte Felder' })).not.toBeInTheDocument()
  })
```

(`B1_NAME` ist der Korrespondent von b1 aus `mocks/fixtures/belege.ts`; als Literal einsetzen.)

- [ ] **Step 2: Fehlschlag sehen** — Run: `npx vitest run src/features/belege/detail/Viewer.test.tsx` — Expected: FAIL, Region fehlt.

- [ ] **Step 3: Viewer** – Import `xmlDatei` aus `./gemeinsam` und `import { ERechnungBaum } from './erechnung/ERechnungBaum'`; im Felder-Zweig `<ErkannteFelder beleg={beleg} />` ersetzen durch:

```tsx
            {beleg.istERechnung && xmlDatei(beleg) ? (
              <ERechnungBaum belegId={beleg.id} ersatz={<ErkannteFelder beleg={beleg} />} />
            ) : (
              <ErkannteFelder beleg={beleg} />
            )}
```

- [ ] **Step 4: Prüfen** — Run: `npx vitest run src/features/belege/detail` — Expected: PASS (der DI-Test mit b2 sieht weiter die Tabelle).

- [ ] **Step 5: Commit** — `teilcommit.sh "E-Rechnung-Baum: im Viewer unter „Erkannte Felder“" frontend/src/features/belege/detail/Viewer.tsx frontend/src/features/belege/detail/Viewer.test.tsx`

---

### Task 9: Doku, Gesamtprüfung, Browsercheck

**Files:**
- Modify: `docs/verfahrensdokumentation/verfahrensdokumentation.md`, `docs/superpowers/specs/2026-11-30-erechnung-baum-design.md` (Status)

- [ ] **Step 1: Verfahrensdoku** – Versionsstand auf 1.2 und dort, wo die Einsicht in E-Rechnungen beschrieben ist (KoSIT-Visualisierung), einen eigenen Absatz ergänzen (nicht in Schritt 5 der Verarbeitung, den der Benutzer gerade ändert):

```markdown
Bei E-Rechnungen zeigt die Ansicht „Erkannte Felder“ den Inhalt der gespeicherten XML (eingebettete XML, sonst das XML-Original) vollständig als Baum: jedes Element und jedes Attribut mit Pfad und Wert, eingebettete Anhänge nur mit Größe und Dateiname. Wo EN 16931 einen Begriff festlegt, steht dessen Nummer und deutsche Bezeichnung aus der KoSIT-Visualisierung daneben (z. B. BT-1 Rechnungsnummer); Elemente, aus denen ein Feld des Belegs übernommen wird, sind gekennzeichnet. Die Ansicht wird bei jedem Aufruf aus der gespeicherten Datei berechnet, speichert nichts und ändert nichts am Beleg. Ist der Prüfdienst nicht erreichbar, erscheint der Inhalt ohne Bezeichnungen.
```

- [ ] **Step 2: Gesamtprüfung**

Run (parallel, im Hintergrund): Unit-Tests `dotnet test backend/tests/Biber.Invoice.UnitTests`; Integrationstests `dotnet test backend/tests/Biber.Invoice.IntegrationTests --artifacts-path backend/tests/bin/claude-artefakte`; Frontend `npm run typecheck`, `npm run lint`, `npm test -- --run`. Expected: alles grün außer der bekannten Prettier-Warnung in `BiberAnimation.tsx` (main). `bash docker/kosit/test.sh`: 0 Fehler.

- [ ] **Step 3: Sidecar im Dev-Stack neu bauen** – `docker compose … up -d --build kosit` (Compose-Datei und Projektname wie beim Container `biber-rechnungen-dev-kosit-1`).

- [ ] **Step 4: Browsercheck** – Mock-Server (Port 5174): b1 öffnen, „Erkannte Felder“, Baum mit Kopf, Filter „BT-1“, „Alle auf“, Details mit Kopieren, Anhang. Mit echtem Backend: XML-Beispiele aus `Beispiel-Rechnungen/` (keine DI-Kosten), sofern hochgeladen.

- [ ] **Step 5: Commit** — Spec-Status „umgesetzt“; `teilcommit.sh "E-Rechnung-Baum: Verfahrensdokumentation" docs/verfahrensdokumentation/verfahrensdokumentation.md docs/superpowers/specs/2026-11-30-erechnung-baum-design.md`

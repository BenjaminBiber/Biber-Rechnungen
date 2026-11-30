# Erkannte Felder auf dem Beleg (DI-Kacheln) – Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bei Belegen, die Document Intelligence (DI) ausgelesen hat, zeigt eine Großansicht das Blatt mit farbigen
Kacheln für erkannte Felder, Tabellen und Textzeilen. Ein Klick auf Kachel oder Listeneintrag zeigt alle Werte.

**Architecture:** Der DI-Schritt legt die Rohantwort (`AnalyzeResult` als JSON) gzip-komprimiert als abgeleitete
Datei (`DateiRolle.DiAnalyse`) unter `Pfade:Daten/di-analyse/` ab. `GET /api/belege/{id}/di-analyse` liest sie und
projiziert sie mit der reinen Funktion `DiAnalyseProjektion.Projizieren` auf `DiAnalyseDto` (Koordinaten auf 0..1
normiert, Werte lesbar, Zuordnung „verwendet für“). Im Frontend öffnet der Viewer einen Vollbild-Dialog: links das
Blatt (PDF/Bild) mit einer SVG-Kachelebene im selben, per CSS gedrehten Container, rechts Filter, Reiter, Liste und
Details. Alte DI-Belege ohne Analyse bekommen einen Hinweis mit „Erneut auslesen“.

**Tech Stack:** .NET 10 Minimal APIs, EF Core + Npgsql, Azure.AI.DocumentIntelligence 1.0.0 (`ModelReaderWriter`),
xUnit + Shouldly, Testcontainers, WireMock; React 19/TS mit Vite, TanStack Query/Router, Radix Dialog, react-pdf,
Tailwind v4, Vitest + Testing Library + MSW, openapi-typescript.

Spec: `docs/superpowers/specs/2026-11-30-di-kacheln-design.md`

## Global Constraints

- Rohdatei: `Pfade:Daten/di-analyse/{belegId}.json.gz`, gzip, `MimeType` `application/gzip`, Rolle
  `DateiRolle.DiAnalyse`. Der Enum-Wert wird angehängt, nie eingefügt:
  `DateiRolle { Original, EingebettetesXml, Visualisierung, Vorschau, DiAnalyse }`. Keine Migration (Spalte ist ein
  String mit höchstens 20 Zeichen).
- Die Datei ist abgeleitet: nicht steuerlich maßgeblich, nicht in der Integritätsprüfung, mit dem Beleg gelöscht.
- Jeder DI-Lauf überschreibt Datei und den einen `BelegDatei`-Eintrag. Eine leere Rohantwort legt nichts ab.
- Ablagefehler (`IOException`, `UnauthorizedAccessException`) werden als Warnung geloggt und brechen die Extraktion
  nie ab.
- Koordinaten im DTO: Punkte auf 0..1 begrenzt und auf 5 Stellen gerundet, Konfidenz auf 3 Stellen, Seitenmaße auf
  4 Stellen.
- Endpunkt `GET /api/belege/{id}/di-analyse`, Richtlinie `Lesen`. 404 ohne Beleg, ohne `BelegDatei` mit Rolle
  `DiAnalyse` oder ohne Datei auf der Platte. 500 (ProblemDetails, Titel „Die Analyse konnte nicht gelesen werden.“)
  bei defekter Datei, mit Log-Eintrag.
- Die Großansicht ändert nichts am Beleg.
- Kachelfarben: sechs Töne `blau, petrol, gruen, lila, rot, orange` als `var(--color-<ton>-text)`, stabil über den
  DI-Namen; die Text-Ebene ist `grau`.
- Texte in der Oberfläche (wörtlich): „Erkannte Felder auf dem Beleg“, „Auf dem Beleg anzeigen“, „Erneut auslesen“,
  „Analyse wird geladen“, „Die Analyse konnte nicht geladen werden.“, „Ein Element auf dem Blatt oder in der Liste
  wählen.“, „Felder“, „Tabellen“, „Text“, „Filtern“, „ohne Position“, „DI-Analyse“, Hinweis:
  „Die Antwort von Document Intelligence wurde für diesen Beleg noch nicht gespeichert. Erneut auslesen verbraucht
  DI-Seiten und ersetzt Kopfdaten und Positionen durch das neue Ergebnis.“
- Wer DTOs oder Routen ändert, erzeugt den OpenAPI-Vertrag neu (aus dem Repo-Wurzelordner):
  `BIBER_OPENAPI_SCHREIBEN=1 dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests`
  (PowerShell: `$env:BIBER_OPENAPI_SCHREIBEN=1; dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests; Remove-Item Env:BIBER_OPENAPI_SCHREIBEN`)
- Drei Frontend-Tests lesen `docs/api/openapi.json`. Nach Task 4 sind sie rot, bis Task 5 sie nachzieht:
  `src/api/schema.test.ts` (Schema veraltet, `npm run gen:api`), `src/api/abdeckung.test.ts` (Hook fehlt) und
  `src/mocks/abdeckung.test.ts` (MSW-Handler fehlt). Backend-Tasks führen keine Frontend-Tests aus.
- Integrationstests brauchen Docker (Testcontainers).
- Nicht stagen (Arbeitsstand des Nutzers): `backend/src/Biber.Invoice.Api/appsettings.json`,
  `backend/src/Biber.Invoice.Api/appsettings.Development.json`, `docs/design/Upload.dc.html`,
  `e2e-system/tests/02-upload-scan.spec.ts`, `frontend/e2e/hochladen.spec.ts`, alles unter
  `frontend/src/features/hochladen/`, `frontend/src/features/mobil/MobilHochladen.tsx`,
  `frontend/src/mocks/fixtures/import.ts`, `frontend/src/mocks/handlers/import.ts`, `Beispiel-Rechnungen/`.
  Immer mit expliziten Pfaden stagen, nie `git add -A` oder `git add .`.
- Im Index kann schon etwas des Nutzers gestagt sein (z. B. die Löschung von
  `frontend/src/features/hochladen/UploadListe.tsx`); ein schlichtes `git commit` nähme es mit. Deshalb jeden
  Commit mit Pfadangabe abschließen – dieselben Pfade wie im `git add` davor:
  `git commit -m "…" -- <Pfade>`. Danach mit `git show --stat HEAD` prüfen, dass nur die Dateien des Tasks drin sind.
- Jeder Commit endet mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Alle Befehle laufen aus dem Repo-Wurzelordner, sofern nicht anders angegeben. Frontend-Befehle laufen in
  `frontend/`.
- Echte DI-Aufrufe kosten Seiten des Monatslimits: nur nach Rückfrage beim Nutzer.

## Dateiübersicht

| Datei | Task | Aufgabe |
|---|---|---|
| `backend/src/Biber.Invoice.Domain/Pipeline/IDocumentIntelligenceClient.cs` | 1 | `DiAuslesung` als Rückgabe |
| `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceClient.cs` | 1 | Rohantwort serialisieren |
| `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceSchritt.cs` | 1, 2 | `DiAuslesung` nutzen, Analyse ablegen |
| `backend/src/Biber.Invoice.Domain/Enums/DateiRolle.cs` | 2 | Rolle `DiAnalyse` |
| `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseAblage.cs` (neu) | 2 | gzip-Ablage mit Upsert |
| `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceModul.cs` | 2, 4 | Registrierung |
| `backend/src/Biber.Invoice.Infrastructure/Module/Aufbewahrung/AufbewahrungsDienst.cs` | 2 | mit dem Beleg löschen |
| `backend/src/Biber.Invoice.Contracts/Dto/Belege/DiAnalyseDtos.cs` (neu) | 3 | DTOs |
| `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseProjektion.cs` (neu) | 3 | Projektion |
| `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseLeser.cs` (neu) | 4 | Datei lesen, entpacken, projizieren |
| `backend/src/Biber.Invoice.Contracts/ApiRouten.cs`, `backend/src/Biber.Invoice.Api/Module/Belege/BelegLeseEndpunkte.cs` | 4 | Endpunkt |
| `docs/api/openapi.json` | 4 | Vertrag |
| `frontend/src/api/*`, `frontend/src/mocks/*` | 5 | Schema, Typen, Hook, Mock-Analyse |
| `frontend/src/features/belege/detail/tabs/DateienTab.tsx`, `gemeinsam.ts` | 5 | Rolle anzeigen, Datei finden |
| `frontend/src/features/belege/detail/anzeigebereich.ts`, `BlattSteuerung.tsx` (neu) | 6 | Zoom und Seitenwahl teilen |
| `frontend/src/features/belege/detail/useAuslesen.ts` (neu), `MehrMenue.tsx` | 6 | „Erneut auslesen“ teilen |
| `frontend/src/features/belege/detail/diAnalyse/AnalyseFehlt.tsx` (neu), `Viewer.tsx`, `PdfSeite.tsx` | 6 | Hinweis, Umbau |
| `frontend/src/features/belege/detail/diAnalyse/kacheln.ts` (neu) | 7 | Kacheln, Farben, Filter |
| `frontend/src/features/belege/detail/diAnalyse/DiBlatt.tsx`, `KachelEbene.tsx` (neu) | 8 | Blatt mit SVG-Ebene |
| `frontend/src/features/belege/detail/diAnalyse/Elementliste.tsx`, `Details.tsx`, `DiAnalyseDialog.tsx` (neu), `Viewer.tsx` | 9 | Großansicht, Einstiege im Viewer |
| `docs/verfahrensdokumentation/verfahrensdokumentation.md`, Spec | 10 | Doku, Abschluss |

---

### Task 1: Rohantwort aus dem Client

**Files:**
- Modify: `backend/src/Biber.Invoice.Domain/Pipeline/IDocumentIntelligenceClient.cs:10`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceClient.cs:1-10,52-70`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceSchritt.cs:71-83`
- Modify: `backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DiTestHilfen.cs:17-50`
- Test: `backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DocumentIntelligenceClientTests.cs`

**Interfaces:**
- Produces: `public sealed record DiAuslesung(ExtraktionsErgebnis Extraktion, byte[] Rohantwort)` (Namespace
  `Biber.Invoice.Domain.Pipeline`); `IDocumentIntelligenceClient.AnalysierenAsync(Stream, CancellationToken)` liefert
  `Task<DiAuslesung>`. `FakeDiClient.Rohantwort` (`byte[]`, Vorgabe leer).

- [ ] **Step 1: Failing Test schreiben**

In `DocumentIntelligenceClientTests.cs` (die Usings `System.ClientModel.Primitives` und
`Azure.AI.DocumentIntelligence` sind schon da) Zeile 36 ändern zu:

```csharp
        var e = (await Client().AnalysierenAsync(new MemoryStream("%PDF-1.7"u8.ToArray()), CancellationToken.None)).Extraktion;
```

und nach `Bildet_alle_Felder_der_Rechnung_ab` diesen Test einfügen:

```csharp
    [Fact]
    public async Task Liefert_die_Rohantwort_als_lesbares_JSON()
    {
        AnalyseNachbilden(_azure, Antwort);

        var auslesung = await Client().AnalysierenAsync(new MemoryStream("%PDF-1.7"u8.ToArray()), CancellationToken.None);

        var ergebnis = ModelReaderWriter.Read<AnalyzeResult>(BinaryData.FromBytes(auslesung.Rohantwort))!;
        ergebnis.ModelId.ShouldBe("prebuilt-invoice");
        ergebnis.Pages.Count.ShouldBe(2);
        ergebnis.Documents[0].Fields.ShouldContainKey("InvoiceId");
    }
```

- [ ] **Step 2: Test laufen lassen, er scheitert**

Run: `dotnet build backend/tests/Biber.Invoice.IntegrationTests`
Expected: FAIL mit `CS1061` („'ExtraktionsErgebnis' enthält keine Definition für 'Extraktion'“ bzw. „'Rohantwort'“).

- [ ] **Step 3: Interface und Client umstellen**

`IDocumentIntelligenceClient.cs`, Zeile 10:

```csharp
    Task<DiAuslesung> AnalysierenAsync(Stream datei, CancellationToken ct);
```

Am Dateiende anfügen:

```csharp

/// <summary>Ergebnis einer Analyse: die abgebildete Extraktion und die Rohantwort (<c>AnalyzeResult</c> als UTF-8-JSON).</summary>
public sealed record DiAuslesung(ExtraktionsErgebnis Extraktion, byte[] Rohantwort);
```

`DocumentIntelligenceClient.cs`: oben `using System.ClientModel.Primitives;` ergänzen (alphabetisch nach
`System.Globalization`), Signatur in Zeile 52 und das `return` in Zeile 70 ändern:

```csharp
    public async Task<DiAuslesung> AnalysierenAsync(Stream datei, CancellationToken ct)
```

```csharp
        return new DiAuslesung(Abbilden(ergebnis), ModelReaderWriter.Write(ergebnis).ToArray());
```

`DocumentIntelligenceSchritt.cs`, Zeilen 71–83 ersetzen durch:

```csharp
        DiAuslesung auslesung;
        try
        {
            await using var datei = File.OpenRead(kontext.DateiPfad);
            auslesung = await client.AnalysierenAsync(datei, ct);
        }
        catch (DiVoruebergehendNichtVerfuegbarException ex)
        {
            log.LogWarning("Document Intelligence für Beleg {Beleg} nicht erreichbar: {Fehler}", kontext.Beleg.Id, ex.Message);
            return SchrittErgebnis.SpaeterErneut(GrundNichtErreichbar);
        }

        var extraktion = auslesung.Extraktion;
        kontext.Extraktion = extraktion;
```

Der Rest des Schritts (Zählen über `extraktion.Seiten`) bleibt unverändert.

`DiTestHilfen.cs`, `FakeDiClient`: nach der Eigenschaft `Ergebnis` einfügen

```csharp
    /// <summary>Rohantwort der Analyse; leer legt der Schritt keine DI-Analyse ab.</summary>
    public byte[] Rohantwort { get; set; } = [];
```

und die Methode ersetzen durch:

```csharp
    public Task<DiAuslesung> AnalysierenAsync(Stream datei, CancellationToken ct)
    {
        Interlocked.Increment(ref _aufrufe);
        if (Fehler is not null)
        {
            throw Fehler;
        }

        var extraktion = Ergebnis ?? new ExtraktionsErgebnis
        {
            Quelle = ExtraktionsQuelle.DocumentIntelligence,
            Belegart = Belegart.Rechnung,
            Rechnungsnummer = "RE-2026-0815",
            Brutto = 119m,
            Konfidenz = 0.9m,
            Seiten = Seiten,
        };
        return Task.FromResult(new DiAuslesung(extraktion, Rohantwort));
    }
```

- [ ] **Step 4: Tests laufen lassen, sie bestehen**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~DocumentIntelligence"`
Expected: PASS (alle Tests unter `DocumentIntelligence`, darunter `Liefert_die_Rohantwort_als_lesbares_JSON`).

- [ ] **Step 5: Commit**

```bash
git add backend/src/Biber.Invoice.Domain/Pipeline/IDocumentIntelligenceClient.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceClient.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceSchritt.cs \
  backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DiTestHilfen.cs \
  backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DocumentIntelligenceClientTests.cs
git commit -m "DI-Kacheln: Client liefert die Rohantwort mit

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Rohantwort als abgeleitete Datei ablegen

**Files:**
- Modify: `backend/src/Biber.Invoice.Domain/Enums/DateiRolle.cs`
- Modify: `backend/tests/Biber.Invoice.UnitTests/EnumTests.cs:20`
- Create: `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseAblage.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceModul.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceSchritt.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Aufbewahrung/AufbewahrungsDienst.cs:80,121`
- Modify: `backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DiTestHilfen.cs`
- Test: `backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DiAnalyseAblageTests.cs` (neu)
- Test: `backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DocumentIntelligenceSchrittTests.cs`
- Test: `backend/tests/Biber.Invoice.IntegrationTests/Aufbewahrung/AufbewahrungTests.cs`

**Interfaces:**
- Consumes: `DiAuslesung.Rohantwort` (Task 1).
- Produces: `DateiRolle.DiAnalyse`; `DiAnalyseAblage` (scoped) mit `const string Ordner = "di-analyse"`,
  `const string MimeType = "application/gzip"`, `static string RelativerPfad(Guid belegId)`,
  `Task AblegenAsync(Guid belegId, byte[] rohantwort, CancellationToken ct)` (speichert nicht, das macht der
  Aufrufer), `static byte[] Entpacken(byte[] gzip)`. Test-Hilfen `DateienAsync`, `DiAnalyseAblegenAsync`,
  `BlockierterDatenOrdner`.

- [ ] **Step 1: Enum-Test erweitern (failing)**

`EnumTests.cs`, Zeile 20:

```csharp
        { "DateiRolle", ["Original", "EingebettetesXml", "Visualisierung", "Vorschau", "DiAnalyse"] },
```

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~EnumTests"`
Expected: FAIL für `DateiRolle` (vier statt fünf Namen).

- [ ] **Step 2: Rolle anhängen**

In `DateiRolle.cs` nach `Vorschau` als letzten Wert anfügen (mit dem Kommentarstil der Datei):

```csharp
    /// <summary>Rohantwort von Document Intelligence (gzip, abgeleitet; Einsicht in die Erkennung).</summary>
    DiAnalyse,
```

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~EnumTests"`
Expected: PASS.

- [ ] **Step 3: Test-Hilfen und Ablage-Tests schreiben (failing)**

In `DiTestHilfen.cs` der Klasse `DiTestHilfen` anfügen:

```csharp
    public static async Task<List<BelegDatei>> DateienAsync(this ApiFabrik f, Guid belegId, DateiRolle rolle)
    {
        using var scope = f.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        return await db.BelegDateien.AsNoTracking().Where(d => d.BelegId == belegId && d.Rolle == rolle).ToListAsync();
    }

    /// <summary>Legt <paramref name="rohantwort"/> wie der DI-Schritt ab und speichert.</summary>
    public static async Task DiAnalyseAblegenAsync(this ApiFabrik f, Guid belegId, byte[] rohantwort)
    {
        using var scope = f.ErzeugeScope();
        await scope.ServiceProvider.GetRequiredService<DiAnalyseAblage>().AblegenAsync(belegId, rohantwort, CancellationToken.None);
        await scope.ServiceProvider.GetRequiredService<BiberDbContext>().SaveChangesAsync();
    }

    /// <summary>Datenordner, in dem <c>di-analyse</c> eine Datei ist: Das Anlegen des Ordners scheitert mit einer IOException.</summary>
    public static string BlockierterDatenOrdner(this ApiFabrik f)
    {
        var ordner = Path.Combine(f.TempOrdner, $"daten-{Guid.NewGuid():N}");
        Directory.CreateDirectory(ordner);
        File.WriteAllText(Path.Combine(ordner, DiAnalyseAblage.Ordner), "blockiert");
        return ordner;
    }
```

Neue Datei `backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DiAnalyseAblageTests.cs`:

```csharp
using System.Security.Cryptography;
using System.Text;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.DocumentIntelligence;
using Biber.Invoice.IntegrationTests.Infrastruktur;

namespace Biber.Invoice.IntegrationTests.DocumentIntelligence;

/// <summary>Ablage der DI-Rohantwort als abgeleitete Datei unter <c>Pfade:Daten/di-analyse</c>.</summary>
[Collection("Api")]
public sealed class DiAnalyseAblageTests(ApiFabrik fabrik) : IAsyncLifetime
{
    public Task InitializeAsync() => fabrik.ZuruecksetzenAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Zweiter_Lauf_ueberschreibt_die_Datei()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());

        await fabrik.DiAnalyseAblegenAsync(beleg.Id, Encoding.UTF8.GetBytes("""{"lauf":1}"""));
        await fabrik.DiAnalyseAblegenAsync(beleg.Id, Encoding.UTF8.GetBytes("""{"lauf":2}"""));

        var datei = (await fabrik.DateienAsync(beleg.Id, DateiRolle.DiAnalyse)).ShouldHaveSingleItem();
        datei.Pfad.ShouldBe(DiAnalyseAblage.RelativerPfad(beleg.Id));
        datei.MimeType.ShouldBe("application/gzip");
        var gepackt = File.ReadAllBytes(Path.Combine(fabrik.DatenOrdner, datei.Pfad));
        datei.Groesse.ShouldBe(gepackt.Length);
        datei.Sha256.ShouldBe(Convert.ToHexStringLower(SHA256.HashData(gepackt)));
        Encoding.UTF8.GetString(DiAnalyseAblage.Entpacken(gepackt)).ShouldBe("""{"lauf":2}""");
    }

    [Fact]
    public async Task Ablagefehler_wirft_nicht_und_legt_keine_Datei_an()
    {
        var f = fabrik.MitDatenOrdner(fabrik.BlockierterDatenOrdner());
        var beleg = await f.SpeichernAsync(Testdaten.Beleg());

        await f.DiAnalyseAblegenAsync(beleg.Id, "{}"u8.ToArray());

        (await f.DateienAsync(beleg.Id, DateiRolle.DiAnalyse)).ShouldBeEmpty();
    }
}
```

In `DocumentIntelligenceSchrittTests.cs` (Usings `Domain.Enums`, `Module.DocumentIntelligence` und
`IntegrationTests.Infrastruktur` sind da) zwei Tests anfügen:

```csharp
    [Fact]
    public async Task Rohantwort_wird_als_DI_Analyse_abgelegt()
    {
        var di = new FakeDiClient { Rohantwort = """{"modelId":"prebuilt-invoice"}"""u8.ToArray() };
        var f = fabrik.MitDi(di);

        var vorgang = await f.ImportiereAsync("rechnung.pdf", DiTestHilfen.Pdf);

        vorgang.Status.ShouldBe(ImportStatus.Fertig);
        var id = vorgang.BelegId!.Value;
        var datei = (await f.DateienAsync(id, DateiRolle.DiAnalyse)).ShouldHaveSingleItem();
        datei.Pfad.ShouldBe(DiAnalyseAblage.RelativerPfad(id));
        DiAnalyseAblage.Entpacken(File.ReadAllBytes(Path.Combine(f.DatenOrdner, datei.Pfad))).ShouldBe(di.Rohantwort);
    }

    [Fact]
    public async Task Ablagefehler_laesst_die_Extraktion_durchlaufen()
    {
        var di = new FakeDiClient { Rohantwort = "{}"u8.ToArray() };
        var f = fabrik.MitDi(di).MitDatenOrdner(fabrik.BlockierterDatenOrdner());

        var vorgang = await f.ImportiereAsync("rechnung.pdf", DiTestHilfen.Pdf);

        vorgang.Status.ShouldBe(ImportStatus.Fertig);
        var id = vorgang.BelegId!.Value;
        (await f.BelegAsync(id)).Rechnungsnummer.ShouldBe("RE-2026-0815");
        (await f.DateienAsync(id, DateiRolle.DiAnalyse)).ShouldBeEmpty();
    }
```

Run: `dotnet build backend/tests/Biber.Invoice.IntegrationTests`
Expected: FAIL mit `CS0246` („Der Typ- oder Namespacename 'DiAnalyseAblage' wurde nicht gefunden“).

- [ ] **Step 4: `DiAnalyseAblage` schreiben**

Neue Datei `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseAblage.cs`:

```csharp
using System.IO.Compression;
using System.Security.Cryptography;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Biber.Invoice.Infrastructure.Module.DocumentIntelligence;

/// <summary>
/// Legt die Rohantwort von Document Intelligence gzip-komprimiert als abgeleitete Datei ab
/// (<c>Pfade:Daten/di-analyse/{belegId}.json.gz</c>, Rolle <see cref="DateiRolle.DiAnalyse"/>), wie
/// <c>KositSchritt</c> die Visualisierung: Jeder Lauf überschreibt Datei und Eintrag. Gespeichert wird mit dem
/// Kontext des Aufrufers.
/// </summary>
public sealed class DiAnalyseAblage(BiberDbContext db, IConfiguration konfiguration, TimeProvider zeit, ILogger<DiAnalyseAblage> log)
{
    public const string Ordner = "di-analyse";

    public const string MimeType = "application/gzip";

    public static string RelativerPfad(Guid belegId) => Path.Combine(Ordner, $"{belegId}.json.gz");

    /// <summary>Ein Ablagefehler (E/A, Rechte) wird geloggt und nicht geworfen: Die Extraktion hängt nicht an der Analyse.</summary>
    public async Task AblegenAsync(Guid belegId, byte[] rohantwort, CancellationToken ct)
    {
        if (rohantwort.Length == 0)
        {
            return;
        }

        var daten = konfiguration["Pfade:Daten"]
            ?? throw new InvalidOperationException("Pfade:Daten ist nicht konfiguriert.");
        var relativ = RelativerPfad(belegId);
        var bytes = Packen(rohantwort);
        try
        {
            var absolut = Path.Combine(daten, relativ);
            Directory.CreateDirectory(Path.GetDirectoryName(absolut)!);
            await File.WriteAllBytesAsync(absolut, bytes, ct);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            log.LogWarning(ex, "DI-Analyse für Beleg {Beleg} nicht abgelegt", belegId);
            return;
        }

        var datei = db.BelegDateien.Local.FirstOrDefault(d => d.BelegId == belegId && d.Rolle == DateiRolle.DiAnalyse)
            ?? await db.BelegDateien.FirstOrDefaultAsync(d => d.BelegId == belegId && d.Rolle == DateiRolle.DiAnalyse, ct);
        if (datei is null)
        {
            datei = new BelegDatei { Id = Guid.NewGuid(), BelegId = belegId, Rolle = DateiRolle.DiAnalyse };
            db.BelegDateien.Add(datei);
        }

        datei.Pfad = relativ;
        datei.MimeType = MimeType;
        datei.Sha256 = Convert.ToHexStringLower(SHA256.HashData(bytes));
        datei.Groesse = bytes.Length;
        datei.AbgelegtAm = zeit.GetUtcNow();
    }

    public static byte[] Entpacken(byte[] gzip)
    {
        using var eingabe = new GZipStream(new MemoryStream(gzip), CompressionMode.Decompress);
        using var ausgabe = new MemoryStream();
        eingabe.CopyTo(ausgabe);
        return ausgabe.ToArray();
    }

    private static byte[] Packen(byte[] daten)
    {
        using var ausgabe = new MemoryStream();
        using (var gzip = new GZipStream(ausgabe, CompressionLevel.Optimal))
        {
            gzip.Write(daten);
        }

        return ausgabe.ToArray();
    }
}
```

`DocumentIntelligenceModul.cs`, nach `dienste.AddScoped<DiVerbrauchsZaehler>();`:

```csharp
        dienste.AddScoped<DiAnalyseAblage>();
```

`DocumentIntelligenceSchritt.cs`: Konstruktor um `DiAnalyseAblage ablage` erweitern (als zweiten Parameter nach
`IDocumentIntelligenceClient client`) und direkt nach `kontext.Extraktion = extraktion;` einfügen:

```csharp
        // Rohantwort für die Ansicht „Erkannte Felder auf dem Beleg“; scheitert die Ablage, läuft der Schritt weiter.
        await ablage.AblegenAsync(kontext.Beleg.Id, auslesung.Rohantwort, ct);
```

Die Klassen-Doku (`<summary>`) um einen Satz ergänzen: „Legt die Rohantwort als DI-Analyse ab
(<see cref="DiAnalyseAblage"/>).“

- [ ] **Step 5: Tests laufen lassen, sie bestehen**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~DocumentIntelligence"`
Expected: PASS, darunter `Zweiter_Lauf_ueberschreibt_die_Datei`, `Ablagefehler_wirft_nicht_und_legt_keine_Datei_an`,
`Rohantwort_wird_als_DI_Analyse_abgelegt`, `Ablagefehler_laesst_die_Extraktion_durchlaufen`.

- [ ] **Step 6: Aufbewahrung – failing Test**

In `AufbewahrungTests.cs`, Test `Loeschen_entfernt_App_Daten_und_laesst_die_Ablage_unberuehrt`: direkt nach dem
`beleg.Dateien.Add(...)` für die Visualisierung einfügen

```csharp
        var analysePfad = Path.Combine("di-analyse", $"{beleg.Id}.json.gz");
        var analyse = DateiAnlegen(Path.Combine(fabrik.TempOrdner, "daten"), analysePfad);
        beleg.Dateien.Add(Datei(beleg.Id, DateiRolle.DiAnalyse, analysePfad));
```

und nach `File.Exists(visualisierung).ShouldBeFalse();`

```csharp
        File.Exists(analyse).ShouldBeFalse();
```

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~AufbewahrungTests"`
Expected: FAIL (`File.Exists(analyse)` ist `True`).

- [ ] **Step 7: Aufbewahrung löscht die Analyse mit**

`AufbewahrungsDienst.cs`, Zeile 80:

```csharp
            d.Rolle is DateiRolle.Vorschau or DateiRolle.Visualisierung or DateiRolle.DiAnalyse
```

Doku in Zeile 121:

```csharp
    /// <summary>Löscht Vorschau, Visualisierung und DI-Analyse unter <c>Pfade:Daten</c>; nie etwas außerhalb davon.</summary>
```

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~AufbewahrungTests"`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add backend/src/Biber.Invoice.Domain/Enums/DateiRolle.cs \
  backend/tests/Biber.Invoice.UnitTests/EnumTests.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseAblage.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceModul.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceSchritt.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Aufbewahrung/AufbewahrungsDienst.cs \
  backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DiTestHilfen.cs \
  backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DiAnalyseAblageTests.cs \
  backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DocumentIntelligenceSchrittTests.cs \
  backend/tests/Biber.Invoice.IntegrationTests/Aufbewahrung/AufbewahrungTests.cs
git commit -m "DI-Kacheln: Rohantwort als abgeleitete Datei ablegen

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Projektion der Rohantwort

**Files:**
- Create: `backend/src/Biber.Invoice.Contracts/Dto/Belege/DiAnalyseDtos.cs`
- Create: `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseProjektion.cs`
- Create: `backend/tests/Biber.Invoice.UnitTests/Testdateien/di/analyse-pdf.json`
- Create: `backend/tests/Biber.Invoice.UnitTests/Testdateien/di/analyse-bild.json`
- Test: `backend/tests/Biber.Invoice.UnitTests/DocumentIntelligence/DiAnalyseProjektionTests.cs` (neu)

**Interfaces:**
- Produces: die DTOs unten (Namespace `Biber.Invoice.Contracts.Dto.Belege`) und
  `public static DiAnalyseDto DiAnalyseProjektion.Projizieren(AzureDi.AnalyzeResult ergebnis, DateTimeOffset analysiertAm, decimal konfidenzSchwelle)`.
- Feldtypen im DTO (`DiFeldDto.Typ`): `list`, `dictionary`, sonst der Wire-Name des DI-Typs klein geschrieben
  (`string`, `date`, `time`, `number`, `integer`, `boolean`, `currency`, `address`, `phonenumber`, `countryregion`,
  `selectionmark`, `signature`, `selectiongroup`). Zellart (`DiZelleDto.Art`): `content`, `columnHeader`,
  `rowHeader`, `stubHead`, `description`.
- Pfade (`DiFeldDto.Pfad`): `InvoiceId`, `Items[0]`, `Items[0].Amount`. Einträge einer Liste heißen `[0]`, `[1]`, …

Die Unit-Tests lesen handgemachte, kleine Antworten (`Testdateien/di/analyse-*.json` im UnitTests-Projekt; die
csproj kopiert `Testdateien\**` bereits). `Testdateien/di/rechnung.json` im IntegrationTests-Projekt ist die
nachgebildete Azure-Antwort für Client- und Endpunkt-Tests und bleibt unverändert.

- [ ] **Step 1: DTOs anlegen**

`backend/src/Biber.Invoice.Contracts/Dto/Belege/DiAnalyseDtos.cs`:

```csharp
namespace Biber.Invoice.Contracts.Dto.Belege;

/// <summary>
/// Was Document Intelligence auf dem Beleg erkannt hat, projiziert aus der gespeicherten Rohantwort.
/// Koordinaten sind auf 0..1 der Seite normiert (x nach rechts, y nach unten, ungedrehte Seite).
/// </summary>
public sealed record DiAnalyseDto(
    DateTimeOffset AnalysiertAm,
    string Modell,
    string? ApiVersion,
    decimal KonfidenzSchwelle,
    IReadOnlyList<DiSeiteDto> Seiten,
    IReadOnlyList<DiFeldDto> Felder,
    IReadOnlyList<DiTabelleDto> Tabellen,
    IReadOnlyList<DiZeileDto> Zeilen);

/// <summary>Seite in der Einheit der Analyse (<c>inch</c> bei PDF, <c>pixel</c> bei Bildern); Winkel in Grad.</summary>
public sealed record DiSeiteDto(int Nummer, double Breite, double Hoehe, string Einheit, double Winkel);

public sealed record DiPunktDto(double X, double Y);

public sealed record DiBereichDto(int Seite, IReadOnlyList<DiPunktDto> Polygon);

/// <summary>Bestandteil eines zusammengesetzten Werts (Betrag, Anschrift), Schlüssel wie bei DI.</summary>
public sealed record DiWertDetailDto(string Schluessel, string Wert);

/// <summary>
/// Ein erkanntes Feld. <see cref="Text"/> ist der Text auf dem Beleg, <see cref="Wert"/> der gelesene Wert,
/// <see cref="VerwendetFuer"/> das Feld der App, in das der Wert übernommen wird (<c>null</c>: nicht übernommen).
/// </summary>
public sealed record DiFeldDto(
    string Name,
    string Pfad,
    string Typ,
    string? Text,
    string? Wert,
    IReadOnlyList<DiWertDetailDto> WertDetails,
    double? Konfidenz,
    IReadOnlyList<DiBereichDto> Bereiche,
    string? VerwendetFuer,
    IReadOnlyList<DiFeldDto> Kinder);

public sealed record DiTabelleDto(int Zeilen, int Spalten, IReadOnlyList<DiBereichDto> Bereiche, IReadOnlyList<DiZelleDto> Zellen);

public sealed record DiZelleDto(int Zeile, int Spalte, int ZeilenSpan, int SpaltenSpan, string Art, string Text, IReadOnlyList<DiBereichDto> Bereiche);

public sealed record DiZeileDto(string Text, int Seite, IReadOnlyList<DiPunktDto> Polygon);
```

- [ ] **Step 2: Testdateien anlegen**

`backend/tests/Biber.Invoice.UnitTests/Testdateien/di/analyse-pdf.json` (zwei Seiten 8,5 × 11 inch, eine Tabelle,
Felder in absichtlich ungeordneter Reihenfolge):

```json
{
  "apiVersion": "2024-11-30",
  "modelId": "prebuilt-invoice",
  "stringIndexType": "textElements",
  "content": "Rechnung RE-2026-0815\nGesamt 166,60 €",
  "pages": [
    {
      "pageNumber": 1, "angle": 0, "width": 8.5, "height": 11, "unit": "inch", "spans": [],
      "lines": [
        { "content": "Rechnung RE-2026-0815", "polygon": [0.85, 1.1, 3.4, 1.1, 3.4, 1.32, 0.85, 1.32], "spans": [] }
      ]
    },
    {
      "pageNumber": 2, "angle": 0, "width": 8.5, "height": 11, "unit": "inch", "spans": [],
      "lines": [
        { "content": "Gesamt 166,60 €", "polygon": [5.95, 8.8, 7.65, 8.8, 7.65, 9.02, 5.95, 9.02], "spans": [] }
      ]
    }
  ],
  "tables": [
    {
      "rowCount": 2, "columnCount": 3, "spans": [],
      "boundingRegions": [ { "pageNumber": 1, "polygon": [0.85, 4.4, 7.65, 4.4, 7.65, 5.5, 0.85, 5.5] } ],
      "cells": [
        { "kind": "columnHeader", "rowIndex": 0, "columnIndex": 0, "content": "Bezeichnung", "spans": [],
          "boundingRegions": [ { "pageNumber": 1, "polygon": [0.85, 4.4, 4.4, 4.4, 4.4, 4.95, 0.85, 4.95] } ] },
        { "kind": "columnHeader", "rowIndex": 0, "columnIndex": 1, "columnSpan": 2, "content": "Betrag", "spans": [],
          "boundingRegions": [ { "pageNumber": 1, "polygon": [4.4, 4.4, 7.65, 4.4, 7.65, 4.95, 4.4, 4.95] } ] },
        { "rowIndex": 1, "columnIndex": 0, "content": "Toner", "spans": [] },
        { "rowIndex": 1, "columnIndex": 1, "content": "45,00", "spans": [] },
        { "rowIndex": 1, "columnIndex": 2, "content": "90,00", "spans": [] }
      ]
    }
  ],
  "documents": [
    {
      "docType": "invoice", "confidence": 1, "spans": [],
      "fields": {
        "PurchaseOrder": { "type": "string", "valueString": "PO-77", "content": "PO-77", "confidence": 0.41, "spans": [] },
        "CustomerId": {
          "type": "string", "valueString": "K-10442", "content": "K-10442", "confidence": 0.88, "spans": [],
          "boundingRegions": [ { "pageNumber": 1, "polygon": [5.1, 1.5, 6.8, 1.5, 6.8, 1.72, 5.1, 1.72] } ]
        },
        "VendorAddress": {
          "type": "address", "content": "Hauptstraße 12\n10115 Berlin", "confidence": 0.9, "spans": [],
          "valueAddress": {
            "houseNumber": "12", "road": "Hauptstraße", "postalCode": "10115", "city": "Berlin",
            "countryRegion": "DEU", "streetAddress": "Hauptstraße 12"
          },
          "boundingRegions": [ { "pageNumber": 1, "polygon": [0.85, 1.5, 3.4, 1.5, 3.4, 1.94, 0.85, 1.94] } ]
        },
        "Items": {
          "type": "array",
          "valueArray": [
            {
              "type": "object", "content": "Toner 2 90,00", "confidence": 0.93, "spans": [],
              "boundingRegions": [ { "pageNumber": 1, "polygon": [0.85, 4.95, 7.65, 4.95, 7.65, 5.5, 0.85, 5.5] } ],
              "valueObject": {
                "Description": { "type": "string", "valueString": "Toner", "content": "Toner", "confidence": 0.95, "spans": [] },
                "Quantity": { "type": "number", "valueNumber": 2, "content": "2", "confidence": 0.94, "spans": [] },
                "Amount": {
                  "type": "currency", "content": "90,00", "confidence": 0.93, "spans": [],
                  "valueCurrency": { "amount": 90, "currencyCode": "EUR" }
                }
              }
            }
          ]
        },
        "InvoiceTotal": {
          "type": "currency", "content": "166,60 €", "confidence": 0.97, "spans": [],
          "valueCurrency": { "amount": 166.6, "currencySymbol": "€", "currencyCode": "EUR" },
          "boundingRegions": [ { "pageNumber": 2, "polygon": [6.8, 8.8, 7.65, 8.8, 7.65, 9.02, 6.8, 9.02] } ]
        },
        "InvoiceDate": {
          "type": "date", "valueDate": "2026-11-19", "content": "19.11.2026", "confidence": 0.62, "spans": [],
          "boundingRegions": [ { "pageNumber": 1, "polygon": [5.1, 1.32, 6.8, 1.32, 6.8, 1.5, 5.1, 1.5] } ]
        },
        "InvoiceId": {
          "type": "string", "valueString": "RE-2026-0815", "content": "RE-2026-0815", "confidence": 0.98, "spans": [],
          "boundingRegions": [ { "pageNumber": 1, "polygon": [5.1, 1.1, 6.8, 1.1, 6.8, 1.32, 5.1, 1.32] } ]
        }
      }
    }
  ]
}
```

`backend/tests/Biber.Invoice.UnitTests/Testdateien/di/analyse-bild.json` (Foto, Pixel, leicht schief, eine Zeile
ragt über den Rand):

```json
{
  "apiVersion": "2024-11-30",
  "modelId": "prebuilt-invoice",
  "stringIndexType": "textElements",
  "content": "RE-9",
  "pages": [
    {
      "pageNumber": 1, "angle": -1.5, "width": 1000, "height": 2000, "unit": "pixel", "spans": [],
      "lines": [ { "content": "RE-9", "polygon": [100, 200, 1010, 200, 1010, 260, 100, 260], "spans": [] } ]
    }
  ],
  "tables": [],
  "documents": [
    {
      "docType": "invoice", "confidence": 1, "spans": [],
      "fields": {
        "InvoiceId": {
          "type": "string", "valueString": "RE-9", "content": "RE-9", "confidence": 0.9, "spans": [],
          "boundingRegions": [ { "pageNumber": 1, "polygon": [100, 200, 300, 200, 300, 260, 100, 260] } ]
        }
      }
    }
  ]
}
```

- [ ] **Step 3: Failing Tests schreiben**

`backend/tests/Biber.Invoice.UnitTests/DocumentIntelligence/DiAnalyseProjektionTests.cs`:

```csharp
using System.ClientModel.Primitives;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Infrastructure.Module.DocumentIntelligence;
using AzureDi = Azure.AI.DocumentIntelligence;

namespace Biber.Invoice.UnitTests.DocumentIntelligence;

public sealed class DiAnalyseProjektionTests
{
    private static readonly DateTimeOffset Am = new(2026, 11, 20, 8, 0, 0, TimeSpan.Zero);

    private static DiAnalyseDto Projizieren(string datei)
    {
        var json = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Testdateien", "di", datei));
        var ergebnis = ModelReaderWriter.Read<AzureDi.AnalyzeResult>(BinaryData.FromBytes(json)).ShouldNotBeNull();
        return DiAnalyseProjektion.Projizieren(ergebnis, Am, 0.8m);
    }

    private static IEnumerable<DiFeldDto> Alle(IEnumerable<DiFeldDto> felder) =>
        felder.SelectMany(f => Alle(f.Kinder).Prepend(f));

    private static DiFeldDto Feld(DiAnalyseDto analyse, string pfad) => Alle(analyse.Felder).Single(f => f.Pfad == pfad);

    private static (double, double)[] Punkte(IReadOnlyList<DiPunktDto> polygon) => [.. polygon.Select(p => (p.X, p.Y))];

    [Fact]
    public void Uebernimmt_Kopf_und_Seiten()
    {
        var analyse = Projizieren("analyse-pdf.json");

        analyse.AnalysiertAm.ShouldBe(Am);
        analyse.Modell.ShouldBe("prebuilt-invoice");
        analyse.ApiVersion.ShouldBe("2024-11-30");
        analyse.KonfidenzSchwelle.ShouldBe(0.8m);
        analyse.Seiten.ShouldBe(new[] { new DiSeiteDto(1, 8.5, 11, "inch", 0), new DiSeiteDto(2, 8.5, 11, "inch", 0) });
    }

    [Fact]
    public void Normiert_Koordinaten_auf_die_Seite()
    {
        var analyse = Projizieren("analyse-pdf.json");

        var bereich = Feld(analyse, "InvoiceId").Bereiche.ShouldHaveSingleItem();
        bereich.Seite.ShouldBe(1);
        Punkte(bereich.Polygon).ShouldBe(new[] { (0.6, 0.1), (0.8, 0.1), (0.8, 0.12), (0.6, 0.12) });
        Alle(analyse.Felder).SelectMany(f => f.Bereiche).SelectMany(b => b.Polygon)
            .ShouldAllBe(p => p.X >= 0 && p.X <= 1 && p.Y >= 0 && p.Y <= 1);
    }

    [Fact]
    public void Ordnet_uebernommene_Felder_zuerst_dann_die_uebrigen_nach_Namen()
    {
        var analyse = Projizieren("analyse-pdf.json");

        analyse.Felder.Select(f => f.Name).ShouldBe(new[]
        {
            "InvoiceId", "InvoiceDate", "InvoiceTotal", "Items", "VendorAddress", "CustomerId", "PurchaseOrder",
        });
    }

    [Fact]
    public void Bildet_Listen_Eintraege_und_Unterfelder_ab()
    {
        var analyse = Projizieren("analyse-pdf.json");

        var items = Feld(analyse, "Items");
        items.Typ.ShouldBe("list");
        items.Wert.ShouldBeNull();
        items.VerwendetFuer.ShouldBe("Positionen");
        var eintrag = items.Kinder.ShouldHaveSingleItem();
        eintrag.Name.ShouldBe("[0]");
        eintrag.Pfad.ShouldBe("Items[0]");
        eintrag.Typ.ShouldBe("dictionary");
        eintrag.VerwendetFuer.ShouldBe("Position");
        eintrag.Bereiche.ShouldHaveSingleItem().Seite.ShouldBe(1);
        eintrag.Kinder.Select(k => k.Name).ShouldBe(new[] { "Amount", "Description", "Quantity" });

        var menge = Feld(analyse, "Items[0].Quantity");
        menge.Typ.ShouldBe("number");
        menge.Wert.ShouldBe("2");
        menge.VerwendetFuer.ShouldBe("Position: Menge");
        Feld(analyse, "Items[0].Amount").Wert.ShouldBe("90.00 EUR");
    }

    [Fact]
    public void Liest_Betrag_mit_allen_Bestandteilen()
    {
        var brutto = Feld(Projizieren("analyse-pdf.json"), "InvoiceTotal");

        brutto.Typ.ShouldBe("currency");
        brutto.Text.ShouldBe("166,60 €");
        brutto.Wert.ShouldBe("166.60 EUR");
        brutto.WertDetails.ShouldBe(new[]
        {
            new DiWertDetailDto("Amount", "166.6"),
            new DiWertDetailDto("CurrencyCode", "EUR"),
            new DiWertDetailDto("CurrencySymbol", "€"),
        });
        brutto.Konfidenz.ShouldBe(0.97);
        brutto.VerwendetFuer.ShouldBe("Brutto, Währung");
        brutto.Bereiche.ShouldHaveSingleItem().Seite.ShouldBe(2);
    }

    [Fact]
    public void Liest_Datum_und_Anschrift()
    {
        var analyse = Projizieren("analyse-pdf.json");

        var datum = Feld(analyse, "InvoiceDate");
        datum.Typ.ShouldBe("date");
        datum.Text.ShouldBe("19.11.2026");
        datum.Wert.ShouldBe("2026-11-19");
        datum.Konfidenz.ShouldBe(0.62);

        var anschrift = Feld(analyse, "VendorAddress");
        anschrift.Typ.ShouldBe("address");
        anschrift.Wert.ShouldBe("Hauptstraße 12, 10115 Berlin, DEU");
        anschrift.WertDetails.Select(d => d.Schluessel)
            .ShouldBe(new[] { "HouseNumber", "Road", "PostalCode", "City", "CountryRegion", "StreetAddress" });
        anschrift.VerwendetFuer.ShouldBe("Anschrift Aussteller");
    }

    [Fact]
    public void Nicht_uebernommene_Felder_und_Felder_ohne_Position()
    {
        var analyse = Projizieren("analyse-pdf.json");

        Feld(analyse, "CustomerId").VerwendetFuer.ShouldBeNull();
        var bestellung = Feld(analyse, "PurchaseOrder");
        bestellung.VerwendetFuer.ShouldBeNull();
        bestellung.Bereiche.ShouldBeEmpty();
        bestellung.Konfidenz.ShouldBe(0.41);
        bestellung.WertDetails.ShouldBeEmpty();
    }

    [Fact]
    public void Bildet_Tabellen_und_Zeilen_ab()
    {
        var analyse = Projizieren("analyse-pdf.json");

        var tabelle = analyse.Tabellen.ShouldHaveSingleItem();
        (tabelle.Zeilen, tabelle.Spalten).ShouldBe((2, 3));
        tabelle.Bereiche.ShouldHaveSingleItem().Polygon[0].ShouldBe(new DiPunktDto(0.1, 0.4));
        tabelle.Zellen.Count.ShouldBe(5);
        var betrag = tabelle.Zellen.Single(z => z.Text == "Betrag");
        (betrag.Zeile, betrag.Spalte, betrag.ZeilenSpan, betrag.SpaltenSpan, betrag.Art).ShouldBe((0, 1, 1, 2, "columnHeader"));
        tabelle.Zellen.Single(z => z.Text == "Toner").Art.ShouldBe("content");

        analyse.Zeilen.Select(z => (z.Text, z.Seite)).ShouldBe(new[] { ("Rechnung RE-2026-0815", 1), ("Gesamt 166,60 €", 2) });
    }

    [Fact]
    public void Normiert_Pixelkoordinaten_und_begrenzt_auf_das_Blatt()
    {
        var analyse = Projizieren("analyse-bild.json");

        analyse.Seiten.ShouldHaveSingleItem().ShouldBe(new DiSeiteDto(1, 1000, 2000, "pixel", -1.5));
        Punkte(Feld(analyse, "InvoiceId").Bereiche.ShouldHaveSingleItem().Polygon)
            .ShouldBe(new[] { (0.1, 0.1), (0.3, 0.1), (0.3, 0.13), (0.1, 0.13) });
        analyse.Zeilen.ShouldHaveSingleItem().Polygon.Max(p => p.X).ShouldBe(1);
        analyse.Tabellen.ShouldBeEmpty();
    }
}
```

Run: `dotnet build backend/tests/Biber.Invoice.UnitTests`
Expected: FAIL mit `CS0103` („Der Name 'DiAnalyseProjektion' ist im aktuellen Kontext nicht vorhanden“).

- [ ] **Step 4: Projektion schreiben**

`backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseProjektion.cs`:

```csharp
using System.Globalization;
using Biber.Invoice.Contracts.Dto.Belege;
using AzureDi = Azure.AI.DocumentIntelligence;

namespace Biber.Invoice.Infrastructure.Module.DocumentIntelligence;

/// <summary>
/// Projiziert die Rohantwort von Document Intelligence auf <see cref="DiAnalyseDto"/>: Koordinaten auf 0..1 der
/// Seite normiert, Werte lesbar, dazu das Feld der App, in das <see cref="DocumentIntelligenceClient"/> einen Wert
/// übernimmt. Rein: keine Datenbank, keine Dateien.
/// </summary>
public static class DiAnalyseProjektion
{
    /// <summary>Felder, die der Client übernimmt, in der Reihenfolge der Anzeige; die übrigen folgen nach Namen.</summary>
    private static readonly (string Di, string Unser)[] Kopffelder =
    [
        ("InvoiceId", "Rechnungsnummer"),
        ("InvoiceDate", "Rechnungsdatum"),
        ("DueDate", "Fälligkeitsdatum"),
        ("ServiceDate", "Leistungsdatum"),
        ("ServiceStartDate", "Leistung von"),
        ("ServiceEndDate", "Leistung bis"),
        ("SubTotal", "Netto"),
        ("TotalTax", "Steuer"),
        ("InvoiceTotal", "Brutto, Währung"),
        ("TaxDetails", "Steuerzeilen"),
        ("Items", "Positionen"),
        ("VendorName", "Aussteller"),
        ("VendorAddress", "Anschrift Aussteller"),
        ("VendorTaxId", "USt-IdNr. bzw. Steuernummer"),
        ("PaymentDetails", "Bankverbindung Aussteller"),
        ("CustomerName", "Empfänger"),
        ("CustomerAddress", "Anschrift Empfänger"),
    ];

    private static readonly Dictionary<string, string> Zuordnung = Kopffelder.ToDictionary(f => f.Di, f => f.Unser);

    private static readonly Dictionary<string, int> Rang =
        Kopffelder.Select((f, i) => (f.Di, Rang: i)).ToDictionary(f => f.Di, f => f.Rang);

    /// <summary>Wofür ein Eintrag der übernommenen Listen steht.</summary>
    private static readonly Dictionary<string, string> Eintraege = new()
    {
        ["Items"] = "Position",
        ["TaxDetails"] = "Steuerzeile",
        ["PaymentDetails"] = "Bankverbindung",
    };

    /// <summary>Unterfelder der Listeneinträge, die der Client übernimmt.</summary>
    private static readonly Dictionary<string, Dictionary<string, string>> Unterfelder = new()
    {
        ["TaxDetails"] = new()
        {
            ["Rate"] = "Steuerzeile: Satz",
            ["NetAmount"] = "Steuerzeile: Netto",
            ["Amount"] = "Steuerzeile: Steuer",
        },
        ["Items"] = new()
        {
            ["Description"] = "Position: Bezeichnung",
            ["Quantity"] = "Position: Menge",
            ["Unit"] = "Position: Einheit",
            ["UnitPrice"] = "Position: Einzelpreis",
            ["Amount"] = "Position: Gesamt",
            ["TaxRate"] = "Position: Steuersatz",
            ["ProductCode"] = "Position: Artikelnummer",
        },
        ["PaymentDetails"] = new()
        {
            ["IBAN"] = "Bankverbindung: IBAN",
            ["SWIFT"] = "Bankverbindung: BIC",
        },
    };

    private static readonly Dictionary<AzureDi.DocumentFieldType, Func<AzureDi.DocumentField, string?>> EinfacheWerte = new()
    {
        [AzureDi.DocumentFieldType.String] = f => f.ValueString,
        [AzureDi.DocumentFieldType.Date] = f => f.ValueDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        [AzureDi.DocumentFieldType.Time] = f => f.ValueTime?.ToString("c", CultureInfo.InvariantCulture),
        [AzureDi.DocumentFieldType.Double] = f => f.ValueDouble?.ToString(CultureInfo.InvariantCulture),
        [AzureDi.DocumentFieldType.Int64] = f => f.ValueInt64?.ToString(CultureInfo.InvariantCulture),
        [AzureDi.DocumentFieldType.Boolean] = f => f.ValueBoolean is { } b ? (b ? "true" : "false") : null,
        [AzureDi.DocumentFieldType.PhoneNumber] = f => f.ValuePhoneNumber,
        [AzureDi.DocumentFieldType.CountryRegion] = f => f.ValueCountryRegion,
        [AzureDi.DocumentFieldType.SelectionMark] = f => f.ValueSelectionMark?.ToString(),
        [AzureDi.DocumentFieldType.Signature] = f => f.ValueSignature?.ToString(),
        [AzureDi.DocumentFieldType.SelectionGroup] = f => f.ValueSelectionGroup is { Count: > 0 } g ? string.Join(", ", g) : null,
    };

    public static DiAnalyseDto Projizieren(AzureDi.AnalyzeResult ergebnis, DateTimeOffset analysiertAm, decimal konfidenzSchwelle)
    {
        var seiten = ergebnis.Pages.ToDictionary(s => s.PageNumber);
        var felder = ergebnis.Documents.FirstOrDefault()?.Fields ?? new Dictionary<string, AzureDi.DocumentField>();

        return new DiAnalyseDto(
            analysiertAm,
            ergebnis.ModelId,
            ergebnis.ApiVersion,
            konfidenzSchwelle,
            [.. ergebnis.Pages.Select(Seite)],
            [
                .. felder
                    .OrderBy(f => Rang.GetValueOrDefault(f.Key, int.MaxValue))
                    .ThenBy(f => f.Key, StringComparer.Ordinal)
                    .Select(f => Feld(f.Key, f.Key, f.Value, Zuordnung.GetValueOrDefault(f.Key), liste: null, oben: true, seiten)),
            ],
            [.. ergebnis.Tables.Select(t => Tabelle(t, seiten))],
            [.. ergebnis.Pages.SelectMany(s => s.Lines.Select(z => new DiZeileDto(z.Content, s.PageNumber, Polygon(z.Polygon, s))))]);
    }

    /// <param name="liste">Name der übernommenen Liste, zu der dieser Eintrag gehört (für die Unterfelder).</param>
    /// <param name="oben">Feld auf oberster Ebene: Seine Listeneinträge bekommen <see cref="Eintraege"/>.</param>
    private static DiFeldDto Feld(
        string name,
        string pfad,
        AzureDi.DocumentField feld,
        string? verwendetFuer,
        string? liste,
        bool oben,
        Dictionary<int, AzureDi.DocumentPage> seiten)
    {
        IReadOnlyList<DiFeldDto> kinder = [];
        if (feld.FieldType == AzureDi.DocumentFieldType.List)
        {
            kinder =
            [
                .. feld.ValueList.Select((eintrag, i) => Feld(
                    $"[{i}]",
                    $"{pfad}[{i}]",
                    eintrag,
                    oben ? Eintraege.GetValueOrDefault(name) : null,
                    oben ? name : null,
                    oben: false,
                    seiten)),
            ];
        }
        else if (feld.FieldType == AzureDi.DocumentFieldType.Dictionary)
        {
            kinder =
            [
                .. feld.ValueDictionary.OrderBy(k => k.Key, StringComparer.Ordinal).Select(k => Feld(
                    k.Key,
                    $"{pfad}.{k.Key}",
                    k.Value,
                    liste is null ? null : Unterfelder.GetValueOrDefault(liste)?.GetValueOrDefault(k.Key),
                    liste: null,
                    oben: false,
                    seiten)),
            ];
        }

        var (wert, details) = Wert(feld);
        return new DiFeldDto(
            name,
            pfad,
            Typ(feld.FieldType),
            feld.Content,
            wert,
            details,
            feld.Confidence is { } k ? Math.Round((double)k, 3) : null,
            Bereiche(feld.BoundingRegions, seiten),
            verwendetFuer,
            kinder);
    }

    private static string Typ(AzureDi.DocumentFieldType typ)
    {
        if (typ == AzureDi.DocumentFieldType.List)
        {
            return "list";
        }

        return typ == AzureDi.DocumentFieldType.Dictionary ? "dictionary" : typ.ToString().ToLowerInvariant();
    }

    private static (string? Wert, IReadOnlyList<DiWertDetailDto> Details) Wert(AzureDi.DocumentField feld)
    {
        if (feld.FieldType == AzureDi.DocumentFieldType.Currency && feld.ValueCurrency is { } geld)
        {
            var betrag = $"{geld.Amount.ToString("0.00##", CultureInfo.InvariantCulture)} {geld.CurrencyCode}".TrimEnd();
            return (betrag, Details(
                ("Amount", geld.Amount.ToString(CultureInfo.InvariantCulture)),
                ("CurrencyCode", geld.CurrencyCode),
                ("CurrencySymbol", geld.CurrencySymbol)));
        }

        if (feld.FieldType == AzureDi.DocumentFieldType.Address && feld.ValueAddress is { } a)
        {
            var text = Verbinden(
                ", ",
                a.PoBox,
                a.StreetAddress ?? Verbinden(" ", a.Road, a.HouseNumber),
                Verbinden(" ", a.PostalCode, a.City),
                a.State,
                a.CountryRegion);
            return (text, Details(
                ("HouseNumber", a.HouseNumber),
                ("Road", a.Road),
                ("PostalCode", a.PostalCode),
                ("City", a.City),
                ("State", a.State),
                ("CountryRegion", a.CountryRegion),
                ("StreetAddress", a.StreetAddress),
                ("Unit", a.Unit),
                ("CityDistrict", a.CityDistrict),
                ("StateDistrict", a.StateDistrict),
                ("Suburb", a.Suburb),
                ("House", a.House),
                ("Level", a.Level),
                ("PoBox", a.PoBox)));
        }

        var einfach = EinfacheWerte.TryGetValue(feld.FieldType, out var lesen) ? lesen(feld) : null;
        return (einfach, Array.Empty<DiWertDetailDto>());
    }

    private static IReadOnlyList<DiWertDetailDto> Details(params (string Schluessel, string? Wert)[] werte) =>
        [.. werte.Where(w => !string.IsNullOrWhiteSpace(w.Wert)).Select(w => new DiWertDetailDto(w.Schluessel, w.Wert!))];

    private static string? Verbinden(string trenner, params string?[] teile)
    {
        var text = string.Join(trenner, teile.Where(t => !string.IsNullOrWhiteSpace(t)));
        return text.Length == 0 ? null : text;
    }

    private static DiSeiteDto Seite(AzureDi.DocumentPage s) => new(
        s.PageNumber,
        Math.Round((double)(s.Width ?? 0), 4),
        Math.Round((double)(s.Height ?? 0), 4),
        s.Unit?.ToString() ?? "",
        Math.Round((double)(s.Angle ?? 0), 4));

    private static DiTabelleDto Tabelle(AzureDi.DocumentTable t, Dictionary<int, AzureDi.DocumentPage> seiten) => new(
        t.RowCount,
        t.ColumnCount,
        Bereiche(t.BoundingRegions, seiten),
        [
            .. t.Cells.Select(z => new DiZelleDto(
                z.RowIndex,
                z.ColumnIndex,
                z.RowSpan ?? 1,
                z.ColumnSpan ?? 1,
                z.Kind?.ToString() ?? "content",
                z.Content ?? "",
                Bereiche(z.BoundingRegions, seiten))),
        ]);

    /// <summary>Nur Bereiche auf bekannten Seiten; ohne Seitenmaße ist das Polygon leer.</summary>
    private static IReadOnlyList<DiBereichDto> Bereiche(
        IEnumerable<AzureDi.BoundingRegion> bereiche,
        Dictionary<int, AzureDi.DocumentPage> seiten) =>
        [
            .. bereiche
                .Where(b => seiten.ContainsKey(b.PageNumber))
                .Select(b => new DiBereichDto(b.PageNumber, Polygon(b.Polygon, seiten[b.PageNumber]))),
        ];

    private static IReadOnlyList<DiPunktDto> Polygon(IReadOnlyList<float> polygon, AzureDi.DocumentPage seite)
    {
        if (seite.Width is not > 0 || seite.Height is not > 0)
        {
            return [];
        }

        var breite = (double)seite.Width.Value;
        var hoehe = (double)seite.Height.Value;
        return
        [
            .. Enumerable.Range(0, polygon.Count / 2)
                .Select(i => new DiPunktDto(Normieren(polygon[2 * i], breite), Normieren(polygon[(2 * i) + 1], hoehe))),
        ];
    }

    private static double Normieren(float wert, double groesse) => Math.Round(Math.Clamp(wert / groesse, 0, 1), 5);
}
```

Hinweise: Statische Felder werden in Textreihenfolge initialisiert, `Kopffelder` muss vor `Zuordnung` und `Rang`
stehen. `DocumentFieldType` ist ein Struct: mit `==` vergleichen, nicht mit `switch` über Konstanten.

- [ ] **Step 5: Tests laufen lassen, sie bestehen**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~DiAnalyseProjektionTests"`
Expected: PASS (9 Tests).

- [ ] **Step 6: Commit**

```bash
git add backend/src/Biber.Invoice.Contracts/Dto/Belege/DiAnalyseDtos.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseProjektion.cs \
  backend/tests/Biber.Invoice.UnitTests/Testdateien/di/analyse-pdf.json \
  backend/tests/Biber.Invoice.UnitTests/Testdateien/di/analyse-bild.json \
  backend/tests/Biber.Invoice.UnitTests/DocumentIntelligence/DiAnalyseProjektionTests.cs
git commit -m "DI-Kacheln: Projektion der Rohantwort auf normierte Felder, Tabellen und Zeilen

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Endpunkt `GET /api/belege/{id}/di-analyse`

**Files:**
- Modify: `backend/src/Biber.Invoice.Contracts/ApiRouten.cs:57`
- Create: `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseLeser.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceModul.cs`
- Modify: `backend/src/Biber.Invoice.Api/Module/Belege/BelegLeseEndpunkte.cs:1-6,29`
- Modify: `backend/tests/Biber.Invoice.UnitTests/Vertrag/ApiEndpunkte.cs:115`
- Modify: `docs/api/openapi.json` (generiert)
- Test: `backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DiAnalyseEndpunktTests.cs` (neu)

**Interfaces:**
- Consumes: `DiAnalyseAblage.Entpacken`, `DiAnalyseAblage.RelativerPfad` (Task 2), `DiAnalyseProjektion.Projizieren`
  (Task 3), `BelegDateiQuelle.DateiAsync(Guid belegId, Guid dateiId, CancellationToken)` →
  `AusgelieferteDatei?(Pfad, MimeType, Dateiname)` (bestehend, `null` wenn die Datei fehlt).
- Produces: `ApiRouten.Belege.DiAnalyse = "/api/belege/{id}/di-analyse"`; `DiAnalyseLeser.LesenAsync(Guid, CancellationToken)`
  → `DiAnalyseDto?`; `DiAnalyseDefektAusnahme`. OpenAPI-Operation `getBelegeDiAnalyse` (Antwort `DiAnalyseDto`).

- [ ] **Step 1: Failing Endpunkt-Tests schreiben**

`backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DiAnalyseEndpunktTests.cs`:

```csharp
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.DocumentIntelligence;
using Biber.Invoice.IntegrationTests.Infrastruktur;

namespace Biber.Invoice.IntegrationTests.DocumentIntelligence;

/// <summary><c>GET /api/belege/{id}/di-analyse</c>: projizierte Rohantwort, 404 ohne Analyse, 500 bei defekter Datei.</summary>
[Collection("Api")]
public sealed class DiAnalyseEndpunktTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private static readonly DateTimeOffset Jetzt = new(2026, 11, 20, 8, 0, 0, TimeSpan.Zero);

    /// <summary>Das <c>analyzeResult</c> der nachgebildeten Azure-Antwort, so wie der Client es ablegt.</summary>
    private static readonly byte[] Rohantwort =
        Encoding.UTF8.GetBytes(JsonNode.Parse(AzureNachbildung.Antwort)!["analyzeResult"]!.ToJsonString());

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

    private static string Route(Guid id) => ApiRouten.Belege.DiAnalyse.Replace("{id}", id.ToString());

    private async Task<Guid> BelegMitAnalyseAsync()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await fabrik.DiAnalyseAblegenAsync(beleg.Id, Rohantwort);
        return beleg.Id;
    }

    [Fact]
    public async Task Liefert_die_projizierte_Analyse()
    {
        var id = await BelegMitAnalyseAsync();

        var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).GetAsync(Route(id));

        antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
        var analyse = (await antwort.Content.LesenAsync<DiAnalyseDto>()).ShouldNotBeNull();
        analyse.Modell.ShouldBe("prebuilt-invoice");
        analyse.KonfidenzSchwelle.ShouldBe(0.8m);
        analyse.AnalysiertAm.ShouldBe(Jetzt);
        analyse.Seiten.Count.ShouldBe(2);
        analyse.Felder.Single(f => f.Name == "InvoiceId").VerwendetFuer.ShouldBe("Rechnungsnummer");
    }

    [Fact]
    public async Task Ohne_Analyse_oder_ohne_Beleg_404()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        var client = fabrik.ErzeugeClient(Rolle.NurLesen);

        (await client.GetAsync(Route(beleg.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(Route(Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Fehlende_Datei_404()
    {
        var id = await BelegMitAnalyseAsync();
        File.Delete(Path.Combine(fabrik.DatenOrdner, DiAnalyseAblage.RelativerPfad(id)));

        var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).GetAsync(Route(id));

        antwort.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Defekte_Datei_500_als_ProblemDetails()
    {
        var id = await BelegMitAnalyseAsync();
        await File.WriteAllTextAsync(Path.Combine(fabrik.DatenOrdner, DiAnalyseAblage.RelativerPfad(id)), "kein gzip");

        var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).GetAsync(Route(id));

        antwort.StatusCode.ShouldBe(HttpStatusCode.InternalServerError);
        antwort.Content.Headers.ContentType?.MediaType.ShouldBe("application/problem+json");
    }

    [Fact]
    public async Task Ohne_Anmeldung_401()
    {
        var id = await BelegMitAnalyseAsync();

        var antwort = await fabrik.ErzeugeAnonymenClient().GetAsync(Route(id));

        antwort.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
```

Run: `dotnet build backend/tests/Biber.Invoice.IntegrationTests`
Expected: FAIL mit `CS0117` („'ApiRouten.Belege' enthält keine Definition für 'DiAnalyse'“).

- [ ] **Step 2: Route, Leser und Registrierung**

`ApiRouten.cs`, nach Zeile 57 (`Visualisierung`):

```csharp
        public const string DiAnalyse = "/api/belege/{id}/di-analyse";
```

`backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseLeser.cs`:

```csharp
using System.ClientModel.Primitives;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Contracts.Dto.Einstellungen;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.Belege.Lesen;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using AzureDi = Azure.AI.DocumentIntelligence;

namespace Biber.Invoice.Infrastructure.Module.DocumentIntelligence;

/// <summary>
/// Liest die abgelegte DI-Analyse eines Belegs und projiziert sie (<see cref="DiAnalyseProjektion"/>).
/// <c>null</c>: keine Analyse abgelegt oder die Datei fehlt. Eine unlesbare Datei wird geloggt und als
/// <see cref="DiAnalyseDefektAusnahme"/> geworfen.
/// </summary>
public sealed class DiAnalyseLeser(
    BiberDbContext db,
    BelegDateiQuelle quelle,
    IEinstellungen einstellungen,
    ILogger<DiAnalyseLeser> log)
{
    public async Task<DiAnalyseDto?> LesenAsync(Guid belegId, CancellationToken ct)
    {
        var eintrag = await db.BelegDateien.AsNoTracking()
            .Where(d => d.BelegId == belegId && d.Rolle == DateiRolle.DiAnalyse)
            .OrderByDescending(d => d.AbgelegtAm)
            .Select(d => new { d.Id, d.AbgelegtAm })
            .FirstOrDefaultAsync(ct);
        if (eintrag is null || await quelle.DateiAsync(belegId, eintrag.Id, ct) is not { } datei)
        {
            return null;
        }

        var schwelle = (await einstellungen.LesenAsync<PruefEinstellungen>(ct)).KonfidenzSchwelle;
        try
        {
            var json = DiAnalyseAblage.Entpacken(await File.ReadAllBytesAsync(datei.Pfad, ct));
            var ergebnis = ModelReaderWriter.Read<AzureDi.AnalyzeResult>(BinaryData.FromBytes(json))
                ?? throw new InvalidDataException("Leere DI-Analyse.");
            return DiAnalyseProjektion.Projizieren(ergebnis, eintrag.AbgelegtAm, schwelle);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log.LogError(ex, "DI-Analyse von Beleg {Beleg} ist nicht lesbar", belegId);
            throw new DiAnalyseDefektAusnahme(belegId, ex);
        }
    }
}

/// <summary>Die abgelegte DI-Analyse ist nicht lesbar (kein gzip, kein gültiges <c>AnalyzeResult</c>).</summary>
public sealed class DiAnalyseDefektAusnahme(Guid belegId, Exception innerException)
    : Exception($"Die DI-Analyse von Beleg {belegId} ist nicht lesbar.", innerException);
```

`DocumentIntelligenceModul.cs`, nach `dienste.AddScoped<DiAnalyseAblage>();`:

```csharp
        dienste.AddScoped<DiAnalyseLeser>();
```

- [ ] **Step 3: Endpunkt**

`BelegLeseEndpunkte.cs`: oben `using Biber.Invoice.Infrastructure.Module.DocumentIntelligence;` ergänzen
(alphabetisch nach `Biber.Invoice.Domain.Module`), nach dem Mapping der Visualisierung (Zeile 29):

```csharp
        app.MapGet(ApiRouten.Belege.DiAnalyse, DiAnalyseAsync).RequireAuthorization(Richtlinien.Lesen);
```

und nach der Methode `VisualisierungAsync`:

```csharp
    private static async Task<IResult> DiAnalyseAsync(Guid id, DiAnalyseLeser leser, CancellationToken ct)
    {
        try
        {
            return await leser.LesenAsync(id, ct) is { } analyse ? TypedResults.Ok(analyse) : NichtGefunden();
        }
        catch (DiAnalyseDefektAusnahme)
        {
            return TypedResults.Problem(
                statusCode: StatusCodes.Status500InternalServerError,
                title: "Die Analyse konnte nicht gelesen werden.");
        }
    }
```

Die Klassen-Doku (`<summary>`) nennt danach „Dateien, Visualisierung und DI-Analyse“.

`ApiEndpunkte.cs`, nach Zeile 115 (`Belege.Visualisierung`):

```csharp
        Get(Belege.DiAnalyse, R.Lesen, "Von Document Intelligence erkannte Felder, Tabellen und Zeilen mit Koordinaten") with { Antwort = typeof(DiAnalyseDto) },
```

- [ ] **Step 4: OpenAPI-Vertrag neu erzeugen**

Run: `BIBER_OPENAPI_SCHREIBEN=1 dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests`
Expected: PASS; `git diff --stat docs/api/openapi.json` zeigt Änderungen (Pfad `/api/belege/{id}/di-analyse`,
Schemas `DiAnalyseDto`, `DiSeiteDto`, `DiFeldDto`, `DiBereichDto`, `DiPunktDto`, `DiWertDetailDto`, `DiTabelleDto`,
`DiZelleDto`, `DiZeileDto`).

- [ ] **Step 5: Tests laufen lassen, sie bestehen**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests`
Expected: PASS (auch `OpenApiVertragTests` und der Abgleich der Endpunktliste).

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~DocumentIntelligence"`
Expected: PASS, darunter die fünf `DiAnalyseEndpunktTests`.

Ab hier sind `src/api/schema.test.ts`, `src/api/abdeckung.test.ts` und `src/mocks/abdeckung.test.ts` im Frontend rot,
bis Task 5 sie nachzieht. Das ist erwartet.

- [ ] **Step 6: Commit**

```bash
git add backend/src/Biber.Invoice.Contracts/ApiRouten.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DiAnalyseLeser.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/DocumentIntelligence/DocumentIntelligenceModul.cs \
  backend/src/Biber.Invoice.Api/Module/Belege/BelegLeseEndpunkte.cs \
  backend/tests/Biber.Invoice.UnitTests/Vertrag/ApiEndpunkte.cs \
  backend/tests/Biber.Invoice.IntegrationTests/DocumentIntelligence/DiAnalyseEndpunktTests.cs \
  docs/api/openapi.json
git commit -m "DI-Kacheln: Endpunkt liefert die projizierte DI-Analyse

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Frontend-Grundlage: Schema, Hook, Mock-Analyse, Rolle im Tab „Dateien“

**Files:**
- Modify: `frontend/src/api/schema.d.ts` (generiert)
- Modify: `frontend/src/api/typen.ts:57-58`
- Modify: `frontend/src/api/belege.ts:3,19-28,147`
- Modify: `frontend/src/api/belege.test.ts`, `frontend/src/api/abdeckung.test.ts:82`
- Create: `frontend/src/mocks/fixtures/diAnalysen.ts`
- Modify: `frontend/src/mocks/db.ts`, `frontend/src/mocks/handlers/belege.ts:435-437`
- Modify: `frontend/src/mocks/fixtures/belege.ts:445-463`
- Modify: `frontend/src/features/belege/detail/gemeinsam.ts:19-21`, `gemeinsam.test.ts`
- Modify: `frontend/src/features/belege/detail/tabs/DateienTab.tsx:7-20`, `DateienTab.test.tsx:11-29`
- Modify: `frontend/src/features/belege/detail/Kopf.test.tsx:93`

**Interfaces:**
- Consumes: OpenAPI-Operation `getBelegeDiAnalyse` mit Antwort `DiAnalyseDto` (Task 4). Im TS-Schema sind die
  Felder camelCase; nullbare Felder sind optional (`text?: string | null`).
- Produces:
  - Typen in `@/api/typen`: `DiAnalyse`, `DiBereich`, `DiFeld`, `DiPunkt`, `DiSeite`, `DiTabelle`, `DiWertDetail`,
    `DiZeile`, `DiZelle`. Form: `DiAnalyse { analysiertAm: string; modell: string; apiVersion?: string | null;
    konfidenzSchwelle: number; seiten: DiSeite[]; felder: DiFeld[]; tabellen: DiTabelle[]; zeilen: DiZeile[] }`,
    `DiFeld { name; pfad; typ; text?; wert?; wertDetails: DiWertDetail[]; konfidenz?; bereiche: DiBereich[];
    verwendetFuer?; kinder: DiFeld[] }`, `DiBereich { seite: number; polygon: DiPunkt[] }`, `DiPunkt { x; y }`,
    `DiTabelle { zeilen; spalten; bereiche; zellen: DiZelle[] }`, `DiZelle { zeile; spalte; zeilenSpan; spaltenSpan;
    art; text; bereiche }`, `DiZeile { text; seite; polygon: DiPunkt[] }`, `DiSeite { nummer; breite; hoehe; einheit;
    winkel }`.
  - `belegeKeys.diAnalyse(id)` = `['belege', 'di-analyse', id]`.
  - `useDiAnalyse(id: string, aktiv: boolean)`: Query mit `data: DiAnalyse | null` (`null` bei 404), fragt nur
    bei `aktiv` ab.
  - `diAnalyseDatei(beleg: BelegDetail): BelegDatei | undefined` in `features/belege/detail/gemeinsam.ts`.
  - Mock: `b2Analyse` und `diAnalysen` in `src/mocks/fixtures/diAnalysen.ts`; `db.diAnalysen: Record<string,
    DiAnalyse>`; Beleg b2 hat die Datei `di-analyse/b2.json.gz` (Rolle `DiAnalyse`), b3 und b6 haben keine.
  - Inhalt von `b2Analyse` (Tests in Task 7 und 9 rechnen damit): eine Seite; Felder in dieser Reihenfolge
    `InvoiceId` (2026-48817, 0,97, → Rechnungsnummer), `InvoiceDate`, `SubTotal`, `TotalTax`, `InvoiceTotal`
    (264.00 EUR, 0,74), `Items` (Liste ohne Bereich, Einträge `[0]` Kopierpapier und `[1]` Toner mit den
    Unterfeldern `Amount`, `Description`, `Quantity`, `UnitPrice`), `VendorName`, `VendorAddress`, `CustomerId`
    (ohne „verwendet für“), `PurchaseOrder` (ohne Bereich, 0,41); eine Tabelle 3 × 4 mit Kopfzeile `Bezeichnung |
    Menge | Einzelpreis | Gesamt`; zwei Textzeilen `Beispielbeleg` und `Biber-Rechnungen Mock`.

Alle Befehle dieses Tasks laufen in `frontend/`.

- [ ] **Step 1: Schema erzeugen und Typen ergänzen**

Run: `npm run gen:api`
Expected: `src/api/schema.d.ts` enthält `"/api/belege/{id}/di-analyse"`, `getBelegeDiAnalyse` und `DiAnalyseDto`.

`src/api/typen.ts`, die Zeilen 57–58 (`DiEinstellungen`, `DiVerbrauch`) ersetzen durch:

```ts
export type DiAnalyse = S['DiAnalyseDto']
export type DiBereich = S['DiBereichDto']
export type DiEinstellungen = S['DiEinstellungen']
export type DiFeld = S['DiFeldDto']
export type DiPunkt = S['DiPunktDto']
export type DiSeite = S['DiSeiteDto']
export type DiTabelle = S['DiTabelleDto']
export type DiVerbrauch = S['DiVerbrauchDto']
export type DiWertDetail = S['DiWertDetailDto']
export type DiZeile = S['DiZeileDto']
export type DiZelle = S['DiZelleDto']
```

Run: `npx vitest run src/api/schema.test.ts`
Expected: PASS.

- [ ] **Step 2: Failing Tests schreiben**

`src/api/belege.test.ts`: `useDiAnalyse` in die Import-Liste aus `./belege` aufnehmen (alphabetisch nach
`useBelegZaehler`) und vor dem Test „baut die Datei-URLs“ einfügen:

```ts
  it('useDiAnalyse lädt nur aktiv und liefert ohne Analyse null', async () => {
    const { result } = renderMitQuery(() => ({
      mit: useDiAnalyse(belegIds.b2, true),
      ohne: useDiAnalyse(belegIds.b3, true),
      inaktiv: useDiAnalyse(belegIds.b5, false),
    }))
    const analyse = await erwarteDaten(() => result.current.mit)
    expect(analyse?.modell).toBe('prebuilt-invoice')
    expect(analyse?.felder[0]).toMatchObject({ name: 'InvoiceId', wert: '2026-48817', verwendetFuer: 'Rechnungsnummer' })
    expect(await erwarteDaten(() => result.current.ohne)).toBeNull()
    expect(result.current.inaktiv.fetchStatus).toBe('idle')
  })
```

`src/api/abdeckung.test.ts`, nach `getBelegeHistorie: 'belege.useBelegHistorie',` (Zeile 82):

```ts
  getBelegeDiAnalyse: 'belege.useDiAnalyse',
```

`src/features/belege/detail/gemeinsam.test.ts`: Importe ergänzen und am Dateiende einfügen:

```ts
import { belege } from '@/mocks/fixtures/belege'
import { belegIds } from '@/mocks/fixtures/ids'
```

(`diAnalyseDatei` in den bestehenden Import aus `./gemeinsam` aufnehmen.)

```ts
describe('Dateien des Belegs', () => {
  const beleg = (id: string) => belege.find((b) => b.id === id)!

  it('findet die gespeicherte DI-Analyse', () => {
    expect(diAnalyseDatei(beleg(belegIds.b2))?.pfad).toBe('di-analyse/b2.json.gz')
    expect(diAnalyseDatei(beleg(belegIds.b3))).toBeUndefined()
  })
})
```

`src/features/belege/detail/tabs/DateienTab.test.tsx`, im ersten Test den Titel auf „zeigt drei Karten mit Status,
Pfad und Aufbewahrungshinweis“ ändern, `toHaveLength(2)` → `toHaveLength(3)` und nach der Prüfung der Vorschau
(`… { name: 'Vorschau' })).toHaveTextContent('abgeleitet')`) einfügen:

```ts
    const analyse = screen.getByRole('article', { name: 'DI-Analyse' })
    expect(analyse).toHaveTextContent('abgeleitet')
    expect(analyse).toHaveTextContent('di-analyse/b2.json.gz')
```

`src/features/belege/detail/Kopf.test.tsx:93`: `'Dateien2',` → `'Dateien3',`.

- [ ] **Step 3: Tests laufen lassen, sie schlagen fehl**

Run: `npx vitest run src/api src/mocks/abdeckung.test.ts src/features/belege/detail/gemeinsam.test.ts src/features/belege/detail/tabs/DateienTab.test.tsx src/features/belege/detail/Kopf.test.tsx`
Expected: FAIL – `useDiAnalyse` und `diAnalyseDatei` fehlen, `GET /api/belege/{id}/di-analyse hat einen
MSW-Handler` schlägt fehl, zwei statt drei Karten, `Dateien2` statt `Dateien3`.

- [ ] **Step 4: Hook**

`src/api/belege.ts`, Zeile 3:

```ts
import { api, ApiFehler, apiUrl, daten, erledigt } from './client'
```

In `belegeKeys` nach `historie: …`:

```ts
  diAnalyse: (id: string) => ['belege', 'di-analyse', id] as const,
```

Nach `useBelegHistorie` (endet Zeile 147):

```ts
/**
 * GET /api/belege/{id}/di-analyse – was Document Intelligence erkannt hat. Nur bei `aktiv` (Großansicht offen);
 * ohne gespeicherte Analyse (404) `null`.
 */
export function useDiAnalyse(id: string, aktiv: boolean) {
  return useQuery({
    queryKey: belegeKeys.diAnalyse(id),
    enabled: aktiv,
    queryFn: async ({ signal }) => {
      try {
        return await daten(api.GET('/api/belege/{id}/di-analyse', { params: { path: { id } }, signal }))
      } catch (fehler) {
        if (fehler instanceof ApiFehler && fehler.status === 404) return null
        throw fehler
      }
    },
  })
}
```

„Erneut auslesen“ lädt über `belegeNeuLaden` alle Schlüssel unter `['belege']` neu, die Analyse also mit.

- [ ] **Step 5: Mock-Analyse**

`src/mocks/fixtures/diAnalysen.ts`:

```ts
import type { DiAnalyse, DiBereich, DiFeld, DiTabelle, DiZeile } from '@/api/typen'
import { belegIds } from './ids'

/*
 * DI-Analyse für Beleg b2 wie aus GET /api/belege/{id}/di-analyse. Koordinaten auf 0..1 der Seite; die Textzeilen
 * liegen auf dem Text der Mock-PDF (`mocks/dateien`, A4 595 × 842 pt), Felder und Tabelle stehen frei darunter.
 */

const runden = (n: number) => Math.round(n * 100_000) / 100_000

/** Rechteck als Polygon, im Uhrzeigersinn ab oben links. */
function bereich(x: number, y: number, breite: number, hoehe: number, seite = 1): DiBereich {
  return {
    seite,
    polygon: [
      { x: runden(x), y: runden(y) },
      { x: runden(x + breite), y: runden(y) },
      { x: runden(x + breite), y: runden(y + hoehe) },
      { x: runden(x), y: runden(y + hoehe) },
    ],
  }
}

function feld(
  name: string,
  pfad: string,
  typ: string,
  wert: string | null,
  konfidenz: number | null,
  bereiche: DiBereich[],
  weiteres: Partial<DiFeld> = {},
): DiFeld {
  return {
    name,
    pfad,
    typ,
    text: wert,
    wert,
    wertDetails: [],
    konfidenz,
    bereiche,
    verwendetFuer: null,
    kinder: [],
    ...weiteres,
  }
}

const deutsch = (betrag: number) =>
  betrag.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Betrag wie aus der Projektion: Wert `264.00 EUR`, Text `264,00 €`, Bestandteile wie bei DI. */
function geld(
  name: string,
  pfad: string,
  betrag: number,
  konfidenz: number,
  bereiche: DiBereich[],
  weiteres: Partial<DiFeld> = {},
): DiFeld {
  return feld(name, pfad, 'currency', `${betrag.toFixed(2)} EUR`, konfidenz, bereiche, {
    text: `${deutsch(betrag)} €`,
    wertDetails: [
      { schluessel: 'Amount', wert: String(betrag) },
      { schluessel: 'CurrencyCode', wert: 'EUR' },
      { schluessel: 'CurrencySymbol', wert: '€' },
    ],
    ...weiteres,
  })
}

/** Eintrag `Items[i]` in der Tabellenzeile ab `y`, Unterfelder in den Spalten der Tabelle. */
function position(i: number, bezeichnung: string, menge: number, einzelpreis: number, gesamt: number, y: number): DiFeld {
  const pfad = `Items[${i}]`
  return feld(`[${i}]`, pfad, 'dictionary', null, 0.9, [bereich(0.121, y, 0.758, 0.03)], {
    text: `${bezeichnung} ${menge} ${deutsch(einzelpreis)} ${deutsch(gesamt)}`,
    verwendetFuer: 'Position',
    kinder: [
      geld('Amount', `${pfad}.Amount`, gesamt, 0.9, [bereich(0.78, y, 0.099, 0.03)], {
        verwendetFuer: 'Position: Gesamt',
      }),
      feld('Description', `${pfad}.Description`, 'string', bezeichnung, 0.92, [bereich(0.121, y, 0.399, 0.03)], {
        verwendetFuer: 'Position: Bezeichnung',
      }),
      feld('Quantity', `${pfad}.Quantity`, 'number', String(menge), 0.95, [bereich(0.52, y, 0.12, 0.03)], {
        verwendetFuer: 'Position: Menge',
      }),
      geld('UnitPrice', `${pfad}.UnitPrice`, einzelpreis, 0.89, [bereich(0.64, y, 0.14, 0.03)], {
        verwendetFuer: 'Position: Einzelpreis',
      }),
    ],
  })
}

/** Spaltengrenzen der Positionstabelle. */
const spalten = [0.121, 0.52, 0.64, 0.78, 0.879]

const tabellenText = [
  ['Bezeichnung', 'Menge', 'Einzelpreis', 'Gesamt'],
  ['Kopierpapier A4, 80 g/m²', '5', '24,90', '124,50'],
  ['Toner schwarz TN-2420', '1', '97,35', '97,35'],
]

const tabelle: DiTabelle = {
  zeilen: 3,
  spalten: 4,
  bereiche: [bereich(0.121, 0.37, 0.758, 0.09)],
  zellen: tabellenText.flatMap((zeile, z) =>
    zeile.map((text, s) => ({
      zeile: z,
      spalte: s,
      zeilenSpan: 1,
      spaltenSpan: 1,
      art: z === 0 ? 'columnHeader' : 'content',
      text,
      bereiche: [bereich(spalten[s], 0.37 + z * 0.03, spalten[s + 1] - spalten[s], 0.03)],
    })),
  ),
}

const zeilen: DiZeile[] = [
  { text: 'Beispielbeleg', seite: 1, polygon: bereich(0.121, 0.075, 0.25, 0.028).polygon },
  { text: 'Biber-Rechnungen Mock', seite: 1, polygon: bereich(0.121, 0.122, 0.21, 0.014).polygon },
]

/** Analyse von b2 (Bürowelt Krämer KG, 2026-48817); Summen und Positionen passen zum Beleg. */
export const b2Analyse: DiAnalyse = {
  analysiertAm: '2026-11-19T07:16:00Z',
  modell: 'prebuilt-invoice',
  apiVersion: '2024-11-30',
  konfidenzSchwelle: 0.8,
  seiten: [{ nummer: 1, breite: 8.2639, hoehe: 11.6944, einheit: 'inch', winkel: 0 }],
  felder: [
    feld('InvoiceId', 'InvoiceId', 'string', '2026-48817', 0.97, [bereich(0.62, 0.18, 0.2, 0.02)], {
      verwendetFuer: 'Rechnungsnummer',
    }),
    feld('InvoiceDate', 'InvoiceDate', 'date', '2026-11-19', 0.95, [bereich(0.62, 0.205, 0.2, 0.02)], {
      text: '19.11.2026',
      verwendetFuer: 'Rechnungsdatum',
    }),
    geld('SubTotal', 'SubTotal', 221.85, 0.93, [bereich(0.78, 0.48, 0.099, 0.02)], { verwendetFuer: 'Netto' }),
    geld('TotalTax', 'TotalTax', 42.15, 0.92, [bereich(0.78, 0.505, 0.099, 0.02)], { verwendetFuer: 'Steuer' }),
    geld('InvoiceTotal', 'InvoiceTotal', 264, 0.74, [bereich(0.78, 0.53, 0.099, 0.02)], {
      verwendetFuer: 'Brutto, Währung',
    }),
    feld('Items', 'Items', 'list', null, null, [], {
      verwendetFuer: 'Positionen',
      kinder: [
        position(0, 'Kopierpapier A4, 80 g/m²', 5, 24.9, 124.5, 0.4),
        position(1, 'Toner schwarz TN-2420', 1, 97.35, 97.35, 0.43),
      ],
    }),
    feld('VendorName', 'VendorName', 'string', 'Bürowelt Krämer KG', 0.96, [bereich(0.121, 0.075, 0.27, 0.025)], {
      verwendetFuer: 'Aussteller',
    }),
    feld('VendorAddress', 'VendorAddress', 'address', 'Gewerbestraße 14, 79108 Freiburg, DEU', 0.9, [
      bereich(0.121, 0.1, 0.27, 0.04),
    ], {
      text: 'Gewerbestraße 14 79108 Freiburg',
      wertDetails: [
        { schluessel: 'HouseNumber', wert: '14' },
        { schluessel: 'Road', wert: 'Gewerbestraße' },
        { schluessel: 'PostalCode', wert: '79108' },
        { schluessel: 'City', wert: 'Freiburg' },
        { schluessel: 'CountryRegion', wert: 'DEU' },
        { schluessel: 'StreetAddress', wert: 'Gewerbestraße 14' },
      ],
      verwendetFuer: 'Anschrift Aussteller',
    }),
    feld('CustomerId', 'CustomerId', 'string', 'K-10442', 0.88, [bereich(0.62, 0.23, 0.2, 0.02)]),
    feld('PurchaseOrder', 'PurchaseOrder', 'string', 'BE-2211', 0.41, []),
  ],
  tabellen: [tabelle],
  zeilen,
}

/** Gespeicherte Analysen je Beleg-Id; Belege ohne Eintrag liefern 404. */
export const diAnalysen: Record<string, DiAnalyse> = { [belegIds.b2]: b2Analyse }
```

`src/mocks/db.ts`:
- `DiAnalyse` in den Typ-Import aus `@/api/typen` aufnehmen (vor `DiVerbrauch`).
- Import nach `./fixtures/dashboard`: `import { diAnalysen } from './fixtures/diAnalysen'`
- In `MockZustand` nach `historien: Record<string, AuditEintrag[]>`:

```ts
  /** Gespeicherte DI-Analysen je Beleg-Id (`GET /api/belege/{id}/di-analyse`). */
  diAnalysen: Record<string, DiAnalyse>
```

- In `erzeuge()` nach `historien: belegHistorien,`: `diAnalysen,`

`src/mocks/handlers/belege.ts`, nach der Route `'/api/belege/{id}/historie'` (Zeilen 435–437):

```ts
  route('get', '/api/belege/{id}/di-analyse', 'Lesen', ({ params }) => {
    if (!findeBeleg(params.id)) return nichtGefunden('Beleg')
    const analyse = db.diAnalysen[params.id]
    return analyse ? HttpResponse.json(analyse) : nichtGefunden('DI-Analyse')
  }),
```

`src/mocks/fixtures/belege.ts`, im Zweig `if (zeile.schluessel === 'b2')` von `dateien()` nach der Vorschau-Datei
(`datei(4, 'Vorschau', …)`):

```ts
      datei(
        5,
        'DiAnalyse',
        'application/gzip',
        'di-analyse/b2.json.gz',
        9_216,
        'e4b1a0c2' + hash(nr + 70).slice(16) + '7f19c3d8',
      ),
```

- [ ] **Step 6: Datei finden und im Tab „Dateien“ benennen**

`src/features/belege/detail/gemeinsam.ts`, nach `original()`:

```ts
/** Gespeicherte Antwort von Document Intelligence (Rolle `DiAnalyse`), falls vorhanden. */
export function diAnalyseDatei(beleg: BelegDetail): BelegDatei | undefined {
  return beleg.dateien.find((d) => d.rolle === 'DiAnalyse')
}
```

`src/features/belege/detail/tabs/DateienTab.tsx`, `rollenNamen` und `icon()`:

```ts
const rollenNamen: Record<DateiRolle, string> = {
  Original: 'Original',
  EingebettetesXml: 'Eingebettetes XML',
  Visualisierung: 'Visualisierung',
  Vorschau: 'Vorschau',
  DiAnalyse: 'DI-Analyse',
}

function icon(datei: BelegDatei): string {
  if (datei.rolle === 'DiAnalyse') return 'document_scanner'
  if (datei.mimeType === 'application/pdf') return 'picture_as_pdf'
  if (datei.mimeType.startsWith('image/')) return 'image'
  if (/xml/i.test(datei.mimeType)) return 'code'
  if (datei.mimeType === 'text/html') return 'html'
  return 'description'
}
```

Status „abgeleitet“ und Herunterladen kommen ohne Änderung aus `dateiStatus` und der bestehenden Karte.

- [ ] **Step 7: Tests laufen lassen, sie bestehen**

Run: `npx vitest run src/api src/mocks src/features/belege/detail/gemeinsam.test.ts src/features/belege/detail/tabs/DateienTab.test.tsx src/features/belege/detail/Kopf.test.tsx`
Expected: PASS.

Run: `npm run typecheck` und `npm run lint`
Expected: beide ohne Fehler. Meldet Prettier Formatierung, `npx prettier --write` auf die geänderten Dateien
anwenden und erneut prüfen.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/api/schema.d.ts frontend/src/api/typen.ts frontend/src/api/belege.ts \
  frontend/src/api/belege.test.ts frontend/src/api/abdeckung.test.ts \
  frontend/src/mocks/fixtures/diAnalysen.ts frontend/src/mocks/db.ts frontend/src/mocks/handlers/belege.ts \
  frontend/src/mocks/fixtures/belege.ts \
  frontend/src/features/belege/detail/gemeinsam.ts frontend/src/features/belege/detail/gemeinsam.test.ts \
  frontend/src/features/belege/detail/tabs/DateienTab.tsx frontend/src/features/belege/detail/tabs/DateienTab.test.tsx \
  frontend/src/features/belege/detail/Kopf.test.tsx
git commit -m "DI-Kacheln: Schema, Hook useDiAnalyse und Mock-Analyse

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Viewer vorbereiten: geteilte Blattsteuerung, „Erneut auslesen“, Hinweis „Analyse fehlt“

**Files:**
- Create: `frontend/src/features/belege/detail/anzeigebereich.ts`, `anzeigebereich.test.ts`
- Create: `frontend/src/features/belege/detail/BlattSteuerung.tsx`
- Create: `frontend/src/features/belege/detail/useAuslesen.ts`
- Create: `frontend/src/features/belege/detail/diAnalyse/AnalyseFehlt.tsx`
- Modify: `frontend/src/features/belege/detail/MehrMenue.tsx:3,19,41,51-62,117`
- Modify: `frontend/src/features/belege/detail/PdfSeite.tsx:25-40`
- Modify: `frontend/src/features/belege/detail/Viewer.tsx` (Kopf und Funktion `Viewer`)
- Test: `frontend/src/features/belege/detail/Viewer.test.tsx`

**Interfaces:**
- Consumes: `diAnalyseDatei(beleg)` (Task 5), `useErneutAuslesen()` (bestehend, `mutateAsync(id)`),
  `aenderungenSpeichern(belegId): Promise<boolean>` (bestehend, `./offeneAenderungen`).
- Produces (Task 8 und 9 nutzen sie):
  - `anzeigebereich.ts`: `ZOOM_MIN = 50`, `ZOOM_MAX = 300`, `ZOOM_SCHRITT = 25`, `BLATT_BREITE = 820`, `knopf`
    (CSS-Klassen), `zoomBegrenzen(zoom: number): number`, `blattBreite(bereich: number, zoom: number): number`,
    `useAnzeigebereich(onZoom: (faktor: number) => void): { ref: (el: HTMLDivElement | null) => void; breite: number }`.
  - `BlattSteuerung.tsx`: `ZoomUndDrehen({ zoom, onZoom: (zoom: number) => void, onDrehen: () => void })`,
    `Seitenwahl({ seite, seiten, onSeite: (seite: number) => void })`.
  - `useAuslesen(belegId: string): { auslesen: () => Promise<void>; laeuft: boolean }`.
  - `AnalyseFehlt({ belegId })`: `role="note"`, `aria-label="Analyse fehlt"`, Knopf „Erneut auslesen“ nur mit
    Schreibrecht.
  - `PdfSeite` bekommt `hoehe?: number` (Platzhalterhöhe) und `drehung?: number` (ohne Angabe die Drehung aus dem
    PDF).

Die Aria-Labels, Texte und Klassen von Zoom, Drehen und Seitenwahl bleiben wörtlich wie im heutigen Viewer, damit
die bestehenden Viewer-Tests unverändert grün bleiben. Alle Befehle dieses Tasks laufen in `frontend/`.

- [ ] **Step 1: Failing Test für die Rechenhilfen**

`src/features/belege/detail/anzeigebereich.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { blattBreite, zoomBegrenzen } from './anzeigebereich'

describe('Anzeigebereich', () => {
  it('begrenzt den Zoom auf 50 bis 300 %', () => {
    expect(zoomBegrenzen(20)).toBe(50)
    expect(zoomBegrenzen(125)).toBe(125)
    expect(zoomBegrenzen(400)).toBe(300)
  })

  it('passt die Blattbreite in den Bereich ein (höchstens 820, mindestens 120 px) und zoomt sie', () => {
    expect(blattBreite(2000, 100)).toBe(820)
    expect(blattBreite(500, 100)).toBe(468)
    expect(blattBreite(500, 150)).toBe(702)
    expect(blattBreite(100, 100)).toBe(120)
  })
})
```

Run: `npx vitest run src/features/belege/detail/anzeigebereich.test.ts`
Expected: FAIL – Modul `./anzeigebereich` fehlt.

- [ ] **Step 2: `anzeigebereich.ts` aus dem Viewer herauslösen**

`src/features/belege/detail/anzeigebereich.ts` (die Konstanten, `knopf` und `useAnzeigebereich` wandern wörtlich
aus `Viewer.tsx` hierher):

```ts
import { useEffect, useEffectEvent, useState } from 'react'

export const ZOOM_MIN = 50
export const ZOOM_MAX = 300
export const ZOOM_SCHRITT = 25
/** Höchstbreite der Seite bei 100 %; sonst füllt sie den Anzeigebereich. */
export const BLATT_BREITE = 820

/** Kleiner Symbolknopf der Blattsteuerung (Zoom, Drehen, Blättern, Öffnen). */
export const knopf =
  'inline-flex size-8 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gedaempft-stark no-underline hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40'

export function zoomBegrenzen(zoom: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom))
}

/** Breite der Seite in px: der Anzeigebereich abzüglich Rand, höchstens `BLATT_BREITE`, mindestens 120, gezoomt. */
export function blattBreite(bereich: number, zoom: number): number {
  return Math.max(120, Math.min(BLATT_BREITE, bereich - 32)) * (zoom / 100)
}

/**
 * Anzeigebereich der Seite: seine Breite (ohne ResizeObserver, z. B. in jsdom, die Blattbreite) und
 * Zoomen mit Umschalt- oder Strg/⌘-Taste + Mausrad, solange der Mauszeiger darüber steht.
 * Als Callback-Ref, damit beides nach dem Umschalten von „Erkannte Felder“ zurück wieder greift.
 * Genutzt vom Panel „Original“ und von der Großansicht „Erkannte Felder auf dem Beleg“.
 */
export function useAnzeigebereich(onZoom: (faktor: number) => void) {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const [breite, setBreite] = useState(BLATT_BREITE)

  useEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return
    const beobachter = new ResizeObserver(([eintrag]) => setBreite(eintrag.contentRect.width))
    beobachter.observe(element)
    return () => beobachter.disconnect()
  }, [element])

  const beiRad = useEffectEvent((e: WheelEvent) => {
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    // Mit Umschalt melden manche Browser das Mausrad als waagerechtes Scrollen (deltaX).
    const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX
    onZoom(Math.exp(-delta * (e.deltaMode === 1 ? 0.05 : 0.0025)))
  })
  useEffect(() => {
    if (!element) return
    const horcher = (e: WheelEvent) => beiRad(e)
    element.addEventListener('wheel', horcher, { passive: false })
    return () => element.removeEventListener('wheel', horcher)
  }, [element])

  return { ref: setElement, breite }
}
```

Run: `npx vitest run src/features/belege/detail/anzeigebereich.test.ts`
Expected: PASS.

- [ ] **Step 3: Failing Viewer-Tests für den Hinweis**

`src/features/belege/detail/Viewer.test.tsx`: Import aus `./testHilfe` um `anfragenMitschneiden` erweitern:

```ts
import { anfragenMitschneiden, b2, kopfGeladen, pdfMock, renderBelegDetail } from './testHilfe'
```

Im `describe('Viewer', …)` nach dem Test „schaltet auf „Erkannte Felder“ mit Quelle und Konfidenz um“:

```tsx
  it('zeigt bei DI-Belegen ohne gespeicherte Analyse den Hinweis mit „Erneut auslesen“', async () => {
    const { anfragen } = anfragenMitschneiden()
    const { nutzer } = renderBelegDetail(`/belege/${belegIds.b6}`)
    await kopfGeladen('Druckerei Weller')
    await nutzer.click(within(viewer()).getByRole('button', { name: 'Erkannte Felder' }))

    const hinweis = within(viewer()).getByRole('note', { name: 'Analyse fehlt' })
    expect(hinweis).toHaveTextContent(
      'Die Antwort von Document Intelligence wurde für diesen Beleg noch nicht gespeichert. Erneut auslesen verbraucht DI-Seiten und ersetzt Kopfdaten und Positionen durch das neue Ergebnis.',
    )
    expect(within(viewer()).getByRole('table', { name: 'Erkannte Felder' })).toBeInTheDocument()

    await nutzer.click(within(hinweis).getByRole('button', { name: 'Erneut auslesen' }))
    expect(await screen.findByText('Beleg wird erneut ausgelesen')).toBeInTheDocument()
    expect((await anfragen()).map((a) => [a.methode, a.pfad])).toEqual([
      ['POST', `/api/belege/${belegIds.b6}/erneut-auslesen`],
    ])
  })

  it.each([
    ['ZUGFeRD-Beleg', belegIds.b3, 'Autohaus Brenner GmbH'],
    ['DI-Beleg mit gespeicherter Analyse', belegIds.b2, 'Bürowelt Krämer KG'],
  ])('zeigt beim %s keinen Hinweis', async (_, id, name) => {
    const { nutzer } = renderBelegDetail(`/belege/${id}`)
    await kopfGeladen(name)
    await nutzer.click(within(viewer()).getByRole('button', { name: 'Erkannte Felder' }))
    expect(within(viewer()).queryByRole('note', { name: 'Analyse fehlt' })).not.toBeInTheDocument()
  })
```

Run: `npx vitest run src/features/belege/detail/Viewer.test.tsx`
Expected: FAIL nur im Test „zeigt bei DI-Belegen ohne gespeicherte Analyse …“ (kein Element mit Rolle `note`); die
beiden `it.each`-Fälle sind Schutztests und bestehen schon.

- [ ] **Step 4: Zoom, Drehen und Seitenwahl als Komponenten**

`src/features/belege/detail/BlattSteuerung.tsx`:

```tsx
import { Icon } from '@/components/Icon'
import { knopf, ZOOM_MAX, ZOOM_MIN, ZOOM_SCHRITT, zoomBegrenzen } from './anzeigebereich'

/** Verkleinern, Zoomstufe, Vergrößern und Drehen – im Panel „Original“ und in der Großansicht. */
export function ZoomUndDrehen({
  zoom,
  onZoom,
  onDrehen,
}: {
  zoom: number
  onZoom: (zoom: number) => void
  onDrehen: () => void
}) {
  return (
    <>
      <button
        type="button"
        className={knopf}
        aria-label="Verkleinern"
        disabled={zoom <= ZOOM_MIN}
        onClick={() => onZoom(zoomBegrenzen(zoom - ZOOM_SCHRITT))}
      >
        <Icon name="zoom_out" />
      </button>
      <span className="min-w-[44px] text-center tabular-nums" aria-label="Zoom">
        {Math.round(zoom)} %
      </span>
      <button
        type="button"
        className={knopf}
        aria-label="Vergrößern"
        disabled={zoom >= ZOOM_MAX}
        onClick={() => onZoom(zoomBegrenzen(zoom + ZOOM_SCHRITT))}
      >
        <Icon name="zoom_in" />
      </button>
      <button type="button" className={knopf} aria-label="Drehen" onClick={onDrehen}>
        <Icon name="rotate_right" />
      </button>
    </>
  )
}

/** „Seite x / y“ mit Blättern, die Knöpfe nur bei mehr als einer Seite. */
export function Seitenwahl({
  seite,
  seiten,
  onSeite,
}: {
  seite: number
  seiten: number
  onSeite: (seite: number) => void
}) {
  return (
    <div className="flex items-center gap-1">
      {seiten > 1 && (
        <button
          type="button"
          className={knopf}
          aria-label="Vorherige Seite"
          disabled={seite <= 1}
          onClick={() => onSeite(seite - 1)}
        >
          <Icon name="chevron_left" />
        </button>
      )}
      <span className="gedaempft text-[13px]">
        Seite {seite} / {seiten}
      </span>
      {seiten > 1 && (
        <button
          type="button"
          className={knopf}
          aria-label="Nächste Seite"
          disabled={seite >= seiten}
          onClick={() => onSeite(seite + 1)}
        >
          <Icon name="chevron_right" />
        </button>
      )}
    </div>
  )
}
```

- [ ] **Step 5: `PdfSeite` mit vorgegebener Höhe und optionaler Drehung**

`src/features/belege/detail/PdfSeite.tsx`, Props und Höhe (Zeilen 25–40) ersetzen:

```tsx
export function PdfSeite({
  url,
  seite,
  breite,
  hoehe: hoeheVorgabe,
  drehung,
  onSeiten,
}: {
  url: string
  seite: number
  breite: number
  /** Höhe des Platzhalters beim Laden; ohne Angabe die eines A4-Blatts. */
  hoehe?: number
  /** Drehung in Grad; ohne Angabe gilt die Drehung aus dem PDF (`/Rotate`). */
  drehung?: number
  onSeiten: (anzahl: number) => void
}) {
  // Platz für das Blatt freihalten, damit die Seite beim Laden nicht springt.
  const hoehe = hoeheVorgabe ?? ((drehung ?? 0) % 180 === 0 ? breite * A4 : breite / A4)
```

Der Rest bleibt; `<Page rotate={drehung} …>` reicht `undefined` durch, dann dreht react-pdf nach dem PDF.

- [ ] **Step 6: „Erneut auslesen“ als Hook**

`src/features/belege/detail/useAuslesen.ts`:

```ts
import { useErneutAuslesen } from '@/api/belege'
import { useToast } from '@/components/toast'
import { aenderungenSpeichern } from './offeneAenderungen'

/**
 * „Erneut auslesen“ für das Menü „Weitere Aktionen“ und den Hinweis „Analyse fehlt“: speichert vorher offene
 * Änderungen im Tab „Daten“; gelingt das nicht, wird nicht ausgelesen.
 */
export function useAuslesen(belegId: string) {
  const toast = useToast()
  const erneutAuslesen = useErneutAuslesen()

  async function auslesen() {
    if (!(await aenderungenSpeichern(belegId))) {
      toast.fehler('Nicht erneut ausgelesen: Änderungen im Tab „Daten“ sind nicht gespeichert')
      return
    }
    try {
      await erneutAuslesen.mutateAsync(belegId)
      toast.info('Beleg wird erneut ausgelesen')
    } catch {
      toast.fehler('Erneut auslesen fehlgeschlagen')
    }
  }

  return { auslesen, laeuft: erneutAuslesen.isPending }
}
```

`src/features/belege/detail/MehrMenue.tsx`:
- Zeile 3: `import { belegDateiUrl } from '@/api/belege'`
- Zeile 19 (`import { aenderungenSpeichern } from './offeneAenderungen'`) ersetzen durch
  `import { useAuslesen } from './useAuslesen'`
- Zeile 41 (`const erneutAuslesen = useErneutAuslesen()`) ersetzen durch
  `const { auslesen, laeuft } = useAuslesen(beleg.id)`
- Die Funktion `async function auslesen() { … }` (Zeilen 51–62) löschen.
- Zeile 117: `disabled={erneutAuslesen.isPending}` → `disabled={laeuft}`

`toast` bleibt, `kopieren` nutzt es weiter.

- [ ] **Step 7: Hinweis „Analyse fehlt“**

`src/features/belege/detail/diAnalyse/AnalyseFehlt.tsx`:

```tsx
import { Icon } from '@/components/Icon'
import { useRolle } from '@/components/shell/useRolle'
import { Button } from '@/components/ui/button'
import { useAuslesen } from '../useAuslesen'

/** Hinweis für DI-Belege ohne gespeicherte Antwort; „Erneut auslesen“ nur mit Schreibrecht. */
export function AnalyseFehlt({ belegId }: { belegId: string }) {
  const { darfBearbeiten } = useRolle()
  const { auslesen, laeuft } = useAuslesen(belegId)
  return (
    <div
      role="note"
      aria-label="Analyse fehlt"
      className="flex flex-none items-start gap-3 rounded-lg bg-blau-flaeche p-3 text-[13px] text-text"
    >
      <Icon name="info" className="text-[18px] text-blau-text" />
      <p className="m-0 flex-1">
        Die Antwort von Document Intelligence wurde für diesen Beleg noch nicht gespeichert. Erneut auslesen verbraucht
        DI-Seiten und ersetzt Kopfdaten und Positionen durch das neue Ergebnis.
      </p>
      {darfBearbeiten && (
        <Button size="klein" disabled={laeuft} onClick={() => void auslesen()}>
          Erneut auslesen
        </Button>
      )}
    </div>
  )
}
```

- [ ] **Step 8: Viewer umbauen**

`src/features/belege/detail/Viewer.tsx`, Kopf der Datei bis einschließlich `quellen` (Zeilen 1–57) ersetzen durch –
`ZOOM_*`, `BLATT_BREITE`, `knopf` und `useAnzeigebereich` stehen jetzt in `anzeigebereich.ts`:

```tsx
import { useState } from 'react'
import { belegDateiUrl, belegVisualisierungUrl } from '@/api/belege'
import type { BelegDetail, ExtraktionsQuelle } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { Seitenpanel } from '@/components/shell/Seitenpanel'
import { formatDatum, formatDatumZeit, formatEuro, formatZahl } from '@/lib/format'
import { blattBreite, knopf, useAnzeigebereich, zoomBegrenzen } from './anzeigebereich'
import { Seitenwahl, ZoomUndDrehen } from './BlattSteuerung'
import { AnalyseFehlt } from './diAnalyse/AnalyseFehlt'
import { diAnalyseDatei, istPdf, istXml, original } from './gemeinsam'
import { PdfSeite } from './PdfSeite'

const quellen: Record<ExtraktionsQuelle, string> = {
  DocumentIntelligence: 'Document Intelligence',
  XRechnung: 'XRechnung',
  ZUGFeRD: 'ZUGFeRD',
  Manuell: 'Manuell',
}
```

`ErkannteFelder`, `BildSeite` und `Fusszeile` bleiben unverändert. Die Funktion `Viewer` (ab dem Doc-Kommentar
„Rechte Spalte „Original““) vollständig ersetzen:

```tsx
/**
 * Rechte Spalte „Original“ – wie die Vorschau der Belegliste ein Panel unter der Kopfleiste bis zum Fensterrand:
 * PDF, Bild oder Visualisierung der E-Rechnung bzw. die erkannten Felder.
 */
export function Viewer({
  beleg,
  offen,
  onSchliessen,
}: {
  beleg: BelegDetail
  offen: boolean
  onSchliessen: () => void
}) {
  const datei = original(beleg)
  const nurXml = istXml(datei)
  const pdf = istPdf(datei)
  const bild = !!datei?.mimeType.startsWith('image/')
  const [modus, setModus] = useState<'original' | 'felder'>('original')
  const [seite, setSeite] = useState(1)
  const [seiten, setSeiten] = useState(Math.max(1, beleg.seitenanzahl))
  const [zoom, setZoom] = useState(100)
  const [drehung, setDrehung] = useState(0)
  const { ref, breite } = useAnzeigebereich((faktor) => setZoom((z) => zoomBegrenzen(z * faktor)))

  const seitenBreite = blattBreite(breite, zoom)
  const blaetterbar = modus === 'original' && (pdf || bild)
  const dateiname = datei?.pfad.split(/[/\\]/).pop()
  // DI-Beleg, dessen Antwort nicht gespeichert ist (ausgelesen, bevor es die Ablage gab).
  const analyseFehlt = beleg.extraktion.quelle === 'DocumentIntelligence' && !diAnalyseDatei(beleg)

  return (
    <Seitenpanel
      spalte
      offen={offen}
      // Laptop-Breiten: Titel nur für Screenreader, sichtbar bleibt der Dateiname.
      titel={<span className="max-2xl:sr-only">Original</span>}
      beschreibung={dateiname}
      onSchliessen={onSchliessen}
      aktionen={
        <div className="flex flex-none items-center text-[13px]">
          {blaetterbar && (
            <ZoomUndDrehen zoom={zoom} onZoom={setZoom} onDrehen={() => setDrehung((d) => (d + 90) % 360)} />
          )}
          {/* Herunterladen steht im Menü „Weitere Aktionen“ des Kopfs. */}
          {datei && (
            <a
              href={nurXml ? belegVisualisierungUrl(beleg.id) : belegDateiUrl(beleg.id, datei.id, true)}
              target="_blank"
              rel="noreferrer"
              className={knopf}
              aria-label="In neuem Tab öffnen"
            >
              <Icon name="open_in_new" />
            </a>
          )}
        </div>
      }
    >
      <section aria-label="Original" className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="segment" role="group" aria-label="Ansicht">
            <button type="button" aria-pressed={modus === 'original'} onClick={() => setModus('original')}>
              {nurXml ? 'Visualisierung' : 'Original (PDF)'}
            </button>
            <button type="button" aria-pressed={modus === 'felder'} onClick={() => setModus('felder')}>
              Erkannte Felder
            </button>
          </div>
          <span className="flex-1" />
          {blaetterbar && <Seitenwahl seite={seite} seiten={pdf ? seiten : 1} onSeite={setSeite} />}
        </div>

        {modus === 'felder' ? (
          <>
            {analyseFehlt && <AnalyseFehlt belegId={beleg.id} />}
            <ErkannteFelder beleg={beleg} />
          </>
        ) : (
          <div
            ref={ref}
            data-testid="anzeigebereich"
            className="min-h-0 flex-1 overflow-auto rounded-lg bg-segment"
            data-drehung={drehung}
          >
            {/* w-max + m-auto: zentriert, solange die Seite passt; gezoomt bleibt sie nach allen Seiten scrollbar. */}
            <div className={`box-border flex p-4 ${nurXml ? 'h-full' : 'min-h-full w-max min-w-full'}`}>
              {!datei ? (
                <p className="gedaempft m-auto text-sm">Kein Original vorhanden.</p>
              ) : nurXml ? (
                <iframe
                  title="Visualisierung der E-Rechnung"
                  src={belegVisualisierungUrl(beleg.id)}
                  sandbox=""
                  className="h-full min-h-[480px] w-full border-0 bg-karte"
                />
              ) : pdf ? (
                <div className="m-auto">
                  <PdfSeite
                    url={belegDateiUrl(beleg.id, datei.id, true)}
                    seite={seite}
                    breite={seitenBreite}
                    drehung={drehung}
                    onSeiten={setSeiten}
                  />
                </div>
              ) : bild ? (
                <BildSeite
                  url={belegDateiUrl(beleg.id, datei.id, true)}
                  alt={`Original ${beleg.rechnungsnummer ?? beleg.titel}`}
                  breite={seitenBreite}
                  drehung={drehung}
                />
              ) : (
                <p className="gedaempft m-auto text-sm">Für dieses Format gibt es keine Vorschau.</p>
              )}
            </div>
          </div>
        )}
        <Fusszeile beleg={beleg} />
      </section>
    </Seitenpanel>
  )
}
```

`BildSeite` behält ihr Prop `breite`; nur der Aufruf übergibt `seitenBreite`.

- [ ] **Step 9: Tests laufen lassen, sie bestehen**

Run: `npx vitest run src/features/belege/detail`
Expected: PASS – darunter die neuen Viewer-Tests, die bestehenden Tests zu Zoom, Mausrad, Drehen und Seitenwahl und
`MehrMenue.test.tsx` („Erneut auslesen“ aus dem Menü).

Run: `npm run typecheck` und `npm run lint`
Expected: beide ohne Fehler.

- [ ] **Step 10: Commit**

```bash
git add frontend/src/features/belege/detail/anzeigebereich.ts frontend/src/features/belege/detail/anzeigebereich.test.ts \
  frontend/src/features/belege/detail/BlattSteuerung.tsx frontend/src/features/belege/detail/useAuslesen.ts \
  frontend/src/features/belege/detail/diAnalyse/AnalyseFehlt.tsx frontend/src/features/belege/detail/MehrMenue.tsx \
  frontend/src/features/belege/detail/PdfSeite.tsx frontend/src/features/belege/detail/Viewer.tsx \
  frontend/src/features/belege/detail/Viewer.test.tsx
git commit -m "DI-Kacheln: Hinweis bei fehlender Analyse, Blattsteuerung und Erneut auslesen geteilt

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Kachel-Logik (`kacheln.ts`)

**Files:**
- Create: `frontend/src/features/belege/detail/diAnalyse/kacheln.ts`
- Test: `frontend/src/features/belege/detail/diAnalyse/kacheln.test.ts`

**Interfaces:**
- Consumes: Typen `DiAnalyse`, `DiBereich`, `DiFeld`, `DiPunkt` (Task 5), `b2Analyse` (Task 5, nur im Test).
- Produces (Task 8 und 9 nutzen sie):
  - `type Reiter = 'felder' | 'tabellen' | 'text'`
  - `PALETTE = ['blau', 'petrol', 'gruen', 'lila', 'rot', 'orange'] as const`, `type Farbe = (typeof PALETTE)[number] | 'grau'`
  - `type KachelArt = 'feld' | 'tabelle' | 'zelle' | 'kopfzelle' | 'zeile'`
  - `type Kachel = { schluessel: string; punkte: DiPunkt[]; farbe: Farbe; art: KachelArt; gewaehlt: boolean }`
  - Schlüssel: `feldSchluessel(pfad)` = `feld:<pfad>`, `tabellenSchluessel(t)` = `tabelle:<t>`,
    `zellenSchluessel(t, z)` = `zelle:<t>:<z>` (`z` = Index in `tabelle.zellen`), `zeilenSchluessel(i)` = `zeile:<i>`
  - `farbe(name): Farbe`, `feldFarbe(feld): Farbe`, `vorfahren(pfad): string[]`,
    `feldFinden(felder, pfad): DiFeld | undefined`, `tabelleGewaehlt(t, auswahl): boolean`
  - `kacheln(analyse, reiter, seite, auswahl: string | null): Kachel[]` – Reihenfolge: Eltern vor Kindern, Tabelle
    vor ihren Zellen (kleinere Kacheln liegen oben und bleiben klickbar)
  - `deckkraft(kachel, ueber: boolean): number`
  - `seiteVon(analyse, schluessel): number | null`
  - `felderFiltern(felder, suche): DiFeld[]`, `kurzwert(feld): string`, `ohnePosition(feld): boolean`

Die Farbe kommt aus FNV-1a über den DI-Namen. Mit dem einfachen `h * 31`-Hash fielen `InvoiceDate`, `TotalTax` und
`InvoiceTotal` alle auf denselben Ton; mit FNV-1a liegen die drei Summen auf drei Tönen.

- [ ] **Step 1: Failing Tests schreiben**

`src/features/belege/detail/diAnalyse/kacheln.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { DiFeld } from '@/api/typen'
import { b2Analyse } from '@/mocks/fixtures/diAnalysen'
import {
  deckkraft,
  farbe,
  feldFarbe,
  feldFinden,
  felderFiltern,
  type Kachel,
  type KachelArt,
  kacheln,
  kurzwert,
  ohnePosition,
  PALETTE,
  seiteVon,
  vorfahren,
} from './kacheln'

const schluessel = (liste: Kachel[]) => liste.map((k) => k.schluessel)
const flach = (felder: DiFeld[]): string[] => felder.flatMap((f) => [`feld:${f.pfad}`, ...flach(f.kinder)])
const feld = (pfad: string) => feldFinden(b2Analyse.felder, pfad)!

describe('Farben', () => {
  it('wählt den Ton stabil über den DI-Namen', () => {
    expect(farbe('InvoiceTotal')).toBe('rot')
    expect(farbe('SubTotal')).toBe('lila')
    expect(farbe('TotalTax')).toBe('blau')
    for (const name of ['InvoiceId', 'VendorName', 'Items']) expect(PALETTE).toContain(farbe(name))
  })

  it('gibt Listeneinträgen die Farbe der Liste, Unterfeldern ihre eigene', () => {
    expect(feldFarbe(feld('Items[1]'))).toBe(farbe('Items'))
    expect(feldFarbe(feld('Items[1].Description'))).toBe(farbe('Description'))
  })
})

describe('Pfade', () => {
  it('liefert die Vorfahren von außen nach innen', () => {
    expect(vorfahren('Items[1].Amount')).toEqual(['Items', 'Items[1]'])
    expect(vorfahren('InvoiceId')).toEqual([])
  })
})

describe('Kacheln', () => {
  it('zeichnet Felder mit Bereich, Listen über ihre Einträge', () => {
    const liste = kacheln(b2Analyse, 'felder', 1, null)
    expect(schluessel(liste)).toEqual([
      'feld:InvoiceId',
      'feld:InvoiceDate',
      'feld:SubTotal',
      'feld:TotalTax',
      'feld:InvoiceTotal',
      'feld:Items[0]',
      'feld:Items[1]',
      'feld:VendorName',
      'feld:VendorAddress',
      'feld:CustomerId',
    ])
    expect(liste[0]).toEqual({
      schluessel: 'feld:InvoiceId',
      punkte: [
        { x: 0.62, y: 0.18 },
        { x: 0.82, y: 0.18 },
        { x: 0.82, y: 0.2 },
        { x: 0.62, y: 0.2 },
      ],
      farbe: farbe('InvoiceId'),
      art: 'feld',
      gewaehlt: false,
    })
    expect(kacheln(b2Analyse, 'felder', 2, null)).toEqual([])
  })

  it('zeigt die Unterfelder des gewählten Eintrags und markiert die Auswahl', () => {
    const eintrag = kacheln(b2Analyse, 'felder', 1, 'feld:Items[1]')
    expect(schluessel(eintrag).filter((s) => s.startsWith('feld:Items'))).toEqual([
      'feld:Items[0]',
      'feld:Items[1]',
      'feld:Items[1].Amount',
      'feld:Items[1].Description',
      'feld:Items[1].Quantity',
      'feld:Items[1].UnitPrice',
    ])
    expect(schluessel(eintrag.filter((k) => k.gewaehlt))).toEqual(['feld:Items[1]'])

    const unterfeld = kacheln(b2Analyse, 'felder', 1, 'feld:Items[1].Amount')
    expect(schluessel(unterfeld)).toContain('feld:Items[1].UnitPrice')
    expect(schluessel(unterfeld.filter((k) => k.gewaehlt))).toEqual(['feld:Items[1].Amount'])
  })

  it('zeichnet nur die Bereiche der angezeigten Seite', () => {
    const vorlage = feld('CustomerId')
    const rueckseite: DiFeld = {
      ...vorlage,
      name: 'Rueckseite',
      pfad: 'Rueckseite',
      bereiche: [{ seite: 2, polygon: vorlage.bereiche[0].polygon }],
    }
    const analyse = { ...b2Analyse, felder: [...b2Analyse.felder, rueckseite] }
    expect(schluessel(kacheln(analyse, 'felder', 2, null))).toEqual(['feld:Rueckseite'])
    expect(seiteVon(analyse, 'feld:Rueckseite')).toBe(2)
  })

  it('zeichnet Tabellen mit Zellraster und hebt die gewählte Zelle samt Tabelle hervor', () => {
    const liste = kacheln(b2Analyse, 'tabellen', 1, 'zelle:0:5')
    expect(liste).toHaveLength(13)
    expect(liste[0]).toMatchObject({ schluessel: 'tabelle:0', art: 'tabelle', farbe: 'blau', gewaehlt: true })
    expect(schluessel(liste.filter((k) => k.art === 'kopfzelle'))).toEqual([
      'zelle:0:0',
      'zelle:0:1',
      'zelle:0:2',
      'zelle:0:3',
    ])
    expect(liste.find((k) => k.schluessel === 'zelle:0:5')).toMatchObject({ art: 'zelle', gewaehlt: true })
    expect(liste.find((k) => k.schluessel === 'zelle:0:4')?.gewaehlt).toBe(false)
  })

  it('zeichnet Textzeilen grau', () => {
    expect(kacheln(b2Analyse, 'text', 1, 'zeile:1').map((k) => [k.schluessel, k.farbe, k.art, k.gewaehlt])).toEqual([
      ['zeile:0', 'grau', 'zeile', false],
      ['zeile:1', 'grau', 'zeile', true],
    ])
  })

  it('füllt gewählte und überfahrene Kacheln kräftiger', () => {
    const k = (art: KachelArt, gewaehlt: boolean): Kachel => ({
      schluessel: 'x',
      punkte: [],
      farbe: 'blau',
      art,
      gewaehlt,
    })
    expect(deckkraft(k('feld', false), false)).toBe(0.18)
    expect(deckkraft(k('feld', false), true)).toBe(0.3)
    expect(deckkraft(k('feld', true), false)).toBe(0.38)
    expect(deckkraft(k('feld', true), true)).toBe(0.5)
    expect(deckkraft(k('zelle', false), false)).toBe(0)
    expect(deckkraft(k('kopfzelle', false), false)).toBe(0.14)
    expect(deckkraft(k('tabelle', true), false)).toBe(0.1)
  })
})

describe('Auswahl und Liste', () => {
  it('findet die Seite eines Elements', () => {
    expect(seiteVon(b2Analyse, 'feld:InvoiceId')).toBe(1)
    expect(seiteVon(b2Analyse, 'feld:Items')).toBe(1)
    expect(seiteVon(b2Analyse, 'feld:PurchaseOrder')).toBeNull()
    expect(seiteVon(b2Analyse, 'tabelle:0')).toBe(1)
    expect(seiteVon(b2Analyse, 'zelle:0:5')).toBe(1)
    expect(seiteVon(b2Analyse, 'zeile:1')).toBe(1)
    expect(seiteVon(b2Analyse, 'feld:Gibtsnicht')).toBeNull()
  })

  it('filtert Felder nach Name, Pfad, Text, Wert und „verwendet für“ und behält die Vorfahren', () => {
    expect(flach(felderFiltern(b2Analyse.felder, 'Rechnungsnummer'))).toEqual(['feld:InvoiceId'])
    expect(flach(felderFiltern(b2Analyse.felder, 'toner'))).toEqual([
      'feld:Items',
      'feld:Items[1]',
      'feld:Items[1].Amount',
      'feld:Items[1].Description',
      'feld:Items[1].Quantity',
      'feld:Items[1].UnitPrice',
    ])
    expect(felderFiltern(b2Analyse.felder, '  ')).toBe(b2Analyse.felder)
  })

  it('kürzt Werte für die Liste', () => {
    expect(kurzwert(feld('Items'))).toBe('2 Einträge')
    expect(kurzwert(feld('Items[1]'))).toBe('Toner schwarz TN-2420 1 97,35 97,35')
    expect(kurzwert({ ...feld('Items[1]'), text: null })).toBe('4 Felder')
    expect(kurzwert(feld('InvoiceTotal'))).toBe('264.00 EUR')
    expect(kurzwert({ ...feld('CustomerId'), wert: null, text: null })).toBe('—')
  })

  it('erkennt Felder ohne Position', () => {
    expect(ohnePosition(feld('PurchaseOrder'))).toBe(true)
    expect(ohnePosition(feld('Items'))).toBe(false)
    expect(ohnePosition(feld('InvoiceId'))).toBe(false)
  })
})
```

- [ ] **Step 2: Tests laufen lassen, sie schlagen fehl**

Run (in `frontend/`): `npx vitest run src/features/belege/detail/diAnalyse/kacheln.test.ts`
Expected: FAIL – Modul `./kacheln` fehlt.

- [ ] **Step 3: `kacheln.ts` schreiben**

`src/features/belege/detail/diAnalyse/kacheln.ts`:

```ts
import type { DiAnalyse, DiBereich, DiFeld, DiPunkt } from '@/api/typen'

/** Reiter der Großansicht; jeder zeichnet seine eigene Ebene. */
export type Reiter = 'felder' | 'tabellen' | 'text'

/** Kachelfarben als Töne der Design-Tokens (`var(--color-<ton>-text)`); `grau` nur für Textzeilen. */
export const PALETTE = ['blau', 'petrol', 'gruen', 'lila', 'rot', 'orange'] as const

export type Farbe = (typeof PALETTE)[number] | 'grau'

export type KachelArt = 'feld' | 'tabelle' | 'zelle' | 'kopfzelle' | 'zeile'

/** Ein Polygon der Kachelebene. `schluessel` verbindet Kachel, Listeneintrag und Auswahl. */
export type Kachel = { schluessel: string; punkte: DiPunkt[]; farbe: Farbe; art: KachelArt; gewaehlt: boolean }

export const feldSchluessel = (pfad: string) => `feld:${pfad}`
export const tabellenSchluessel = (t: number) => `tabelle:${t}`
export const zellenSchluessel = (t: number, z: number) => `zelle:${t}:${z}`
export const zeilenSchluessel = (i: number) => `zeile:${i}`

/** Ton je DI-Name (FNV-1a), stabil über alle Belege: `InvoiceTotal` hat immer dieselbe Farbe. */
export function farbe(name: string): Farbe {
  let h = 0x811c9dc5
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return PALETTE[h % PALETTE.length]
}

/** Einträge einer Liste (`[0]`, `[1]`) tragen die Farbe der Liste, alle anderen Felder die ihres Namens. */
export function feldFarbe(feld: DiFeld): Farbe {
  if (!feld.name.startsWith('[')) return farbe(feld.name)
  const liste = feld.pfad.slice(0, feld.pfad.lastIndexOf('['))
  return farbe(liste.slice(liste.lastIndexOf('.') + 1))
}

/** Pfade der Vorfahren, von außen nach innen: `Items[0].Amount` → `Items`, `Items[0]`. */
export function vorfahren(pfad: string): string[] {
  return [...pfad.matchAll(/[.[]/g)].map((treffer) => pfad.slice(0, treffer.index))
}

/** Feld zum Pfad im ganzen Baum. */
export function feldFinden(felder: DiFeld[], pfad: string): DiFeld | undefined {
  for (const feld of felder) {
    if (feld.pfad === pfad) return feld
    const treffer = feldFinden(feld.kinder, pfad)
    if (treffer) return treffer
  }
  return undefined
}

/** Ob die Tabelle `t` oder eine ihrer Zellen gewählt ist. */
export function tabelleGewaehlt(t: number, auswahl: string | null): boolean {
  return auswahl === tabellenSchluessel(t) || (auswahl?.startsWith(`zelle:${t}:`) ?? false)
}

/** Polygone der Bereiche auf `seite`; weniger als drei Punkte ergeben keine Fläche. */
function aufSeite(bereiche: DiBereich[], seite: number): DiPunkt[][] {
  return bereiche.filter((b) => b.seite === seite && b.polygon.length >= 3).map((b) => b.polygon)
}

/**
 * Kacheln des Reiters auf der Seite `seite`.
 * - Felder: jedes Feld mit eigenem Bereich. Ein Feld ohne Bereich (Liste) zeigt seine Einträge; die Unterfelder
 *   eines Felds erscheinen, wenn es selbst oder eines seiner Unterfelder gewählt ist.
 * - Tabellen: Umriss je Tabelle (Ton nach Index), Zellen als Raster, Kopfzellen als `kopfzelle`.
 * - Text: jede Zeile grau.
 * Reihenfolge: Eltern vor Kindern, Tabelle vor ihren Zellen – kleinere Kacheln liegen oben und bleiben klickbar.
 */
export function kacheln(analyse: DiAnalyse, reiter: Reiter, seite: number, auswahl: string | null): Kachel[] {
  const liste: Kachel[] = []
  if (reiter === 'felder') {
    const gewaehlterPfad = auswahl?.startsWith('feld:') ? auswahl.slice('feld:'.length) : null
    const offen = new Set(gewaehlterPfad ? [gewaehlterPfad, ...vorfahren(gewaehlterPfad)] : [])
    const besuchen = (feld: DiFeld) => {
      const schluessel = feldSchluessel(feld.pfad)
      for (const punkte of aufSeite(feld.bereiche, seite)) {
        liste.push({ schluessel, punkte, farbe: feldFarbe(feld), art: 'feld', gewaehlt: schluessel === auswahl })
      }
      if (feld.bereiche.length === 0 || offen.has(feld.pfad)) feld.kinder.forEach(besuchen)
    }
    analyse.felder.forEach(besuchen)
  } else if (reiter === 'tabellen') {
    analyse.tabellen.forEach((tabelle, t) => {
      const ton = PALETTE[t % PALETTE.length]
      for (const punkte of aufSeite(tabelle.bereiche, seite)) {
        liste.push({
          schluessel: tabellenSchluessel(t),
          punkte,
          farbe: ton,
          art: 'tabelle',
          gewaehlt: tabelleGewaehlt(t, auswahl),
        })
      }
      tabelle.zellen.forEach((zelle, z) => {
        const schluessel = zellenSchluessel(t, z)
        const art = zelle.art === 'columnHeader' || zelle.art === 'rowHeader' ? 'kopfzelle' : 'zelle'
        for (const punkte of aufSeite(zelle.bereiche, seite)) {
          liste.push({ schluessel, punkte, farbe: ton, art, gewaehlt: schluessel === auswahl })
        }
      })
    })
  } else {
    analyse.zeilen.forEach((zeile, i) => {
      if (zeile.seite !== seite || zeile.polygon.length < 3) return
      const schluessel = zeilenSchluessel(i)
      liste.push({ schluessel, punkte: zeile.polygon, farbe: 'grau', art: 'zeile', gewaehlt: schluessel === auswahl })
    })
  }
  return liste
}

const GRUND: Record<KachelArt, number> = { feld: 0.18, tabelle: 0.04, zelle: 0, kopfzelle: 0.14, zeile: 0.1 }
const GEWAEHLT: Record<KachelArt, number> = { feld: 0.38, tabelle: 0.1, zelle: 0.38, kopfzelle: 0.38, zeile: 0.38 }

/** Deckkraft der Füllung: gewählt kräftiger, unter dem Mauszeiger um 0,12 kräftiger. */
export function deckkraft(kachel: Kachel, ueber: boolean): number {
  const grund = kachel.gewaehlt ? GEWAEHLT[kachel.art] : GRUND[kachel.art]
  return Math.round((grund + (ueber ? 0.12 : 0)) * 100) / 100
}

function feldSeite(feld: DiFeld): number | null {
  if (feld.bereiche.length > 0) return feld.bereiche[0].seite
  for (const kind of feld.kinder) {
    const seite = feldSeite(kind)
    if (seite !== null) return seite
  }
  return null
}

/** Seite des ersten Bereichs; ein Feld ohne eigenen Bereich nimmt die seines ersten Unterfelds mit Bereich. */
export function seiteVon(analyse: DiAnalyse, schluessel: string): number | null {
  if (schluessel.startsWith('feld:')) {
    const feld = feldFinden(analyse.felder, schluessel.slice('feld:'.length))
    return feld ? feldSeite(feld) : null
  }
  const [art, a, b] = schluessel.split(':')
  const tabelle = analyse.tabellen[Number(a)]
  if (art === 'tabelle') return tabelle?.bereiche[0]?.seite ?? null
  if (art === 'zelle') return tabelle?.zellen[Number(b)]?.bereiche[0]?.seite ?? null
  if (art === 'zeile') return analyse.zeilen[Number(a)]?.seite ?? null
  return null
}

/**
 * Felder, deren Name, Pfad, Text, Wert oder „verwendet für“ die Suche enthält (ohne Groß-/Kleinschreibung), samt
 * ihren Vorfahren. Ein Treffer behält alle seine Unterfelder. Leere Suche: alle Felder unverändert.
 */
export function felderFiltern(felder: DiFeld[], suche: string): DiFeld[] {
  const s = suche.trim().toLocaleLowerCase('de')
  if (!s) return felder
  const passt = (feld: DiFeld) =>
    [feld.name, feld.pfad, feld.text, feld.wert, feld.verwendetFuer].some((w) => w?.toLocaleLowerCase('de').includes(s))
  return felder.flatMap((feld) => {
    if (passt(feld)) return [feld]
    const kinder = felderFiltern(feld.kinder, s)
    return kinder.length > 0 ? [{ ...feld, kinder }] : []
  })
}

/** Kurzwert in der Liste: Anzahl bei Listen, erkannter Text bei Einträgen, sonst Wert oder Text. */
export function kurzwert(feld: DiFeld): string {
  const anzahl = feld.kinder.length
  if (feld.typ === 'list') return anzahl === 1 ? '1 Eintrag' : `${anzahl} Einträge`
  if (feld.typ === 'dictionary') return feld.text ?? (anzahl === 1 ? '1 Feld' : `${anzahl} Felder`)
  return feld.wert ?? feld.text ?? '—'
}

/** Weder das Feld noch eines seiner Unterfelder hat einen Bereich – es gibt keine Kachel dafür. */
export function ohnePosition(feld: DiFeld): boolean {
  return feld.bereiche.length === 0 && feld.kinder.every(ohnePosition)
}
```

- [ ] **Step 4: Tests laufen lassen, sie bestehen**

Run (in `frontend/`): `npx vitest run src/features/belege/detail/diAnalyse/kacheln.test.ts`
Expected: PASS (13 Tests).

Run: `npm run typecheck` und `npm run lint`
Expected: beide ohne Fehler. Meldet Prettier Formatierung, `npx prettier --write` auf die beiden Dateien anwenden.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/features/belege/detail/diAnalyse/kacheln.ts frontend/src/features/belege/detail/diAnalyse/kacheln.test.ts
git commit -m "DI-Kacheln: Kacheln, Farben, Filter und Auswahl als reine Logik

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Kachelebene und Blatt (`KachelEbene.tsx`, `DiBlatt.tsx`)

**Files:**
- Create: `frontend/src/features/belege/detail/diAnalyse/KachelEbene.tsx`, `KachelEbene.test.tsx`
- Create: `frontend/src/features/belege/detail/diAnalyse/DiBlatt.tsx`, `DiBlatt.test.tsx`

**Interfaces:**
- Consumes: `Kachel`, `deckkraft` (Task 7); `PdfSeite` mit `hoehe` und ohne `drehung` (Task 6); `reactPdfMock`
  (bestehend, `../testHilfe`: die gemockte Seite trägt `data-seite`, `data-breite` und `data-drehung={rotate}` –
  ohne `rotate` fehlt das Attribut).
- Produces (Task 9 nutzt sie):
  - `KachelEbene({ kacheln: Kachel[]; ueber: string | null; onWaehlen: (schluessel: string) => void; onUeber:
    (schluessel: string | null) => void })` – `<svg data-testid="kachel-ebene">`, je Kachel ein `<polygon
    data-kachel="<schluessel>">` mit `data-gewaehlt` bzw. `data-ueber` (`"true"` oder fehlt), obenauf
    `<g pointer-events="none">` mit dem Umriss (`data-umriss`) der gewählten Kacheln.
  - `DiBlatt({ url, pdf, alt, seite, verhaeltnis, breite, drehung, onSeiten, children })` – `verhaeltnis` = Höhe
    : Breite der Seite (aus `DiSeite`), `breite` = sichtbare Breite in px. Außen `data-testid="di-blatt"` mit dem
    gedrehten Platzbedarf, innen `data-testid="di-blatt-inhalt"` (Seite + `children`) per CSS gedreht.

Warum gemeinsam gedreht: react-pdf dreht mit `rotate` nur das Canvas. Die SVG-Ebene liegt im selben, per
`transform` gedrehten Container wie die ungedrehte Seite und bleibt so deckungsgleich. `PdfSeite` bekommt deshalb
kein `drehung`; ein `/Rotate` im PDF wendet react-pdf selbst an, und DI misst die Seite in derselben Lage.

Alle Befehle dieses Tasks laufen in `frontend/`.

- [ ] **Step 1: Failing Tests schreiben**

`src/features/belege/detail/diAnalyse/KachelEbene.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Kachel, KachelArt } from './kacheln'
import { KachelEbene } from './KachelEbene'

function kachel(schluessel: string, gewaehlt = false, art: KachelArt = 'feld'): Kachel {
  return {
    schluessel,
    art,
    gewaehlt,
    farbe: 'rot',
    punkte: [
      { x: 0.62, y: 0.18 },
      { x: 0.82, y: 0.18 },
      { x: 0.82, y: 0.2 },
      { x: 0.62, y: 0.2 },
    ],
  }
}

const ebene = () => screen.getByTestId('kachel-ebene')
const polygon = (schluessel: string) => ebene().querySelector(`[data-kachel="${schluessel}"]`)!

describe('KachelEbene', () => {
  it('zeichnet normierte Polygone im Raum 0..1 über das ganze Blatt', () => {
    render(<KachelEbene kacheln={[kachel('feld:InvoiceId')]} ueber={null} onWaehlen={vi.fn()} onUeber={vi.fn()} />)
    expect(ebene()).toHaveAttribute('viewBox', '0 0 1 1')
    expect(ebene()).toHaveAttribute('preserveAspectRatio', 'none')
    expect(ebene()).toHaveAttribute('aria-hidden', 'true')
    expect(ebene()).toHaveClass('absolute', 'inset-0', 'size-full')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('points', '0.62,0.18 0.82,0.18 0.82,0.2 0.62,0.2')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('fill', 'var(--color-rot-text)')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('stroke', 'var(--color-rot-text)')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('fill-opacity', '0.18')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('stroke-width', '1.5')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('vector-effect', 'non-scaling-stroke')
    expect(polygon('feld:InvoiceId')).not.toHaveAttribute('data-gewaehlt')
  })

  it('hebt Auswahl und Mauszeiger hervor und zieht den Umriss der Auswahl obenauf', () => {
    render(
      <KachelEbene
        kacheln={[kachel('feld:Items[1]', true), kachel('feld:Items[1].Amount')]}
        ueber="feld:Items[1].Amount"
        onWaehlen={vi.fn()}
        onUeber={vi.fn()}
      />,
    )
    expect(polygon('feld:Items[1]')).toHaveAttribute('data-gewaehlt', 'true')
    expect(polygon('feld:Items[1]')).toHaveAttribute('fill-opacity', '0.38')
    expect(polygon('feld:Items[1]')).toHaveAttribute('stroke-width', '2.5')
    expect(polygon('feld:Items[1].Amount')).toHaveAttribute('data-ueber', 'true')
    expect(polygon('feld:Items[1].Amount')).toHaveAttribute('fill-opacity', '0.3')

    const umrisse = ebene().querySelectorAll('[data-umriss]')
    expect([...umrisse].map((u) => u.getAttribute('data-umriss'))).toEqual(['feld:Items[1]'])
    expect(umrisse[0]).toHaveAttribute('fill', 'none')
    expect(umrisse[0].parentElement).toHaveAttribute('pointer-events', 'none')
    expect(ebene().lastElementChild).toBe(umrisse[0].parentElement)
  })

  it('meldet Klick und Mauszeiger mit dem Schlüssel der Kachel', async () => {
    const nutzer = userEvent.setup()
    const onWaehlen = vi.fn()
    const onUeber = vi.fn()
    render(
      <KachelEbene
        kacheln={[kachel('zelle:0:5', false, 'zelle')]}
        ueber={null}
        onWaehlen={onWaehlen}
        onUeber={onUeber}
      />,
    )
    expect(polygon('zelle:0:5')).toHaveAttribute('stroke-width', '0.5')

    await nutzer.hover(polygon('zelle:0:5'))
    expect(onUeber).toHaveBeenLastCalledWith('zelle:0:5')
    await nutzer.click(polygon('zelle:0:5'))
    expect(onWaehlen).toHaveBeenCalledExactlyOnceWith('zelle:0:5')
    await nutzer.unhover(ebene())
    expect(onUeber).toHaveBeenLastCalledWith(null)
  })
})
```

`src/features/belege/detail/diAnalyse/DiBlatt.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DiBlatt } from './DiBlatt'

vi.mock('react-pdf', () => import('../testHilfe').then((m) => m.reactPdfMock))

const grundwerte = {
  url: '/api/belege/b/dateien/d?inline=true',
  pdf: true,
  alt: 'Original 2026-48817',
  seite: 1,
  verhaeltnis: 1.5,
  breite: 400,
  onSeiten: vi.fn(),
}

const px = (el: HTMLElement, eigenschaft: 'width' | 'height') => parseFloat(el.style[eigenschaft])

describe('DiBlatt', () => {
  it('legt Seite und Ebene im Seitenverhältnis der Analyse übereinander', () => {
    render(
      <DiBlatt {...grundwerte} drehung={0}>
        <svg data-testid="ebene" />
      </DiBlatt>,
    )
    expect(px(screen.getByTestId('di-blatt'), 'width')).toBe(400)
    expect(px(screen.getByTestId('di-blatt'), 'height')).toBe(600)
    const inhalt = screen.getByTestId('di-blatt-inhalt')
    expect(px(inhalt, 'width')).toBe(400)
    expect(px(inhalt, 'height')).toBe(600)
    expect(inhalt.style.transform).toBe('translate(-50%, -50%) rotate(0deg)')
    expect(inhalt).toContainElement(screen.getByTestId('ebene'))
    expect(inhalt).toContainElement(screen.getByTestId('pdf-seite'))
    expect(screen.getByTestId('pdf-seite')).toHaveAttribute('data-breite', '400')
  })

  it('dreht Seite und Ebene gemeinsam per CSS und belegt den gedrehten Platz', () => {
    render(
      <DiBlatt {...grundwerte} drehung={90}>
        <svg data-testid="ebene" />
      </DiBlatt>,
    )
    expect(px(screen.getByTestId('di-blatt'), 'width')).toBe(400)
    expect(px(screen.getByTestId('di-blatt'), 'height')).toBeCloseTo(266.67, 1)
    const inhalt = screen.getByTestId('di-blatt-inhalt')
    expect(px(inhalt, 'width')).toBeCloseTo(266.67, 1)
    expect(px(inhalt, 'height')).toBeCloseTo(400, 5)
    expect(inhalt.style.transform).toBe('translate(-50%, -50%) rotate(90deg)')
    expect(inhalt).toHaveAttribute('data-drehung', '90')
    // Gedreht wird nur der Container; react-pdf bekommt keine Drehung.
    expect(screen.getByTestId('pdf-seite')).not.toHaveAttribute('data-drehung')
  })

  it('streckt ein Bild auf die Blattgröße', () => {
    render(<DiBlatt {...grundwerte} pdf={false} url="/foto.jpg" drehung={0} />)
    const bild = screen.getByRole('img', { name: 'Original 2026-48817' })
    expect(bild).toHaveAttribute('src', '/foto.jpg')
    expect(bild).toHaveClass('size-full')
    expect(screen.queryByTestId('pdf-seite')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Tests laufen lassen, sie schlagen fehl**

Run: `npx vitest run src/features/belege/detail/diAnalyse/KachelEbene.test.tsx src/features/belege/detail/diAnalyse/DiBlatt.test.tsx`
Expected: FAIL – Module `./KachelEbene` und `./DiBlatt` fehlen.

- [ ] **Step 3: `KachelEbene.tsx` schreiben**

`src/features/belege/detail/diAnalyse/KachelEbene.tsx`:

```tsx
import { deckkraft, type Kachel } from './kacheln'

/** Punkte im Raum 0..1 als SVG-`points`. */
function punkte(kachel: Kachel): string {
  return kachel.punkte.map((p) => `${p.x},${p.y}`).join(' ')
}

/** Randstärke in px (`vector-effect: non-scaling-stroke`): Zellen als feines Raster, die Auswahl kräftig. */
function strich(kachel: Kachel): number {
  if (kachel.gewaehlt) return 2.5
  return kachel.art === 'zelle' ? 0.5 : 1.5
}

/** Schlüssel der Kachel unter dem Ereignis (Delegation über `data-kachel`); `null` neben den Kacheln. */
function kachelVon(ziel: EventTarget): string | null {
  return ziel instanceof Element ? (ziel.closest('[data-kachel]')?.getAttribute('data-kachel') ?? null) : null
}

/**
 * Kacheln über dem Blatt: eine SVG-Ebene im Raum 0..1, die sich mit `preserveAspectRatio="none"` auf die Seite
 * streckt. Nur für die Maus (`aria-hidden`); Tastatur und Screenreader wählen über die Liste.
 * Die gewählten Kacheln bekommen obenauf einen zweiten Umriss ohne Mausereignisse: Die Auswahl bleibt sichtbar,
 * auch wenn Unterfelder oder Zellen über ihr liegen, und diese bleiben klickbar.
 */
export function KachelEbene({
  kacheln,
  ueber,
  onWaehlen,
  onUeber,
}: {
  kacheln: Kachel[]
  ueber: string | null
  onWaehlen: (schluessel: string) => void
  onUeber: (schluessel: string | null) => void
}) {
  return (
    <svg
      data-testid="kachel-ebene"
      aria-hidden
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
      onClick={(e) => {
        const schluessel = kachelVon(e.target)
        if (schluessel) onWaehlen(schluessel)
      }}
      onMouseOver={(e) => onUeber(kachelVon(e.target))}
      onMouseLeave={() => onUeber(null)}
    >
      {kacheln.map((kachel, i) => (
        <polygon
          // Ein Feld kann mehrere Bereiche auf derselben Seite haben.
          key={`${kachel.schluessel}#${i}`}
          data-kachel={kachel.schluessel}
          data-gewaehlt={kachel.gewaehlt || undefined}
          data-ueber={kachel.schluessel === ueber || undefined}
          points={punkte(kachel)}
          fill={`var(--color-${kachel.farbe}-text)`}
          fillOpacity={deckkraft(kachel, kachel.schluessel === ueber)}
          stroke={`var(--color-${kachel.farbe}-text)`}
          strokeWidth={strich(kachel)}
          vectorEffect="non-scaling-stroke"
          className="cursor-pointer"
        />
      ))}
      <g pointerEvents="none">
        {kacheln
          .filter((kachel) => kachel.gewaehlt)
          .map((kachel, i) => (
            <polygon
              key={`${kachel.schluessel}#${i}`}
              data-umriss={kachel.schluessel}
              points={punkte(kachel)}
              fill="none"
              stroke={`var(--color-${kachel.farbe}-text)`}
              strokeWidth={2.5}
              vectorEffect="non-scaling-stroke"
            />
          ))}
      </g>
    </svg>
  )
}
```

`jsx-a11y` prüft `<svg>` nicht (kein HTML-Element in `aria-query`); die Klicks auf die Ebene brauchen deshalb keine
Tastatur-Entsprechung im Lint, die Liste in Task 9 liefert sie.

- [ ] **Step 4: `DiBlatt.tsx` schreiben**

`src/features/belege/detail/diAnalyse/DiBlatt.tsx`:

```tsx
import { useState, type ReactNode } from 'react'
import { PdfSeite } from '../PdfSeite'

/**
 * Eine Seite des Originals mit der Kachelebene (`children`) darüber, beide im selben Container.
 * `verhaeltnis` ist Höhe : Breite der Seite laut Analyse, `breite` die sichtbare Breite in px.
 * Gedreht wird der Container per CSS, nicht die Seite: So bleiben Seite und Kacheln deckungsgleich.
 * Gedreht belegt das Blatt den gedrehten Platz, statt über den Rand zu laufen.
 */
export function DiBlatt({
  url,
  pdf,
  alt,
  seite,
  verhaeltnis,
  breite,
  drehung,
  onSeiten,
  children,
}: {
  url: string
  pdf: boolean
  alt: string
  seite: number
  verhaeltnis: number
  breite: number
  drehung: number
  onSeiten: (anzahl: number) => void
  children?: ReactNode
}) {
  const [bildFehler, setBildFehler] = useState(false)
  const quer = drehung % 180 !== 0
  // Quer liegt die Seitenhöhe waagerecht und füllt die Breite.
  const seitenBreite = quer ? breite / verhaeltnis : breite
  const seitenHoehe = seitenBreite * verhaeltnis

  return (
    <div
      data-testid="di-blatt"
      className="relative m-auto flex-none"
      style={{ width: breite, height: quer ? seitenBreite : seitenHoehe }}
    >
      <div
        data-testid="di-blatt-inhalt"
        data-drehung={drehung}
        className="absolute top-1/2 left-1/2 bg-karte shadow-blatt"
        style={{
          width: seitenBreite,
          height: seitenHoehe,
          transform: `translate(-50%, -50%) rotate(${drehung}deg)`,
        }}
      >
        {pdf ? (
          <PdfSeite url={url} seite={seite} breite={seitenBreite} hoehe={seitenHoehe} onSeiten={onSeiten} />
        ) : bildFehler ? (
          <p className="gedaempft m-0 p-4 text-sm">Das Bild konnte nicht geladen werden.</p>
        ) : (
          <img
            src={url}
            alt={alt}
            draggable={false}
            onError={() => setBildFehler(true)}
            className="block size-full max-w-none select-none"
          />
        )}
        {children}
      </div>
    </div>
  )
}
```

Das Bild wird auf das Seitenverhältnis der Analyse gestreckt: DI hat genau dieses Bild vermessen, die Kacheln
passen damit auch dann, wenn das Bild beim Laden noch nicht seine endgültige Größe kennt.

- [ ] **Step 5: Tests laufen lassen, sie bestehen**

Run: `npx vitest run src/features/belege/detail/diAnalyse`
Expected: PASS (Kacheln, KachelEbene, DiBlatt).

Run: `npm run typecheck` und `npm run lint`
Expected: beide ohne Fehler. Meldet Prettier Formatierung, `npx prettier --write` auf die vier Dateien anwenden.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/features/belege/detail/diAnalyse/KachelEbene.tsx \
  frontend/src/features/belege/detail/diAnalyse/KachelEbene.test.tsx \
  frontend/src/features/belege/detail/diAnalyse/DiBlatt.tsx \
  frontend/src/features/belege/detail/diAnalyse/DiBlatt.test.tsx
git commit -m "DI-Kacheln: SVG-Kachelebene und gemeinsam gedrehtes Blatt

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Großansicht „Erkannte Felder auf dem Beleg“ und Einstiege im Viewer

**Files:**
- Create: `frontend/src/features/belege/detail/diAnalyse/Elementliste.tsx`
- Create: `frontend/src/features/belege/detail/diAnalyse/Details.tsx`
- Create: `frontend/src/features/belege/detail/diAnalyse/DiAnalyseDialog.tsx`, `DiAnalyseDialog.test.tsx`
- Modify: `frontend/src/features/belege/detail/Viewer.tsx` (Stand nach Task 6)
- Test: `frontend/src/features/belege/detail/Viewer.test.tsx`

**Interfaces:**
- Consumes: `useDiAnalyse` (Task 5), `diAnalyseDatei`, `original`, `istPdf` (`../gemeinsam`), `AnalyseFehlt`,
  `useAnzeigebereich`, `blattBreite`, `zoomBegrenzen`, `ZoomUndDrehen`, `Seitenwahl` (Task 6), alles aus
  `kacheln.ts` (Task 7), `KachelEbene`, `DiBlatt` (Task 8), `b2Analyse` und `db.diAnalysen` (Task 5, Tests).
- Produces:
  - `DiAnalyseDialog({ beleg: BelegDetail; onSchliessen: () => void })` – nur gerendert, solange offen; fragt die
    Analyse erst dann ab.
  - `Elementliste(props: ListenProps)`: Einträge sind Knöpfe mit `data-schluessel` (Kachel-Schlüssel),
    `aria-pressed` (gewählt) und `data-ueber`. Felder: `<ul aria-label="Felder">`, aufklappbar über Knöpfe
    „<Name> aufklappen“/„<Name> zuklappen“ (`aria-expanded`). Tabellen: `<ul aria-label="Tabellen">` mit
    „Tabelle 1 · 3 × 4 · Seite 1“. Text: je Seite `<ul aria-label="Text auf Seite <n>">`.
  - `Details({ analyse, auswahl, onWaehlen })`: Feld als `<dl>` mit Kopierknöpfen „<Angabe> kopieren“, Tabelle als
    `<table aria-label="Tabelle <n>">` mit Zellen als Knöpfe, Textzeile mit Text und Seite.
  - Viewer: Icon-Knopf „Erkannte Felder auf dem Beleg“ in den Panel-Aktionen und im Modus „Erkannte Felder“ der
    Knopf „Auf dem Beleg anzeigen“, beide nur mit gespeicherter Analyse und PDF- oder Bild-Original.

Verhalten (aus der Spec, Abschnitt „Großansicht“ bis „Zustände“):
- Klick auf eine Kachel wählt aus, klappt die Vorfahren in der Liste auf und scrollt den Eintrag in Sicht; blendet
  der Filter ihn aus, wird der Filter geleert. Eine Zelle scrollt zum Eintrag ihrer Tabelle.
- Klick auf einen Listeneintrag (oder eine Zelle in den Details) wählt aus und blättert zur Seite des ersten
  Bereichs (`seiteVon`).
- Reiterwechsel leert Auswahl und Mauszeiger. Der Filter wirkt auf die Liste, nicht auf die Kacheln: Felder über
  `felderFiltern`, Tabellen mit passender Zelle, Textzeilen nach Text. Bei aktivem Filter ist der Baum aufgeklappt.
- Mauszeiger oder Tastaturfokus auf einem Eintrag heben die Kachel hervor (`data-ueber`), der Mauszeiger auf einer
  Kachel den Eintrag.

Alle Befehle dieses Tasks laufen in `frontend/`.

- [ ] **Step 1: Failing Viewer-Tests für die Einstiege**

`src/features/belege/detail/Viewer.test.tsx`, im `describe('Viewer', …)` nach dem `it.each` „zeigt beim %s keinen
Hinweis“ (Task 6):

```tsx
  it('öffnet die Großansicht aus den Panel-Aktionen und aus „Erkannte Felder“', async () => {
    const { nutzer } = renderBelegDetail()
    await kopfGeladen()
    await nutzer.click(within(viewer()).getByRole('button', { name: 'Erkannte Felder auf dem Beleg' }))
    const dialog = await screen.findByRole('dialog', { name: 'Erkannte Felder auf dem Beleg' })
    await nutzer.click(within(dialog).getByRole('button', { name: 'Schließen' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await nutzer.click(within(viewer()).getByRole('button', { name: 'Erkannte Felder' }))
    await nutzer.click(within(viewer()).getByRole('button', { name: 'Auf dem Beleg anzeigen' }))
    expect(await screen.findByRole('dialog', { name: 'Erkannte Felder auf dem Beleg' })).toBeInTheDocument()
  })

  it.each([
    ['ZUGFeRD-Beleg', belegIds.b3, 'Autohaus Brenner GmbH'],
    ['DI-Beleg ohne gespeicherte Analyse', belegIds.b6, 'Druckerei Weller'],
  ])('bietet beim %s keine Großansicht an', async (_, id, name) => {
    const { nutzer } = renderBelegDetail(`/belege/${id}`)
    await kopfGeladen(name)
    expect(within(viewer()).queryByRole('button', { name: 'Erkannte Felder auf dem Beleg' })).not.toBeInTheDocument()
    await nutzer.click(within(viewer()).getByRole('button', { name: 'Erkannte Felder' }))
    expect(within(viewer()).queryByRole('button', { name: 'Auf dem Beleg anzeigen' })).not.toBeInTheDocument()
  })
```

- [ ] **Step 2: Failing Tests für die Großansicht**

`src/features/belege/detail/diAnalyse/DiAnalyseDialog.test.tsx`:

```tsx
import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/mocks/db'
import { b2Analyse } from '@/mocks/fixtures/diAnalysen'
import { szenario } from '@/mocks/szenarien'
import { b2, kopfGeladen, pdfMock, renderBelegDetail } from '../testHilfe'

vi.mock('react-pdf', () => import('../testHilfe').then((m) => m.reactPdfMock))

const TITEL = 'Erkannte Felder auf dem Beleg'

/** Öffnet die Großansicht von b2 über die Panel-Aktion und wartet, bis die Analyse geladen ist. */
async function oeffnen() {
  const app = renderBelegDetail()
  await kopfGeladen()
  const panel = screen.getByRole('complementary', { name: 'Original' })
  await app.nutzer.click(within(panel).getByRole('button', { name: TITEL }))
  const dialog = await screen.findByRole('dialog', { name: TITEL })
  return { ...app, dialog }
}

const geladen = (dialog: HTMLElement) => within(dialog).findByRole('list', { name: 'Felder' })
const kachel = (dialog: HTMLElement, schluessel: string) =>
  dialog.querySelector<SVGPolygonElement>(`[data-kachel="${schluessel}"]`)
const kachelSchluessel = (dialog: HTMLElement) =>
  [...dialog.querySelectorAll('[data-kachel]')].map((k) => k.getAttribute('data-kachel'))
const eintrag = (dialog: HTMLElement, schluessel: string) =>
  dialog.querySelector<HTMLButtonElement>(`button[data-schluessel="${schluessel}"]`)
const eintraege = (dialog: HTMLElement) =>
  [...within(dialog).getByRole('list', { name: 'Felder' }).querySelectorAll('[data-schluessel]')].map((e) =>
    e.getAttribute('data-schluessel'),
  )
const details = (dialog: HTMLElement) => within(dialog).getByRole('region', { name: 'Details' })

describe('Großansicht „Erkannte Felder auf dem Beleg“', () => {
  beforeEach(() => {
    pdfMock.seiten = 1
  })

  it('zeigt Kopf, Blatt mit Kacheln und die Felder mit Kurzwert, Konfidenz und Zuordnung', async () => {
    const { dialog } = await oeffnen()
    await geladen(dialog)
    expect(
      within(dialog).getByText('2026-11-19_2026-48817.pdf · analysiert am 19.11.2026, 08:16 · prebuilt-invoice'),
    ).toBeInTheDocument()
    expect(within(dialog).getByTestId('pdf-seite')).toHaveAttribute('data-seite', '1')
    expect(kachelSchluessel(dialog)).toEqual([
      'feld:InvoiceId',
      'feld:InvoiceDate',
      'feld:SubTotal',
      'feld:TotalTax',
      'feld:InvoiceTotal',
      'feld:Items[0]',
      'feld:Items[1]',
      'feld:VendorName',
      'feld:VendorAddress',
      'feld:CustomerId',
    ])
    expect(eintraege(dialog)).toEqual([
      'feld:InvoiceId',
      'feld:InvoiceDate',
      'feld:SubTotal',
      'feld:TotalTax',
      'feld:InvoiceTotal',
      'feld:Items',
      'feld:VendorName',
      'feld:VendorAddress',
      'feld:CustomerId',
      'feld:PurchaseOrder',
    ])
    expect(eintrag(dialog, 'feld:InvoiceId')).toHaveTextContent('InvoiceId2026-48817→ Rechnungsnummer0,97')
    expect(within(eintrag(dialog, 'feld:InvoiceId')!).getByText('0,97')).not.toHaveClass('text-orange-text')
    expect(within(eintrag(dialog, 'feld:InvoiceTotal')!).getByText('0,74')).toHaveClass('text-orange-text')
    expect(eintrag(dialog, 'feld:Items')).toHaveTextContent('2 Einträge')
    expect(eintrag(dialog, 'feld:PurchaseOrder')).toHaveTextContent('ohne Position')
    expect(details(dialog)).toHaveTextContent('Ein Element auf dem Blatt oder in der Liste wählen.')
  })

  it('wählt per Klick auf eine Kachel, klappt die Liste auf und zeigt die Unterfelder', async () => {
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)

    await nutzer.click(kachel(dialog, 'feld:Items[1]')!)
    expect(eintrag(dialog, 'feld:Items[1]')).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByRole('button', { name: 'Items zuklappen' })).toHaveAttribute('aria-expanded', 'true')
    expect(kachel(dialog, 'feld:Items[1]')).toHaveAttribute('data-gewaehlt', 'true')
    expect(kachel(dialog, 'feld:Items[1].Amount')).not.toBeNull()
    expect(details(dialog)).toHaveTextContent('Toner schwarz TN-2420')

    await nutzer.click(kachel(dialog, 'feld:Items[1].Amount')!)
    expect(eintrag(dialog, 'feld:Items[1].Amount')).toHaveAttribute('aria-pressed', 'true')
    expect(details(dialog)).toHaveTextContent('Position: Gesamt')
    expect(details(dialog)).toHaveTextContent('97.35 EUR')
  })

  it('blättert beim Klick in der Liste zur Seite des Felds und hebt dort die Kachel hervor', async () => {
    pdfMock.seiten = 2
    const vorlage = b2Analyse.felder.find((f) => f.name === 'CustomerId')!
    db.diAnalysen[b2] = {
      ...b2Analyse,
      seiten: [...b2Analyse.seiten, { ...b2Analyse.seiten[0], nummer: 2 }],
      felder: [
        ...b2Analyse.felder,
        {
          ...vorlage,
          name: 'PaymentTerm',
          pfad: 'PaymentTerm',
          text: '14 Tage netto',
          wert: '14 Tage netto',
          bereiche: [{ seite: 2, polygon: vorlage.bereiche[0].polygon }],
        },
      ],
    }
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)
    expect(within(dialog).getByText('Seite 1 / 2')).toBeInTheDocument()

    await nutzer.click(eintrag(dialog, 'feld:PaymentTerm')!)
    expect(within(dialog).getByText('Seite 2 / 2')).toBeInTheDocument()
    expect(within(dialog).getByTestId('pdf-seite')).toHaveAttribute('data-seite', '2')
    expect(kachelSchluessel(dialog)).toEqual(['feld:PaymentTerm'])
    expect(kachel(dialog, 'feld:PaymentTerm')).toHaveAttribute('data-gewaehlt', 'true')
  })

  it('grenzt die Liste mit dem Filter ein, die Kacheln bleiben', async () => {
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)
    const filter = within(dialog).getByRole('searchbox', { name: 'Filtern' })

    await nutzer.type(filter, 'Rechnungsnummer')
    expect(eintraege(dialog)).toEqual(['feld:InvoiceId'])

    await nutzer.clear(filter)
    await nutzer.type(filter, 'Toner')
    expect(eintraege(dialog)).toEqual([
      'feld:Items',
      'feld:Items[1]',
      'feld:Items[1].Amount',
      'feld:Items[1].Description',
      'feld:Items[1].Quantity',
      'feld:Items[1].UnitPrice',
    ])
    expect(kachel(dialog, 'feld:InvoiceId')).not.toBeNull()
  })

  it('tauscht mit dem Reiter die Ebene und hebt Zellen aus den Details hervor', async () => {
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)
    await nutzer.click(kachel(dialog, 'feld:InvoiceId')!)

    await nutzer.click(within(dialog).getByRole('button', { name: 'Tabellen' }))
    expect(kachelSchluessel(dialog)).toHaveLength(13)
    expect(kachelSchluessel(dialog)[0]).toBe('tabelle:0')
    expect(details(dialog)).toHaveTextContent('Ein Element auf dem Blatt oder in der Liste wählen.')

    await nutzer.click(within(dialog).getByRole('button', { name: 'Tabelle 1 · 3 × 4 · Seite 1' }))
    const tabelle = within(details(dialog)).getByRole('table', { name: 'Tabelle 1' })
    expect(within(tabelle).getAllByRole('columnheader').map((z) => z.textContent)).toEqual([
      'Bezeichnung',
      'Menge',
      'Einzelpreis',
      'Gesamt',
    ])
    await nutzer.click(within(tabelle).getByRole('button', { name: 'Menge' }))
    expect(kachel(dialog, 'zelle:0:1')).toHaveAttribute('data-gewaehlt', 'true')
    expect(kachel(dialog, 'tabelle:0')).toHaveAttribute('data-gewaehlt', 'true')
    expect(within(tabelle).getByRole('button', { name: 'Menge' })).toHaveAttribute('aria-pressed', 'true')

    await nutzer.click(within(dialog).getByRole('button', { name: 'Text' }))
    expect(kachelSchluessel(dialog)).toEqual(['zeile:0', 'zeile:1'])
    expect(within(dialog).getByRole('list', { name: 'Text auf Seite 1' })).toHaveTextContent(
      'BeispielbelegBiber-Rechnungen Mock',
    )
  })

  it('kopiert Werte aus den Details', async () => {
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)
    await nutzer.click(eintrag(dialog, 'feld:InvoiceId')!)
    expect(details(dialog)).toHaveTextContent('Rechnungsnummer')

    await nutzer.click(within(details(dialog)).getByRole('button', { name: 'Wert kopieren' }))
    expect(await screen.findByText('Kopiert')).toBeInTheDocument()
    expect(await navigator.clipboard.readText()).toBe('2026-48817')
  })

  it('hebt Kachel und Listeneintrag beim Überfahren gegenseitig hervor', async () => {
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)

    await nutzer.hover(eintrag(dialog, 'feld:InvoiceId')!)
    expect(kachel(dialog, 'feld:InvoiceId')).toHaveAttribute('data-ueber', 'true')

    await nutzer.hover(kachel(dialog, 'feld:VendorName')!)
    expect(eintrag(dialog, 'feld:VendorName')).toHaveAttribute('data-ueber', 'true')
    expect(kachel(dialog, 'feld:InvoiceId')).not.toHaveAttribute('data-ueber')
  })

  it('zeigt den Hinweis, wenn die Analyse inzwischen fehlt', async () => {
    delete db.diAnalysen[b2]
    const { dialog } = await oeffnen()
    expect(await within(dialog).findByRole('note', { name: 'Analyse fehlt' })).toBeInTheDocument()
  })

  it('meldet andere Fehler beim Laden', async () => {
    szenario.fehler('/api/belege/{id}/di-analyse', 500, 'GET')
    const { dialog } = await oeffnen()
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Die Analyse konnte nicht geladen werden.')
  })
})
```

`db` wird nach jedem Test zurückgesetzt (`structuredClone` der Fixtures in `mocks/db.ts`), die Änderungen an
`db.diAnalysen` wirken nur im jeweiligen Test.

- [ ] **Step 3: Tests laufen lassen, sie schlagen fehl**

Run: `npx vitest run src/features/belege/detail/Viewer.test.tsx src/features/belege/detail/diAnalyse/DiAnalyseDialog.test.tsx`
Expected: FAIL – Modul `./DiAnalyseDialog` fehlt; im Viewer fehlen die Knöpfe „Erkannte Felder auf dem Beleg“ und
„Auf dem Beleg anzeigen“ (das `it.each` „bietet beim %s keine Großansicht an“ besteht schon).

- [ ] **Step 4: `Elementliste.tsx` schreiben**

`src/features/belege/detail/diAnalyse/Elementliste.tsx`:

```tsx
import type { ReactNode } from 'react'
import type { DiAnalyse, DiFeld } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { formatZahl } from '@/lib/format'
import {
  type Farbe,
  feldFarbe,
  feldSchluessel,
  felderFiltern,
  kurzwert,
  ohnePosition,
  PALETTE,
  type Reiter,
  tabelleGewaehlt,
  tabellenSchluessel,
  zeilenSchluessel,
} from './kacheln'

/** Auswahl und Mauszeiger, geteilt mit der Kachelebene. */
type Zeigen = {
  auswahl: string | null
  ueber: string | null
  onWaehlen: (schluessel: string) => void
  onUeber: (schluessel: string | null) => void
}

export type ListenProps = Zeigen & {
  analyse: DiAnalyse
  reiter: Reiter
  suche: string
  /** Aufgeklappte Feldpfade. */
  offen: ReadonlySet<string>
  onAufklappen: (pfad: string) => void
}

const klappKnopf =
  'inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gedaempft-stark hover:bg-hover'

/** Farbpunkt wie die Kachel. */
function Punkt({ farbe }: { farbe: Farbe }) {
  return (
    <span
      aria-hidden="true"
      className="size-2.5 flex-none rounded-full"
      style={{ background: `var(--color-${farbe}-text)` }}
    />
  )
}

/** Knopf eines Listeneintrags: wählt aus; Mauszeiger oder Tastaturfokus heben die Kachel hervor. */
function Eintrag({
  schluessel,
  gewaehlt,
  zeigen,
  children,
}: {
  schluessel: string
  gewaehlt: boolean
  zeigen: Zeigen
  children: ReactNode
}) {
  return (
    <button
      type="button"
      data-schluessel={schluessel}
      data-ueber={zeigen.ueber === schluessel || undefined}
      aria-pressed={gewaehlt}
      onClick={() => zeigen.onWaehlen(schluessel)}
      onMouseEnter={() => zeigen.onUeber(schluessel)}
      onMouseLeave={() => zeigen.onUeber(null)}
      onFocus={() => zeigen.onUeber(schluessel)}
      onBlur={() => zeigen.onUeber(null)}
      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-[13px] text-text hover:bg-hover aria-pressed:bg-akzent-zart data-ueber:bg-hover"
    >
      {children}
    </button>
  )
}

function Leer({ children }: { children: ReactNode }) {
  return <p className="gedaempft m-0 p-2 text-sm">{children}</p>
}

/** Ein Feld des Baums: Aufklapper (nur mit Unterfeldern), Farbpunkt, DI-Name, Kurzwert, Zuordnung, Konfidenz. */
function FeldZeile({
  feld,
  tiefe,
  schwelle,
  istOffen,
  onAufklappen,
  zeigen,
}: {
  feld: DiFeld
  tiefe: number
  schwelle: number
  istOffen: (pfad: string) => boolean
  onAufklappen: (pfad: string) => void
  zeigen: Zeigen
}) {
  const schluessel = feldSchluessel(feld.pfad)
  const auf = feld.kinder.length > 0 && istOffen(feld.pfad)
  const konfidenz = feld.konfidenz ?? null
  return (
    <li>
      <div className="flex items-center gap-0.5" style={{ paddingLeft: tiefe * 16 }}>
        {feld.kinder.length > 0 ? (
          <button
            type="button"
            className={klappKnopf}
            aria-expanded={auf}
            aria-label={`${feld.name} ${auf ? 'zuklappen' : 'aufklappen'}`}
            onClick={() => onAufklappen(feld.pfad)}
          >
            <Icon name={auf ? 'expand_more' : 'chevron_right'} />
          </button>
        ) : (
          <span className="w-6 flex-none" />
        )}
        <Eintrag schluessel={schluessel} gewaehlt={zeigen.auswahl === schluessel} zeigen={zeigen}>
          <Punkt farbe={feldFarbe(feld)} />
          <span className="flex-none font-medium">{feld.name}</span>
          <span className="gedaempft min-w-0 flex-1 truncate">{kurzwert(feld)}</span>
          {feld.verwendetFuer && <span className="flex-none text-xs text-akzent-text">→ {feld.verwendetFuer}</span>}
          {ohnePosition(feld) && <span className="gedaempft flex-none text-xs">ohne Position</span>}
          {konfidenz !== null && (
            <span className={`flex-none tabular-nums ${konfidenz < schwelle ? 'text-orange-text' : 'text-gedaempft'}`}>
              {formatZahl(konfidenz, 2)}
            </span>
          )}
        </Eintrag>
      </div>
      {auf && (
        <ul className="m-0 list-none p-0">
          {feld.kinder.map((kind) => (
            <FeldZeile
              key={kind.pfad}
              feld={kind}
              tiefe={tiefe + 1}
              schwelle={schwelle}
              istOffen={istOffen}
              onAufklappen={onAufklappen}
              zeigen={zeigen}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Liste des aktiven Reiters; der Filter grenzt nur die Liste ein, nicht die Kacheln. */
export function Elementliste({ analyse, reiter, suche, offen, onAufklappen, ...zeigen }: ListenProps) {
  const s = suche.trim().toLocaleLowerCase('de')
  const passt = (text: string) => !s || text.toLocaleLowerCase('de').includes(s)

  if (reiter === 'felder') {
    const felder = felderFiltern(analyse.felder, suche)
    if (felder.length === 0) return <Leer>{s ? 'Keine Treffer.' : 'Keine Felder erkannt.'}</Leer>
    // Bei aktivem Filter ist der ganze Treffer-Baum offen.
    const istOffen = (pfad: string) => s !== '' || offen.has(pfad)
    return (
      <ul aria-label="Felder" className="m-0 flex list-none flex-col p-0">
        {felder.map((feld) => (
          <FeldZeile
            key={feld.pfad}
            feld={feld}
            tiefe={0}
            schwelle={analyse.konfidenzSchwelle}
            istOffen={istOffen}
            onAufklappen={onAufklappen}
            zeigen={zeigen}
          />
        ))}
      </ul>
    )
  }

  if (reiter === 'tabellen') {
    const tabellen = analyse.tabellen
      .map((tabelle, t) => ({ tabelle, t }))
      .filter(({ tabelle }) => tabelle.zellen.some((z) => passt(z.text)))
    if (tabellen.length === 0) return <Leer>{s ? 'Keine Treffer.' : 'Keine Tabellen erkannt.'}</Leer>
    return (
      <ul aria-label="Tabellen" className="m-0 flex list-none flex-col p-0">
        {tabellen.map(({ tabelle, t }) => (
          <li key={t} className="flex">
            <Eintrag schluessel={tabellenSchluessel(t)} gewaehlt={tabelleGewaehlt(t, zeigen.auswahl)} zeigen={zeigen}>
              <Punkt farbe={PALETTE[t % PALETTE.length]} />
              Tabelle {t + 1} · {tabelle.zeilen} × {tabelle.spalten} ·{' '}
              {tabelle.bereiche[0] ? `Seite ${tabelle.bereiche[0].seite}` : 'ohne Position'}
            </Eintrag>
          </li>
        ))}
      </ul>
    )
  }

  const zeilen = analyse.zeilen.map((zeile, i) => ({ zeile, i })).filter(({ zeile }) => passt(zeile.text))
  if (zeilen.length === 0) return <Leer>{s ? 'Keine Treffer.' : 'Kein Text erkannt.'}</Leer>
  const seiten = [...new Set(zeilen.map(({ zeile }) => zeile.seite))]
  return (
    <div className="flex flex-col gap-3">
      {seiten.map((seite) => (
        <div key={seite}>
          <h3 className="m-0 px-2 pb-1 text-xs font-semibold text-gedaempft">Seite {seite}</h3>
          <ul aria-label={`Text auf Seite ${seite}`} className="m-0 flex list-none flex-col p-0">
            {zeilen
              .filter(({ zeile }) => zeile.seite === seite)
              .map(({ zeile, i }) => (
                <li key={i} className="flex">
                  <Eintrag
                    schluessel={zeilenSchluessel(i)}
                    gewaehlt={zeigen.auswahl === zeilenSchluessel(i)}
                    zeigen={zeigen}
                  >
                    <span className="min-w-0 truncate">{zeile.text}</span>
                  </Eintrag>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
```

- [ ] **Step 5: `Details.tsx` schreiben**

`src/features/belege/detail/diAnalyse/Details.tsx`:

```tsx
import type { ReactNode } from 'react'
import type { DiAnalyse, DiFeld, DiTabelle } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { useToast } from '@/components/toast'
import { formatZahl } from '@/lib/format'
import { feldFinden, zellenSchluessel } from './kacheln'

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
function Angabe({ titel, kopieren, children }: { titel: string; kopieren?: string | null; children: ReactNode }) {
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

const liste = 'm-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]'

/** Alle Angaben eines Felds; Listen und Objekte zeigen darunter ihre Unterfelder mit denselben Angaben. */
function FeldDetails({ feld, schwelle }: { feld: DiFeld; schwelle: number }) {
  const seiten = [...new Set(feld.bereiche.map((b) => b.seite))]
  const konfidenz = feld.konfidenz ?? null
  return (
    <div className="flex flex-col gap-2">
      <dl className={liste}>
        <Angabe titel="DI-Name">{feld.name}</Angabe>
        <Angabe titel="Pfad">{feld.pfad}</Angabe>
        {feld.verwendetFuer && <Angabe titel="Verwendet für">{feld.verwendetFuer}</Angabe>}
        <Angabe titel="Typ">{feld.typ}</Angabe>
        <Angabe titel="Erkannter Text" kopieren={feld.text}>
          {feld.text ?? '—'}
        </Angabe>
        <Angabe titel="Wert" kopieren={feld.wert}>
          {feld.wert ?? '—'}
        </Angabe>
        {feld.wertDetails.map((d, i) => (
          <Angabe key={`${d.schluessel}#${i}`} titel={d.schluessel} kopieren={d.wert}>
            {d.wert}
          </Angabe>
        ))}
        <Angabe titel="Konfidenz">
          <span className={konfidenz !== null && konfidenz < schwelle ? 'text-orange-text' : undefined}>
            {konfidenz !== null ? formatZahl(konfidenz, 2) : '—'}
          </span>
        </Angabe>
        <Angabe titel={seiten.length > 1 ? 'Seiten' : 'Seite'}>
          {seiten.length > 0 ? seiten.join(', ') : 'ohne Position'}
        </Angabe>
      </dl>
      {feld.kinder.length > 0 && (
        <ul
          aria-label={`Unterfelder von ${feld.pfad}`}
          className="m-0 flex list-none flex-col gap-3 border-0 border-l-2 border-solid border-rand p-0 pl-3"
        >
          {feld.kinder.map((kind) => (
            <li key={kind.pfad} className="flex flex-col gap-1">
              <p className="m-0 text-[13px] font-semibold">{kind.pfad}</p>
              <FeldDetails feld={kind} schwelle={schwelle} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Raster aller Zellen mit Spans; ein Klick auf eine Zelle wählt ihre Kachel. */
function TabellenDetails({
  tabelle,
  t,
  zelle,
  onWaehlen,
}: {
  tabelle: DiTabelle
  t: number
  zelle: number | null
  onWaehlen: (schluessel: string) => void
}) {
  const zeilen = Array.from({ length: tabelle.zeilen }, (_, r) =>
    tabelle.zellen
      .map((z, i) => ({ z, i }))
      .filter(({ z }) => z.zeile === r)
      .sort((a, b) => a.z.spalte - b.z.spalte),
  )
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-[13px] font-semibold">
        Tabelle {t + 1} · {tabelle.zeilen} × {tabelle.spalten}
      </p>
      <div className="overflow-auto">
        <table aria-label={`Tabelle ${t + 1}`} className="border-collapse text-xs">
          <tbody>
            {zeilen.map((zellen, r) => (
              <tr key={r}>
                {zellen.map(({ z, i }) => {
                  const knopf = (
                    <button
                      type="button"
                      aria-pressed={zelle === i}
                      onClick={() => onWaehlen(zellenSchluessel(t, i))}
                      className="w-full cursor-pointer border-0 bg-transparent px-2 py-1 text-left text-text hover:bg-hover aria-pressed:bg-akzent-zart"
                    >
                      {z.text || '—'}
                    </button>
                  )
                  const rahmen = 'border border-solid border-rand p-0 align-top'
                  if (z.art === 'columnHeader' || z.art === 'rowHeader') {
                    return (
                      <th
                        key={i}
                        scope={z.art === 'columnHeader' ? 'col' : 'row'}
                        rowSpan={z.zeilenSpan}
                        colSpan={z.spaltenSpan}
                        className={`${rahmen} bg-segment font-semibold`}
                      >
                        {knopf}
                      </th>
                    )
                  }
                  return (
                    <td key={i} rowSpan={z.zeilenSpan} colSpan={z.spaltenSpan} className={rahmen}>
                      {knopf}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Details des gewählten Elements; ohne Auswahl ein Hinweis. */
export function Details({
  analyse,
  auswahl,
  onWaehlen,
}: {
  analyse: DiAnalyse
  auswahl: string | null
  onWaehlen: (schluessel: string) => void
}) {
  if (!auswahl) return <p className="gedaempft m-0 text-sm">Ein Element auf dem Blatt oder in der Liste wählen.</p>

  if (auswahl.startsWith('feld:')) {
    const feld = feldFinden(analyse.felder, auswahl.slice('feld:'.length))
    return feld ? <FeldDetails feld={feld} schwelle={analyse.konfidenzSchwelle} /> : null
  }

  const [art, a, b] = auswahl.split(':')
  if (art === 'tabelle' || art === 'zelle') {
    const t = Number(a)
    const tabelle = analyse.tabellen[t]
    if (!tabelle) return null
    return <TabellenDetails tabelle={tabelle} t={t} zelle={art === 'zelle' ? Number(b) : null} onWaehlen={onWaehlen} />
  }

  const zeile = analyse.zeilen[Number(a)]
  if (!zeile) return null
  return (
    <dl className={liste}>
      <Angabe titel="Text" kopieren={zeile.text}>
        {zeile.text}
      </Angabe>
      <Angabe titel="Seite">{zeile.seite}</Angabe>
    </dl>
  )
}
```

- [ ] **Step 6: `DiAnalyseDialog.tsx` schreiben**

`src/features/belege/detail/diAnalyse/DiAnalyseDialog.tsx`:

```tsx
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { belegDateiUrl, useDiAnalyse } from '@/api/belege'
import type { BelegDetail, DiAnalyse } from '@/api/typen'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { LadeBereich, Skelett, SkelettText } from '@/components/ui/skelett'
import { formatDatumZeit } from '@/lib/format'
import { blattBreite, useAnzeigebereich, zoomBegrenzen } from '../anzeigebereich'
import { Seitenwahl, ZoomUndDrehen } from '../BlattSteuerung'
import { istPdf, original } from '../gemeinsam'
import { AnalyseFehlt } from './AnalyseFehlt'
import { Details } from './Details'
import { DiBlatt } from './DiBlatt'
import { Elementliste } from './Elementliste'
import { KachelEbene } from './KachelEbene'
import { kacheln, type Reiter, seiteVon, tabellenSchluessel, vorfahren } from './kacheln'

/** Höhe : Breite, solange die Analyse für die Seite keine Maße liefert (A4 hochkant). */
const A4 = 1.414

const REITER: [Reiter, string][] = [
  ['felder', 'Felder'],
  ['tabellen', 'Tabellen'],
  ['text', 'Text'],
]

/** Listeneintrag zu einem Kachel-Schlüssel: Zellen stehen in der Liste unter ihrer Tabelle. */
function listenSchluessel(schluessel: string): string {
  return schluessel.startsWith('zelle:') ? tabellenSchluessel(Number(schluessel.split(':')[1])) : schluessel
}

function Ansicht({ beleg, analyse }: { beleg: BelegDetail; analyse: DiAnalyse }) {
  const datei = original(beleg)
  const pdf = istPdf(datei)
  const [reiter, setReiter] = useState<Reiter>('felder')
  const [auswahl, setAuswahl] = useState<string | null>(null)
  const [ueber, setUeber] = useState<string | null>(null)
  const [suche, setSuche] = useState('')
  const [offen, setOffen] = useState<ReadonlySet<string>>(() => new Set())
  const [seite, setSeite] = useState(1)
  const [seiten, setSeiten] = useState(Math.max(1, analyse.seiten.length))
  const [zoom, setZoom] = useState(100)
  const [drehung, setDrehung] = useState(0)
  const { ref, breite } = useAnzeigebereich((faktor) => setZoom((z) => zoomBegrenzen(z * faktor)))
  const liste = useRef<HTMLDivElement>(null)

  const masse = analyse.seiten.find((s) => s.nummer === seite)
  const verhaeltnis = masse && masse.breite > 0 ? masse.hoehe / masse.breite : A4

  function reiterWechseln(neu: Reiter) {
    setReiter(neu)
    setAuswahl(null)
    setUeber(null)
  }

  function aufklappen(pfad: string) {
    setOffen((alt) => {
      const neu = new Set(alt)
      if (!neu.delete(pfad)) neu.add(pfad)
      return neu
    })
  }

  /** Klick in der Liste oder auf eine Zelle der Details: auswählen und zur Seite des ersten Bereichs blättern. */
  function ausListe(schluessel: string) {
    setAuswahl(schluessel)
    const ziel = seiteVon(analyse, schluessel)
    if (ziel !== null) setSeite(ziel)
  }

  /** Klick auf eine Kachel: auswählen, Vorfahren aufklappen und den Eintrag in Sicht scrollen. */
  function vomBlatt(schluessel: string) {
    const finden = () =>
      [...(liste.current?.querySelectorAll<HTMLElement>('[data-schluessel]') ?? [])].find(
        (el) => el.dataset.schluessel === listenSchluessel(schluessel),
      )
    // flushSync: Der Eintrag muss im DOM stehen, bevor gescrollt wird.
    flushSync(() => {
      setAuswahl(schluessel)
      if (schluessel.startsWith('feld:')) {
        const pfad = schluessel.slice('feld:'.length)
        setOffen((alt) => new Set([...alt, ...vorfahren(pfad)]))
      }
    })
    let eintrag = finden()
    if (!eintrag && suche) {
      // Der Filter blendet den Eintrag aus.
      flushSync(() => setSuche(''))
      eintrag = finden()
    }
    eintrag?.scrollIntoView?.({ block: 'nearest' })
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <section aria-label="Blatt" className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-none items-center text-[13px]">
          <ZoomUndDrehen zoom={zoom} onZoom={setZoom} onDrehen={() => setDrehung((d) => (d + 90) % 360)} />
          <span className="flex-1" />
          <Seitenwahl seite={seite} seiten={pdf ? seiten : 1} onSeite={setSeite} />
        </div>
        <div ref={ref} className="min-h-0 flex-1 overflow-auto rounded-lg bg-segment">
          {/* w-max + m-auto: zentriert, solange das Blatt passt; gezoomt bleibt es nach allen Seiten scrollbar. */}
          <div className="box-border flex min-h-full w-max min-w-full p-4">
            {datei ? (
              <DiBlatt
                url={belegDateiUrl(beleg.id, datei.id, true)}
                pdf={pdf}
                alt={`Original ${beleg.rechnungsnummer ?? beleg.titel}`}
                seite={seite}
                verhaeltnis={verhaeltnis}
                breite={blattBreite(breite, zoom)}
                drehung={drehung}
                onSeiten={setSeiten}
              >
                <KachelEbene
                  kacheln={kacheln(analyse, reiter, seite, auswahl)}
                  ueber={ueber}
                  onWaehlen={vomBlatt}
                  onUeber={setUeber}
                />
              </DiBlatt>
            ) : (
              <p className="gedaempft m-auto text-sm">Kein Original vorhanden.</p>
            )}
          </div>
        </div>
      </section>

      <aside aria-label="Erkannte Elemente" className="flex min-h-0 w-[400px] flex-none flex-col gap-3">
        <Input
          type="search"
          aria-label="Filtern"
          placeholder="Name, Text oder Wert"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
        />
        <div className="segment self-start" role="group" aria-label="Ebene">
          {REITER.map(([wert, name]) => (
            <button key={wert} type="button" aria-pressed={reiter === wert} onClick={() => reiterWechseln(wert)}>
              {name}
            </button>
          ))}
        </div>
        <div ref={liste} className="min-h-0 flex-1 overflow-auto">
          <Elementliste
            analyse={analyse}
            reiter={reiter}
            suche={suche}
            offen={offen}
            onAufklappen={aufklappen}
            auswahl={auswahl}
            ueber={ueber}
            onWaehlen={ausListe}
            onUeber={setUeber}
          />
        </div>
        <section aria-label="Details" className="max-h-[45%] flex-none overflow-auto border-t border-rand pt-3">
          <Details analyse={analyse} auswahl={auswahl} onWaehlen={ausListe} />
        </section>
      </aside>
    </div>
  )
}

/**
 * Großansicht „Erkannte Felder auf dem Beleg“: das Original mit farbigen Kacheln für alles, was Document
 * Intelligence erkannt hat, daneben Liste und Details. Nur gerendert, solange sie offen ist – erst dann wird die
 * Analyse geladen. Ein Dialog statt einer Route, damit das Formular im Tab „Daten“ unberührt bleibt.
 */
export function DiAnalyseDialog({ beleg, onSchliessen }: { beleg: BelegDetail; onSchliessen: () => void }) {
  const abfrage = useDiAnalyse(beleg.id, true)
  const analyse = abfrage.data
  const dateiname = original(beleg)?.pfad.split(/[/\\]/).pop()
  const beschreibung = [
    dateiname,
    analyse ? `analysiert am ${formatDatumZeit(analyse.analysiertAm)}` : null,
    analyse?.modell,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Dialog open onOpenChange={(offen) => !offen && onSchliessen()}>
      <DialogContent className="flex h-[calc(100vh-32px)] max-w-[calc(100vw-32px)] flex-col gap-3 overflow-hidden p-4">
        <DialogHeader className="gap-0.5">
          <DialogTitle>Erkannte Felder auf dem Beleg</DialogTitle>
          <DialogDescription>{beschreibung}</DialogDescription>
        </DialogHeader>
        {abfrage.isPending ? (
          <LadeBereich label="Analyse wird geladen" className="flex min-h-0 flex-1 gap-4">
            <Skelett className="min-h-0 flex-1 rounded-lg" />
            <div className="flex w-[400px] flex-none flex-col gap-3">
              <Skelett hoehe={34} />
              <SkelettText zeilen={10} hoehe={12} />
            </div>
          </LadeBereich>
        ) : abfrage.isError ? (
          <p role="alert" className="m-0 text-sm text-rot-text">
            Die Analyse konnte nicht geladen werden.
          </p>
        ) : analyse ? (
          <Ansicht beleg={beleg} analyse={analyse} />
        ) : (
          <AnalyseFehlt belegId={beleg.id} />
        )}
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **Step 7: Einstiege im Viewer**

`src/features/belege/detail/Viewer.tsx` (Stand nach Task 6):

Imports ergänzen – nach `import { Seitenpanel } from '@/components/shell/Seitenpanel'`:

```tsx
import { Button } from '@/components/ui/button'
```

nach `import { AnalyseFehlt } from './diAnalyse/AnalyseFehlt'`:

```tsx
import { DiAnalyseDialog } from './diAnalyse/DiAnalyseDialog'
```

In `Viewer` nach `const [drehung, setDrehung] = useState(0)`:

```tsx
  const [grossansicht, setGrossansicht] = useState(false)
```

Nach `const analyseFehlt = …`:

```tsx
  // Mit gespeicherter Analyse lassen sich die Kacheln über PDF oder Bild legen.
  const kachelnMoeglich = !!diAnalyseDatei(beleg) && (pdf || bild)
```

In `aktionen` vor dem Kommentar `{/* Herunterladen steht im Menü „Weitere Aktionen“ des Kopfs. */}`:

```tsx
          {kachelnMoeglich && (
            <button
              type="button"
              className={knopf}
              aria-label="Erkannte Felder auf dem Beleg"
              onClick={() => setGrossansicht(true)}
            >
              <Icon name="document_scanner" />
            </button>
          )}
```

Den Zweig `modus === 'felder'` ersetzen durch:

```tsx
          <>
            {analyseFehlt && <AnalyseFehlt belegId={beleg.id} />}
            {kachelnMoeglich && (
              <Button size="klein" className="self-start" onClick={() => setGrossansicht(true)}>
                <Icon name="document_scanner" />
                Auf dem Beleg anzeigen
              </Button>
            )}
            <ErkannteFelder beleg={beleg} />
          </>
```

Nach `</section>` und vor `</Seitenpanel>`:

```tsx
      {grossansicht && <DiAnalyseDialog beleg={beleg} onSchliessen={() => setGrossansicht(false)} />}
```

- [ ] **Step 8: Tests laufen lassen, sie bestehen**

Run: `npx vitest run src/features/belege/detail`
Expected: PASS – darunter die neun Tests der Großansicht und die drei neuen Viewer-Tests.

Run: `npm run typecheck` und `npm run lint`
Expected: beide ohne Fehler. Meldet Prettier Formatierung, `npx prettier --write` auf die geänderten Dateien
anwenden. Meldet `react-hooks` etwas zu `flushSync` oder zu `liste.current`, steht der Zugriff im Event-Handler
(`vomBlatt`) und nicht im Rendern – dort ist er erlaubt.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/features/belege/detail/diAnalyse/Elementliste.tsx \
  frontend/src/features/belege/detail/diAnalyse/Details.tsx \
  frontend/src/features/belege/detail/diAnalyse/DiAnalyseDialog.tsx \
  frontend/src/features/belege/detail/diAnalyse/DiAnalyseDialog.test.tsx \
  frontend/src/features/belege/detail/Viewer.tsx frontend/src/features/belege/detail/Viewer.test.tsx
git commit -m "DI-Kacheln: Großansicht mit Kacheln, Liste und Details

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Doku, Gesamtprüfung und Abgleich im Browser

**Files:**
- Modify: `docs/verfahrensdokumentation/verfahrensdokumentation.md:3-4,8-11,93`
- Modify: `docs/superpowers/specs/2026-11-30-di-kacheln-design.md:162,171,177,233,241`

**Interfaces:**
- Consumes: alles aus Task 1–9.
- Produces: aktualisierte Verfahrensdokumentation; Spec an die Umsetzung angeglichen.

- [ ] **Step 1: Verfahrensdokumentation**

`docs/verfahrensdokumentation/verfahrensdokumentation.md`:
- Zeile 3: `Version: 1.0` → `Version: 1.1`
- Zeile 4: `Stand: 2026-11-24` → `Stand: 2026-11-30`
- Tabelle am Anfang, nach der Zeile `| 1.0 | 2026-11-24 | … |`:

```markdown
| 1.1 | 2026-11-30 | Auslesen: Antwort von Document Intelligence als abgeleitete Datei | [ERGÄNZEN: Name] |
```

- Punkt 5 „Auslesen“ (Zeile 93) am Ende ergänzen:

```markdown
 Bei Document Intelligence wird zusätzlich die vollständige Antwort als abgeleitete Datei gespeichert (`di-analyse/<Beleg-Id>.json.gz`, Rolle „DI-Analyse“). Sie ist kein Original und nicht steuerlich maßgeblich, dient nur der Einsicht in die Erkennung („Erkannte Felder auf dem Beleg“) und wird mit dem Beleg gelöscht. Belege, die vor dieser Ablage ausgelesen wurden, haben sie erst nach „Erneut auslesen“.
```

(Der Text hängt mit führendem Leerzeichen an den bestehenden Absatz an, es entsteht kein neuer Punkt.)

- [ ] **Step 2: Spec an die Umsetzung angleichen**

`docs/superpowers/specs/2026-11-30-di-kacheln-design.md`:
- Zeile 162: `  - ein Filterfeld, das in Name, Pfad, Text und Wert sucht` →
  `  - ein Filterfeld, das in Name, Pfad, Text, Wert und „verwendet für“ sucht`
- Zeile 171: `mit zehn Tönen` → `mit sechs Tönen`
- Zeile 177: `beim Überfahren mit der Maus etwas heller` → `beim Überfahren mit der Maus etwas kräftiger`
  (`deckkraft` legt 0,12 drauf)
- Zeile 233: `` - **Unit-Tests `DiAnalyseProjektion`** gegen die vorhandene Antwort `Testdateien/di/rechnung.json`: `` →
  `` - **Unit-Tests `DiAnalyseProjektion`** gegen kleine, handgemachte Antworten (`Testdateien/di/analyse-pdf.json`, `analyse-bild.json`): ``
- Zeile 241: `` - **Integrationstest `DocumentIntelligenceSchritt`** (WireMock wie bisher): `` →
  `` - **Integrationstest `DiAnalyseAblageTests`** (Pipeline mit `FakeDiClient` und seiner `Rohantwort`): ``

- [ ] **Step 3: Alle Tests, Typecheck und Lint**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests`
Expected: PASS.

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests` (braucht Docker für Testcontainers)
Expected: PASS. Läuft Docker nicht, das im Abschlussbericht ausdrücklich nennen statt den Lauf als bestanden zu
melden.

Run (in `frontend/`): `npm run typecheck`, `npm run lint`, `npm test`
Expected: alle ohne Fehler.

- [ ] **Step 4: Im Browser mit den Mocks prüfen**

Run (in `frontend/`): `npm run preview:mock` (über `preview_start`, nicht über die Shell)

Prüfen auf `/belege/<b2>` (Bürowelt Krämer KG):
- Panel „Original“: Icon-Knopf „Erkannte Felder auf dem Beleg“ öffnet die Großansicht.
- Die Textzeilen-Kacheln (Reiter „Text“) liegen auf „Beispielbeleg“ und „Biber-Rechnungen Mock“ der Mock-PDF.
- Kachel `Items[1]` anklicken: Liste klappt auf, Unterfelder erscheinen als Kacheln, Details zeigen alle Werte.
- Drehen: Seite und Kacheln drehen gemeinsam, die Textzeilen-Kacheln bleiben auf dem Text.
- Zoom per Knopf und Strg + Mausrad, Reiter „Tabellen“ mit Zellraster.
- Beleg „Druckerei Weller“: im Modus „Erkannte Felder“ der Hinweis „Analyse fehlt“ mit „Erneut auslesen“.

Beweis per Screenshot der Großansicht mit gewähltem Feld.

- [ ] **Step 5: Abgleich mit echten Belegen (nur nach Rückfrage)**

Ein echtes Auslesen verbraucht DI-Seiten. Vor diesem Schritt den Nutzer fragen. Mit seiner Zustimmung je eine
Datei aus `Beispiel-Rechnungen/` hochladen: ein normales PDF, ein PDF mit `/Rotate` und ein Handyfoto mit
EXIF-Ausrichtung. In der Großansicht prüfen, dass die Kacheln deckungsgleich auf dem Text liegen, ungedreht und
gedreht. Weichen sie ab, anhalten und mit Screenshot berichten (Spec, Abschnitt 4: dann gleicht
`DiAnalyseProjektion` anhand der Seitenmaße aus) – nicht im Frontend nachkorrigieren.

- [ ] **Step 6: Commit**

```bash
git add docs/verfahrensdokumentation/verfahrensdokumentation.md docs/superpowers/specs/2026-11-30-di-kacheln-design.md
git commit -m "DI-Kacheln: Verfahrensdokumentation und Spec angeglichen

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

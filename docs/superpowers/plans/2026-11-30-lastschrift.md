# Lastschrift von Überweisungsrechnungen unterscheiden – Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lastschrift-Belege tauchen nicht mehr unter offen/überfällig auf. Eine Einstellung entscheidet, ob sie
sofort als bezahlt gelten oder bis zur Fälligkeit den Zustand „wird eingezogen“ haben.

**Architecture:** Ein Tag mit der neuen Eigenschaft `IstLastschriftTag` markiert Lastschrift-Belege. Eine Migration
legt ihn an und taggt den Bestand nach. Die statische Klasse `ZahlstatusRegel` (Domain) enthält die einzige
Zahlstatus-Regel, als EF-übersetzbare Ausdrücke und als Funktion für das Mapping im Speicher. Alle Lesestellen
(Liste, Detail, Suche, Korrespondent, Dashboard, MCP) nutzen sie. Der Modus kommt aus
`AllgemeinEinstellungen.LastschriftModus`.

**Tech Stack:** .NET 10 Minimal APIs, EF Core + Npgsql (Postgres 17, snake_case, Enums als Strings), xUnit + Shouldly,
Testcontainers; React/TS mit Vite, TanStack Router, React Query, Vitest, MSW, openapi-typescript.

Spec: `docs/superpowers/specs/2026-11-30-lastschrift-design.md`

## Global Constraints

- Zahlstatus-Regel (Z = Zahlungs-Tag, L = Lastschrift-Tag, F = `Faelligkeitsdatum`, D = Dublette):
  `Bezahlt` = Z, oder L und (Modus `SofortBezahlt` oder F null oder F ≤ heute) ·
  `WirdEingezogen` = nicht Z, L, Modus `WirdEingezogen`, F > heute ·
  `Offen` = nicht Z, nicht L, nicht D · `Ueberfaellig` = `Offen` und F < heute.
- Offen und überfällig hängen nicht vom Modus ab. `MitAnsicht` und der Zähler bleiben deshalb ohne Modus.
- Vorgabe des Modus: `LastschriftModus.SofortBezahlt`. Ohne erkanntes Datum gilt ein Lastschrift-Beleg als bezahlt.
- Höchstens ein Tag trägt `IstLastschriftTag`. Ein Tag hat höchstens eine Sonderform: Inbox, Zahlung oder Lastschrift.
- Standard-Muster des Lastschrift-Tags (Regex, nicht groß-/kleinschreibungsempfindlich):
  `per (sepa-)?lastschrift|lastschrifteinzug|lastschriftverfahren|mandatsreferenz|wird (?:.|\n){0,40}(abgebucht|eingezogen)`
- Neue Enum-Werte werden angehängt, nie eingefügt: `Zahlstatus { Offen, Bezahlt, Ueberfaellig, WirdEingezogen }`,
  `LastschriftModus { SofortBezahlt, WirdEingezogen }`.
- Texte in der Oberfläche: „Lastschrift-Tag“, „Wird eingezogen“, „Lastschrift-Belege“, „Sofort bezahlt“,
  „Wird eingezogen, danach bezahlt“, „TT.MM.JJJJ · Einzug“.
- Wer DTOs ändert, erzeugt den OpenAPI-Vertrag neu (aus dem Repo-Wurzelordner):
  `BIBER_OPENAPI_SCHREIBEN=1 dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests`
- `frontend/src/api/schema.test.ts` vergleicht `schema.d.ts` mit `docs/api/openapi.json`. Von Task 3 bis Task 9 ist
  dieser eine Frontend-Test rot; Task 9 erzeugt das Schema neu. Backend-Tasks führen keine Frontend-Tests aus.
- Einstellungen werden zwischengespeichert und überleben den Datenbank-Reset der Integrationstests. Wer im Test den
  Modus ändert, setzt ihn in `DisposeAsync` auf `SofortBezahlt` zurück.
- Integrationstests brauchen Docker (Testcontainers).
- Nicht stagen: `backend/src/Biber.Invoice.Api/appsettings.json`, `backend/src/Biber.Invoice.Api/appsettings.Development.json`.
- Jeder Commit endet mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Alle Befehle laufen aus dem Repo-Wurzelordner, sofern nicht anders angegeben.

## Dateiübersicht

| Datei | Task | Aufgabe |
|---|---|---|
| `backend/src/Biber.Invoice.Domain/Regeln/LastschriftMuster.cs` (neu) | 1 | Standard-Muster als Konstante |
| `backend/src/Biber.Invoice.Domain/Entitaeten/Tag.cs` | 1 | `IstLastschriftTag` |
| `backend/src/Biber.Invoice.Infrastructure/Persistenz/Konfiguration/TagKonfiguration.cs` | 1 | HasData |
| `backend/src/Biber.Invoice.Infrastructure/Persistenz/Migrationen/*_Lastschrift.cs` (neu) | 1 | Spalte, Tag, Nachtaggen |
| `backend/src/Biber.Invoice.Domain/Enums/LastschriftModus.cs` (neu), `Zahlstatus.cs` | 2 | Enums |
| `backend/src/Biber.Invoice.Domain/Regeln/ZahlstatusRegel.cs` (neu) | 2 | die eine Regel |
| `backend/src/Biber.Invoice.Contracts/Dto/Tags/TagDtos.cs`, `Dto/Gemeinsam.cs` | 3 | Tag-DTOs |
| `backend/src/Biber.Invoice.Infrastructure/Module/TagsKategorien/TagVerwaltung.cs` | 3 | Sonderformen |
| `backend/src/Biber.Invoice.Domain/Regeln/ZahlungszielErkenner.cs` | 4 | Einzugsdatum |
| `backend/src/Biber.Invoice.Domain/Pipeline/ExtraktionsErgebnis.cs` | 5 | Feld `Lastschrift` |
| `backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/ERechnungParser.cs` | 5 | Zahlungsart-Code |
| `backend/src/Biber.Invoice.Contracts/Dienste/IZuordnungsDienst.cs`, `Module/Zuordnung/*` | 5 | Tag setzen |
| `backend/src/Biber.Invoice.Contracts/Dto/Einstellungen/EinstellungenDtos.cs` | 6 | Modus |
| `backend/src/Biber.Invoice.Contracts/Dto/Belege/BelegLeseDtos.cs` | 6 | Feld `Zahlstatus` |
| `backend/src/Biber.Invoice.Infrastructure/Module/Belege/Lesen/BelegAbfragen.cs`, `BelegAbfrageDienst.cs` | 6 | Filter, Mapping |
| `backend/src/Biber.Invoice.Infrastructure/Module/Suche/SuchDienst.cs` | 6 | Mapping |
| `backend/src/Biber.Invoice.Infrastructure/Module/Korrespondenten/KorrespondentDienst.cs` | 6, 7 | Mapping, Offen-Summe |
| `backend/src/Biber.Invoice.Contracts/Dto/Auswertung/AuswertungDtos.cs`, `Module/Auswertung/AuswertungsDienst.cs` | 7 | Dashboard |
| `backend/src/Biber.Invoice.Api/Module/Mcp/BelegTools.cs` | 8 | MCP |
| `frontend/src/api/*`, `frontend/src/mocks/*`, `frontend/src/features/tags/*`, Zahlungsmenüs | 9 | Schema, Mocks, Tags |
| `frontend/src/features/belege/liste/*`, `features/dashboard/*`, `features/einstellungen/allgemein.tsx`, `features/mobil/*` | 10 | Anzeige |

---

### Task 1: Lastschrift-Tag in der Datenbank

**Files:**
- Create: `backend/src/Biber.Invoice.Domain/Regeln/LastschriftMuster.cs`
- Create: `backend/tests/Biber.Invoice.UnitTests/Regeln/LastschriftMusterTests.cs`
- Modify: `backend/src/Biber.Invoice.Domain/Entitaeten/Tag.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Persistenz/Konfiguration/TagKonfiguration.cs:18-19`
- Create (generiert): `backend/src/Biber.Invoice.Infrastructure/Persistenz/Migrationen/<Zeitstempel>_Lastschrift.cs` samt `.Designer.cs`; Modify: `BiberDbContextModelSnapshot.cs`
- Modify: `backend/tests/Biber.Invoice.IntegrationTests/Persistenz/MigrationTests.cs`

**Interfaces:**
- Produces: `Biber.Invoice.Domain.Regeln.LastschriftMuster.Standard` (`const string`); `Tag.IstLastschriftTag` (`bool`, get/set); Spalte `tag.ist_lastschrift_tag`; Migration mit dem Namen `Lastschrift`.

- [ ] **Step 1: Failing Test für das Muster schreiben**

`backend/tests/Biber.Invoice.UnitTests/Regeln/LastschriftMusterTests.cs`:

```csharp
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Regeln;

namespace Biber.Invoice.UnitTests.Regeln;

public sealed class LastschriftMusterTests
{
    private static readonly Matching Regel = new() { Algorithmus = MatchingAlgorithmus.Regex, Muster = LastschriftMuster.Standard };

    [Theory]
    [InlineData("Der Betrag wird am 30.11.2026 per Lastschrift eingezogen.")]
    [InlineData("Zahlung per SEPA-Lastschrift")]
    [InlineData("Mandatsreferenz: ABC123")]
    [InlineData("Der Rechnungsbetrag wird von Ihrem Konto abgebucht.")]
    [InlineData("Der Betrag wird am\n30.11.2026 eingezogen.")]
    public void Trifft_Lastschrift_Formulierungen(string text) => Regel.Trifft(text).ShouldBeTrue();

    [Theory]
    [InlineData("Zahlung per Überweisung")]
    [InlineData("Lastschrift nicht möglich")]
    [InlineData("Bitte überweisen Sie den Betrag innerhalb von 14 Tagen.")]
    public void Trifft_keine_Ueberweisung(string text) => Regel.Trifft(text).ShouldBeFalse();
}
```

- [ ] **Step 2: Test laufen lassen, er muss fehlschlagen**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~LastschriftMusterTests"`
Expected: Build-Fehler „The name 'LastschriftMuster' does not exist in the current context“.

- [ ] **Step 3: Muster anlegen**

`backend/src/Biber.Invoice.Domain/Regeln/LastschriftMuster.cs`:

```csharp
namespace Biber.Invoice.Domain.Regeln;

/// <summary>
/// Regex-Muster des Tags „Lastschrift“, das die Migration <c>Lastschrift</c> anlegt und mit dem sie den Bestand
/// nachtaggt. <c>(?:.|\n)</c> statt <c>.</c>, damit der Satz über einen Zeilenumbruch gehen darf; das verhält sich in
/// .NET und in Postgres (<c>~*</c>) gleich. Die Migration enthält das Muster als Literal; ein Migrationstest prüft,
/// dass beide übereinstimmen.
/// </summary>
public static class LastschriftMuster
{
    public const string Standard =
        @"per (sepa-)?lastschrift|lastschrifteinzug|lastschriftverfahren|mandatsreferenz|wird (?:.|\n){0,40}(abgebucht|eingezogen)";
}
```

- [ ] **Step 4: Test laufen lassen, er muss grün sein**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~LastschriftMusterTests"`
Expected: `Passed! - Failed: 0, Passed: 8`

- [ ] **Step 5: Failing Migrationstests schreiben**

In `backend/tests/Biber.Invoice.IntegrationTests/Persistenz/MigrationTests.cs`:

1. usings ergänzen:

```csharp
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Regeln;
```

2. Den Helfer `BelegEinfuegenAsync` um den Volltext erweitern (ersetzt die bisherige Fassung):

```csharp
    /// <summary>
    /// Legt einen Beleg per SQL an. Ein Zwischenstand der Migrationen kennt nicht alle Spalten des aktuellen Modells
    /// (z. B. <c>geloescht_am</c>), deshalb nicht über den DbContext speichern.
    /// </summary>
    private static async Task<Guid> BelegEinfuegenAsync(
        BiberDbContext db, decimal? netto = null, decimal? steuer = null, decimal? brutto = null, Guid? korrespondentId = null,
        string? volltext = null)
    {
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO beleg (id, richtung, belegart, status, quelle, korrespondent_erkennung, kategorie_manuell,
                extraktions_quelle, seitenanzahl, erstellt_am, korrespondent_id, netto, steuer, brutto, volltext)
            VALUES ({id}, 'Eingang', 'Rechnung', 'Fertig', 'Upload', 'Keine', false, 'Manuell', 1, now(),
                {korrespondentId}, {netto}, {steuer}, {brutto}, {volltext})
            """);
        return id;
    }
```

3. Helfer am Ende der Klasse ergänzen:

```csharp
    private static Task<List<Guid>> TagIdsAsync(BiberDbContext db, Guid belegId) =>
        db.BelegTags.AsNoTracking().Where(t => t.BelegId == belegId).Select(t => t.TagId).ToListAsync();
```

4. Zwei Tests vor `Modell_hat_keine_ausstehenden_Aenderungen` einfügen:

```csharp
    [Fact]
    public async Task Lastschrift_legt_Tag_an_und_taggt_passende_Belege_nach()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("ImportAlsBelegBestaetigt");
        var lastschrift = await BelegEinfuegenAsync(db, volltext: "Der Betrag wird am\n30.11.2026 von Ihrem Konto eingezogen.");
        var ueberweisung = await BelegEinfuegenAsync(db, volltext: "Bitte überweisen Sie den Betrag.");

        await migrator.MigrateAsync();

        var tag = await db.Tags.AsNoTracking().SingleAsync(t => t.IstLastschriftTag);
        tag.ShouldSatisfyAllConditions(
            t => t.Name.ShouldBe("Lastschrift"),
            t => t.Farbe.ShouldBe("lila"),
            t => t.IstZahlungsTag.ShouldBeFalse(),
            t => t.IstInbox.ShouldBeFalse(),
            t => t.IstSystem.ShouldBeFalse(),
            t => t.Matching.Algorithmus.ShouldBe(MatchingAlgorithmus.Regex),
            t => t.Matching.Muster.ShouldBe(LastschriftMuster.Standard),
            t => t.Matching.GrossKlein.ShouldBeFalse());
        (await TagIdsAsync(db, lastschrift)).ShouldBe([tag.Id]);
        (await TagIdsAsync(db, ueberweisung)).ShouldBeEmpty();
    }

    [Fact]
    public async Task Lastschrift_uebernimmt_vorhandenen_Tag_und_nimmt_ihm_die_Zahlungs_Eigenschaft()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("ImportAlsBelegBestaetigt");
        var vorhanden = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO tag (id, name, farbe, ist_inbox, ist_zahlungs_tag, ist_system,
                matching_algorithmus, matching_muster, matching_gross_klein)
            VALUES ({vorhanden}, 'LASTSCHRIFT', 'rot', false, true, false, 'EinWort', 'sepa', false)
            """);
        var beleg = await BelegEinfuegenAsync(db, volltext: "Zahlung per SEPA-Lastschrift");

        await migrator.MigrateAsync();

        var tag = await db.Tags.AsNoTracking().SingleAsync(t => t.IstLastschriftTag);
        tag.ShouldSatisfyAllConditions(
            t => t.Id.ShouldBe(vorhanden),
            t => t.Name.ShouldBe("LASTSCHRIFT"),
            t => t.Farbe.ShouldBe("rot"),
            t => t.IstZahlungsTag.ShouldBeFalse(),
            t => t.Matching.Muster.ShouldBe("sepa"));
        (await db.Tags.AsNoTracking().CountAsync(t => t.Name.ToLower() == "lastschrift")).ShouldBe(1);
        (await TagIdsAsync(db, beleg)).ShouldBe([vorhanden]);
    }
```

Das Nachtaggen nutzt immer das Standard-Muster, auch für einen übernommenen Tag mit eigenem Matching.

- [ ] **Step 6: Tests laufen lassen, sie müssen fehlschlagen**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~MigrationTests"`
Expected: Build-Fehler „'Tag' does not contain a definition for 'IstLastschriftTag'“.

- [ ] **Step 7: Eigenschaft und Seed ergänzen**

In `backend/src/Biber.Invoice.Domain/Entitaeten/Tag.cs` nach `IstZahlungsTag`:

```csharp
    /// <summary>
    /// Markiert Belege, die per Lastschrift eingezogen werden. Höchstens ein Tag trägt die Eigenschaft. Ob der Beleg
    /// sofort oder erst ab der Fälligkeit als bezahlt gilt, entscheidet <c>AllgemeinEinstellungen.LastschriftModus</c>.
    /// </summary>
    public bool IstLastschriftTag { get; set; }
```

In `TagKonfiguration.cs` die Zeilen 17–19 ersetzen:

```csharp
        builder.HasData(
            new { Id = SystemIds.TagZuPruefen, Name = "zu prüfen", Farbe = "orange", IstInbox = false, IstZahlungsTag = false, IstLastschriftTag = false, IstSystem = true },
            new { Id = SystemIds.TagInbox, Name = "Inbox", Farbe = "blau", IstInbox = true, IstZahlungsTag = false, IstLastschriftTag = false, IstSystem = false });
```

- [ ] **Step 8: Migration erzeugen**

Run (im Ordner `backend`):
`dotnet tool run dotnet-ef migrations add Lastschrift --project src/Biber.Invoice.Infrastructure --startup-project src/Biber.Invoice.Api --output-dir Persistenz/Migrationen`
Expected: `Done.` und eine neue Datei `Persistenz/Migrationen/<Zeitstempel>_Lastschrift.cs` mit `AddColumn<bool>(name: "ist_lastschrift_tag", table: "tag", …, defaultValue: false)`.

- [ ] **Step 9: Datenteil der Migration ergänzen**

In `<Zeitstempel>_Lastschrift.cs` am Ende von `Up` (nach allen generierten Aufrufen) einfügen. `Down` bleibt beim
generierten `DropColumn`.

```csharp
            // Muster als Literal, nicht über LastschriftMuster.Standard: Eine Migration darf sich nachträglich nicht
            // ändern. MigrationTests prüft, dass beide übereinstimmen.
            migrationBuilder.Sql(
                """
                UPDATE tag SET ist_lastschrift_tag = true, ist_zahlungs_tag = false, ist_inbox = false
                WHERE id = (SELECT id FROM tag WHERE lower(name) = 'lastschrift' AND NOT ist_system ORDER BY id LIMIT 1);

                INSERT INTO tag (id, name, farbe, ist_inbox, ist_zahlungs_tag, ist_system, ist_lastschrift_tag,
                    matching_algorithmus, matching_muster, matching_gross_klein)
                SELECT gen_random_uuid(), 'Lastschrift', 'lila', false, false, false, true, 'Regex',
                    'per (sepa-)?lastschrift|lastschrifteinzug|lastschriftverfahren|mandatsreferenz|wird (?:.|\n){0,40}(abgebucht|eingezogen)',
                    false
                WHERE NOT EXISTS (SELECT 1 FROM tag WHERE ist_lastschrift_tag);

                INSERT INTO beleg_tag (beleg_id, tag_id, gesetzt_am)
                SELECT b.id, t.id, now()
                FROM beleg b CROSS JOIN tag t
                WHERE t.ist_lastschrift_tag
                  AND b.geloescht_am IS NULL
                  AND b.volltext ~* 'per (sepa-)?lastschrift|lastschrifteinzug|lastschriftverfahren|mandatsreferenz|wird (?:.|\n){0,40}(abgebucht|eingezogen)'
                  AND NOT EXISTS (SELECT 1 FROM beleg_tag bt WHERE bt.beleg_id = b.id AND bt.tag_id = t.id);
                """);
```

- [ ] **Step 10: Tests laufen lassen, sie müssen grün sein**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~MigrationTests"`
Expected: alle MigrationTests grün, einschließlich `Modell_hat_keine_ausstehenden_Aenderungen`.

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests`
Expected: grün.

- [ ] **Step 11: Commit**

```bash
git add backend/src/Biber.Invoice.Domain/Regeln/LastschriftMuster.cs backend/src/Biber.Invoice.Domain/Entitaeten/Tag.cs \
  backend/src/Biber.Invoice.Infrastructure/Persistenz/Konfiguration/TagKonfiguration.cs \
  backend/src/Biber.Invoice.Infrastructure/Persistenz/Migrationen \
  backend/tests/Biber.Invoice.UnitTests/Regeln/LastschriftMusterTests.cs \
  backend/tests/Biber.Invoice.IntegrationTests/Persistenz/MigrationTests.cs
git commit -m "Lastschrift: Tag-Eigenschaft, Migration legt den Tag an und taggt den Bestand nach" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Zahlstatus-Regel

**Files:**
- Create: `backend/src/Biber.Invoice.Domain/Enums/LastschriftModus.cs`
- Modify: `backend/src/Biber.Invoice.Domain/Enums/Zahlstatus.cs`
- Create: `backend/src/Biber.Invoice.Domain/Regeln/ZahlstatusRegel.cs`
- Modify: `backend/tests/Biber.Invoice.UnitTests/EnumTests.cs:30`
- Create: `backend/tests/Biber.Invoice.UnitTests/Regeln/ZahlstatusRegelTests.cs`

**Interfaces:**
- Consumes: `Tag.IstLastschriftTag` (Task 1).
- Produces (alle `public static` in `Biber.Invoice.Domain.Regeln.ZahlstatusRegel`):
  - `Expression<Func<Beleg, bool>> Bezahlt(LastschriftModus modus, DateOnly heute)`
  - `Expression<Func<Beleg, bool>> WirdEingezogen(LastschriftModus modus, DateOnly heute)`
  - `Expression<Func<Beleg, bool>> Offen()`
  - `Expression<Func<Beleg, bool>> Ueberfaellig(DateOnly heute)`
  - `bool IstOffen(bool zahlungsTag, bool lastschriftTag, bool dublette)`
  - `Zahlstatus? Ermitteln(bool zahlungsTag, bool lastschriftTag, DateOnly? faellig, bool dublette, LastschriftModus modus, DateOnly heute)`
  - Enum `Biber.Invoice.Domain.Enums.LastschriftModus { SofortBezahlt, WirdEingezogen }`, `Zahlstatus.WirdEingezogen`.

- [ ] **Step 1: Failing Tests schreiben**

In `backend/tests/Biber.Invoice.UnitTests/EnumTests.cs` Zeile 30 ersetzen und eine Zeile ergänzen:

```csharp
        { "Zahlstatus", ["Offen", "Bezahlt", "Ueberfaellig", "WirdEingezogen"] },
        { "LastschriftModus", ["SofortBezahlt", "WirdEingezogen"] },
```

`backend/tests/Biber.Invoice.UnitTests/Regeln/ZahlstatusRegelTests.cs`:

```csharp
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Regeln;

namespace Biber.Invoice.UnitTests.Regeln;

public sealed class ZahlstatusRegelTests
{
    private static readonly DateOnly Heute = new(2026, 11, 30);
    private const LastschriftModus Sofort = LastschriftModus.SofortBezahlt;
    private const LastschriftModus Einzug = LastschriftModus.WirdEingezogen;

    [Theory]
    // Zahlungs-Tag gewinnt immer, auch bei Dubletten
    [InlineData(true, false, 5, false, Einzug, Zahlstatus.Bezahlt)]
    [InlineData(true, true, 5, false, Einzug, Zahlstatus.Bezahlt)]
    [InlineData(true, false, -1, true, Einzug, Zahlstatus.Bezahlt)]
    // Lastschrift
    [InlineData(false, true, 1, false, Sofort, Zahlstatus.Bezahlt)]
    [InlineData(false, true, 1, false, Einzug, Zahlstatus.WirdEingezogen)]
    [InlineData(false, true, 0, false, Einzug, Zahlstatus.Bezahlt)]
    [InlineData(false, true, -1, false, Einzug, Zahlstatus.Bezahlt)]
    [InlineData(false, true, null, false, Einzug, Zahlstatus.Bezahlt)]
    [InlineData(false, true, 1, true, Einzug, Zahlstatus.WirdEingezogen)]
    // weder Zahlungs- noch Lastschrift-Tag
    [InlineData(false, false, 1, false, Einzug, Zahlstatus.Offen)]
    [InlineData(false, false, 0, false, Sofort, Zahlstatus.Offen)]
    [InlineData(false, false, null, false, Einzug, Zahlstatus.Offen)]
    [InlineData(false, false, -1, false, Sofort, Zahlstatus.Ueberfaellig)]
    [InlineData(false, false, -1, true, Einzug, null)]
    public void Ermitteln(
        bool zahlungsTag, bool lastschriftTag, int? faelligInTagen, bool dublette, LastschriftModus modus, Zahlstatus? erwartet)
    {
        ZahlstatusRegel.Ermitteln(zahlungsTag, lastschriftTag, Faellig(faelligInTagen), dublette, modus, Heute).ShouldBe(erwartet);
    }

    public static TheoryData<bool, bool, int?, bool, LastschriftModus> AlleKombinationen()
    {
        var daten = new TheoryData<bool, bool, int?, bool, LastschriftModus>();
        foreach (var z in new[] { false, true })
        foreach (var l in new[] { false, true })
        foreach (var f in new int?[] { -1, 0, 1, null })
        foreach (var d in new[] { false, true })
        foreach (var m in Enum.GetValues<LastschriftModus>())
        {
            daten.Add(z, l, f, d, m);
        }

        return daten;
    }

    /// <summary>Die Ausdrücke für die Datenbank und das Mapping im Speicher dürfen nie auseinanderlaufen.</summary>
    [Theory]
    [MemberData(nameof(AlleKombinationen))]
    public void Ausdruecke_stimmen_mit_Ermitteln_ueberein(bool z, bool l, int? f, bool d, LastschriftModus modus)
    {
        var beleg = Beleg(z, l, Faellig(f), d);
        var status = ZahlstatusRegel.Ermitteln(z, l, Faellig(f), d, modus, Heute);
        var offen = status is Zahlstatus.Offen or Zahlstatus.Ueberfaellig;

        beleg.ShouldSatisfyAllConditions(
            b => ZahlstatusRegel.Bezahlt(modus, Heute).Compile()(b).ShouldBe(status == Zahlstatus.Bezahlt),
            b => ZahlstatusRegel.WirdEingezogen(modus, Heute).Compile()(b).ShouldBe(status == Zahlstatus.WirdEingezogen),
            b => ZahlstatusRegel.Offen().Compile()(b).ShouldBe(offen),
            b => ZahlstatusRegel.Ueberfaellig(Heute).Compile()(b).ShouldBe(status == Zahlstatus.Ueberfaellig),
            _ => ZahlstatusRegel.IstOffen(z, l, d).ShouldBe(offen));
    }

    private static DateOnly? Faellig(int? tage) => tage is { } t ? Heute.AddDays(t) : null;

    private static Beleg Beleg(bool zahlungsTag, bool lastschriftTag, DateOnly? faellig, bool dublette)
    {
        var tags = new List<BelegTag>();
        if (zahlungsTag)
        {
            tags.Add(new BelegTag { Tag = new Tag { Name = "bezahlt", IstZahlungsTag = true } });
        }

        if (lastschriftTag)
        {
            tags.Add(new BelegTag { Tag = new Tag { Name = "Lastschrift", IstLastschriftTag = true } });
        }

        return new Beleg { Faelligkeitsdatum = faellig, DuplikatVonId = dublette ? Guid.NewGuid() : null, Tags = tags };
    }
}
```

- [ ] **Step 2: Tests laufen lassen, sie müssen fehlschlagen**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~ZahlstatusRegelTests|FullyQualifiedName~EnumTests"`
Expected: Build-Fehler „The type or namespace name 'LastschriftModus' could not be found“.

- [ ] **Step 3: Enums anlegen**

`backend/src/Biber.Invoice.Domain/Enums/LastschriftModus.cs`:

```csharp
namespace Biber.Invoice.Domain.Enums;

/// <summary>Wie ein Beleg mit Lastschrift-Tag zählt (Einstellung <c>allgemein.lastschriftModus</c>).</summary>
public enum LastschriftModus
{
    /// <summary>Gilt sofort als bezahlt.</summary>
    SofortBezahlt,

    /// <summary>Bis zur Fälligkeit „wird eingezogen“, danach bezahlt. Ohne Fälligkeit sofort bezahlt.</summary>
    WirdEingezogen,
}
```

`backend/src/Biber.Invoice.Domain/Enums/Zahlstatus.cs`:

```csharp
namespace Biber.Invoice.Domain.Enums;

public enum Zahlstatus
{
    Offen,
    Bezahlt,
    Ueberfaellig,
    WirdEingezogen,
}
```

- [ ] **Step 4: Regel anlegen**

`backend/src/Biber.Invoice.Domain/Regeln/ZahlstatusRegel.cs`:

```csharp
using System.Linq.Expressions;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;

namespace Biber.Invoice.Domain.Regeln;

/// <summary>
/// Die einzige Stelle für den Zahlstatus. Bezahlt = Zahlungs-Tag, oder Lastschrift-Tag und (Modus
/// <see cref="LastschriftModus.SofortBezahlt"/> oder keine Fälligkeit oder Fälligkeit erreicht). Wird eingezogen =
/// kein Zahlungs-Tag, Lastschrift-Tag, Modus <see cref="LastschriftModus.WirdEingezogen"/>, Fälligkeit nach heute.
/// Offen = weder Zahlungs- noch Lastschrift-Tag und keine Dublette. Überfällig = offen und Fälligkeit vor heute.
/// Die Ausdrücke übersetzt EF in SQL; <see cref="Ermitteln"/> ist dieselbe Regel für Daten im Speicher.
/// </summary>
public static class ZahlstatusRegel
{
    public static Expression<Func<Beleg, bool>> Bezahlt(LastschriftModus modus, DateOnly heute)
    {
        if (modus == LastschriftModus.SofortBezahlt)
        {
            return b => b.Tags.Any(t => t.Tag!.IstZahlungsTag || t.Tag.IstLastschriftTag);
        }

        return b => b.Tags.Any(t => t.Tag!.IstZahlungsTag)
            || (b.Tags.Any(t => t.Tag!.IstLastschriftTag) && (b.Faelligkeitsdatum == null || b.Faelligkeitsdatum <= heute));
    }

    public static Expression<Func<Beleg, bool>> WirdEingezogen(LastschriftModus modus, DateOnly heute)
    {
        if (modus == LastschriftModus.SofortBezahlt)
        {
            return b => false;
        }

        return b => !b.Tags.Any(t => t.Tag!.IstZahlungsTag)
            && b.Tags.Any(t => t.Tag!.IstLastschriftTag)
            && b.Faelligkeitsdatum > heute;
    }

    public static Expression<Func<Beleg, bool>> Offen() =>
        b => b.DuplikatVonId == null && !b.Tags.Any(t => t.Tag!.IstZahlungsTag || t.Tag.IstLastschriftTag);

    public static Expression<Func<Beleg, bool>> Ueberfaellig(DateOnly heute) =>
        b => b.DuplikatVonId == null
            && !b.Tags.Any(t => t.Tag!.IstZahlungsTag || t.Tag.IstLastschriftTag)
            && b.Faelligkeitsdatum < heute;

    public static bool IstOffen(bool zahlungsTag, bool lastschriftTag, bool dublette) =>
        !zahlungsTag && !lastschriftTag && !dublette;

    /// <summary>Zahlstatus im Speicher; <c>null</c> für eine Dublette, die weder bezahlt ist noch eingezogen wird.</summary>
    public static Zahlstatus? Ermitteln(
        bool zahlungsTag, bool lastschriftTag, DateOnly? faellig, bool dublette, LastschriftModus modus, DateOnly heute)
    {
        if (zahlungsTag)
        {
            return Zahlstatus.Bezahlt;
        }

        if (lastschriftTag)
        {
            return modus == LastschriftModus.WirdEingezogen && faellig > heute ? Zahlstatus.WirdEingezogen : Zahlstatus.Bezahlt;
        }

        if (dublette)
        {
            return null;
        }

        return faellig < heute ? Zahlstatus.Ueberfaellig : Zahlstatus.Offen;
    }
}
```

- [ ] **Step 5: Tests laufen lassen, sie müssen grün sein**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests`
Expected: grün, darunter 14 Fälle `Ermitteln` und 64 Fälle `Ausdruecke_stimmen_mit_Ermitteln_ueberein`.

- [ ] **Step 6: Commit**

```bash
git add backend/src/Biber.Invoice.Domain/Enums/LastschriftModus.cs backend/src/Biber.Invoice.Domain/Enums/Zahlstatus.cs \
  backend/src/Biber.Invoice.Domain/Regeln/ZahlstatusRegel.cs backend/tests/Biber.Invoice.UnitTests/EnumTests.cs \
  backend/tests/Biber.Invoice.UnitTests/Regeln/ZahlstatusRegelTests.cs
git commit -m "Lastschrift: Zahlstatus-Regel mit Modus und Zustand „wird eingezogen“" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Lastschrift-Tag in der Tag-API

**Files:**
- Modify: `backend/src/Biber.Invoice.Contracts/Dto/Tags/TagDtos.cs`
- Modify: `backend/src/Biber.Invoice.Contracts/Dto/Gemeinsam.cs:11`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/TagsKategorien/TagVerwaltung.cs:112-146`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Belege/Lesen/BelegAbfrageDienst.cs:548`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Korrespondenten/KorrespondentDienst.cs:428`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Suche/SuchDienst.cs:87`
- Modify: `backend/tests/Biber.Invoice.IntegrationTests/TagsKategorien/TagTests.cs`
- Modify (generiert): `docs/api/openapi.json`

**Interfaces:**
- Consumes: `Tag.IstLastschriftTag` (Task 1).
- Produces:
  - `TagDto(Guid Id, string Name, string Farbe, bool IstInbox, bool IstZahlungsTag, bool IstLastschriftTag, bool IstSystem, MatchingDto Matching, int AnzahlBelege)`
  - `TagAendernDto(string Name, string Farbe, bool IstInbox, bool IstZahlungsTag, bool IstLastschriftTag, MatchingDto Matching)`
  - `TagKurzDto(Guid Id, string Name, string Farbe, bool IstInbox, bool IstZahlungsTag, bool IstLastschriftTag, bool IstSystem)`
  - JSON-Feld `istLastschriftTag` in allen drei.

- [ ] **Step 1: Failing Tests schreiben**

In `backend/tests/Biber.Invoice.IntegrationTests/TagsKategorien/TagTests.cs` den Helfer `Dto` ersetzen:

```csharp
    private static TagAendernDto Dto(
        string name, bool inbox = false, bool zahlung = false, MatchingDto? matching = null, bool lastschrift = false) =>
        new(name, "gruen", inbox, zahlung, lastschrift, matching ?? OhneRegel);
```

Nach dem Test `Zweiter_Inbox_Tag_nimmt_dem_ersten_das_Kennzeichen` einfügen:

```csharp
    [Fact]
    public async Task Zahlungs_und_Lastschrift_Tag_zugleich_ergibt_400()
    {
        var antwort = await Client.PostJsonAsync(ApiRouten.Tags.Liste, Dto("Beides", zahlung: true, lastschrift: true));

        antwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Zweiter_Lastschrift_Tag_nimmt_dem_ersten_das_Kennzeichen()
    {
        var erster = await AnlegenAsync(Dto("Lastschrift", lastschrift: true));
        var zweiter = await AnlegenAsync(Dto("SEPA", lastschrift: true));

        var liste = await ListeAsync();

        erster.IstLastschriftTag.ShouldBeTrue();
        liste.Where(t => t.IstLastschriftTag).ShouldHaveSingleItem().Id.ShouldBe(zweiter.Id);
    }
```

- [ ] **Step 2: Tests laufen lassen, sie müssen fehlschlagen**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~TagTests"`
Expected: Build-Fehler, `TagAendernDto` hat keinen Konstruktor mit 6 Argumenten.

- [ ] **Step 3: DTOs erweitern**

`backend/src/Biber.Invoice.Contracts/Dto/Tags/TagDtos.cs`:

```csharp
public sealed record TagDto(
    Guid Id,
    string Name,
    string Farbe,
    bool IstInbox,
    bool IstZahlungsTag,
    bool IstLastschriftTag,
    bool IstSystem,
    MatchingDto Matching,
    int AnzahlBelege);

public sealed record TagAendernDto(
    string Name, string Farbe, bool IstInbox, bool IstZahlungsTag, bool IstLastschriftTag, MatchingDto Matching);
```

`backend/src/Biber.Invoice.Contracts/Dto/Gemeinsam.cs:11`:

```csharp
public sealed record TagKurzDto(
    Guid Id, string Name, string Farbe, bool IstInbox, bool IstZahlungsTag, bool IstLastschriftTag, bool IstSystem);
```

- [ ] **Step 4: TagVerwaltung anpassen**

In `TagVerwaltung.cs` die Prüfung `if (dto.IstInbox && dto.IstZahlungsTag) { … }` (Zeilen 112–115) ersetzen:

```csharp
        var sonderformen = (dto.IstInbox ? 1 : 0) + (dto.IstZahlungsTag ? 1 : 0) + (dto.IstLastschriftTag ? 1 : 0);
        if (sonderformen > 1)
        {
            return Fehler.Ungueltig(
                dto.IstLastschriftTag ? "istLastschriftTag" : "istZahlungsTag",
                "Ein Tag hat höchstens eine Sonderform: Inbox, Zahlung oder Lastschrift.");
        }
```

Nach dem Block `if (dto.IstInbox) { … }` (Zeilen 128–132) einfügen:

```csharp
        if (dto.IstLastschriftTag)
        {
            var bisherige = await db.Tags.Where(t => t.Id != tag.Id && t.IstLastschriftTag).ToListAsync(ct);
            bisherige.ForEach(t => t.IstLastschriftTag = false);
        }
```

Nach `tag.IstZahlungsTag = dto.IstZahlungsTag;` einfügen:

```csharp
        tag.IstLastschriftTag = dto.IstLastschriftTag;
```

`ZuDto` ersetzen:

```csharp
    private static TagDto ZuDto(Tag t, int anzahl) =>
        new(t.Id, t.Name, t.Farbe, t.IstInbox, t.IstZahlungsTag, t.IstLastschriftTag, t.IstSystem,
            MatchingPruefung.ZuDto(t.Matching), anzahl);
```

- [ ] **Step 5: TagKurzDto-Projektionen anpassen**

In `BelegAbfrageDienst.cs:548`, `KorrespondentDienst.cs:428` und `SuchDienst.cs:87` steht jeweils
`new TagKurzDto(t.Tag!.Id, t.Tag.Name, t.Tag.Farbe, t.Tag.IstInbox, t.Tag.IstZahlungsTag, t.Tag.IstSystem)`. Ersetzen durch:

```csharp
new TagKurzDto(t.Tag!.Id, t.Tag.Name, t.Tag.Farbe, t.Tag.IstInbox, t.Tag.IstZahlungsTag, t.Tag.IstLastschriftTag, t.Tag.IstSystem)
```

Run: `dotnet build backend/Biber.Invoice.sln`
Expected: `Build succeeded`. Meldet der Build weitere Aufrufe von `TagDto`, `TagAendernDto` oder `TagKurzDto`
(z. B. in anderen Tests), dort das neue Argument an derselben Stelle ergänzen (`false` in Tests).

- [ ] **Step 6: OpenAPI-Vertrag neu erzeugen**

Run: `BIBER_OPENAPI_SCHREIBEN=1 dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests`
Expected: grün; `git diff --stat docs/api/openapi.json` zeigt Änderungen mit `istLastschriftTag`.

- [ ] **Step 7: Tests laufen lassen, sie müssen grün sein**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~TagTests"`
Expected: grün.

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests`
Expected: grün.

- [ ] **Step 8: Commit**

```bash
git add backend/src/Biber.Invoice.Contracts/Dto/Tags/TagDtos.cs backend/src/Biber.Invoice.Contracts/Dto/Gemeinsam.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/TagsKategorien/TagVerwaltung.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Belege/Lesen/BelegAbfrageDienst.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Korrespondenten/KorrespondentDienst.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Suche/SuchDienst.cs \
  backend/tests/Biber.Invoice.IntegrationTests/TagsKategorien/TagTests.cs docs/api/openapi.json
git commit -m "Lastschrift: Sonderform Lastschrift-Tag in der Tag-API" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Weitere Dateien, die Step 5 angepasst hat, ebenfalls stagen.

---

### Task 4: Einzugsdatum als Fälligkeit erkennen

**Files:**
- Modify: `backend/src/Biber.Invoice.Domain/Regeln/ZahlungszielErkenner.cs`
- Modify: `backend/tests/Biber.Invoice.UnitTests/Regeln/ZahlungszielErkennerTests.cs`

**Interfaces:**
- Consumes: nichts Neues.
- Produces: `ZahlungszielErkenner.Faelligkeit(string text, DateOnly? rechnungsdatum)` liefert zusätzlich das
  Abbuchungsdatum; Signatur unverändert.

- [ ] **Step 1: Failing Tests schreiben**

In `ZahlungszielErkennerTests.cs` (Rechnungsdatum der Klasse: 2026-10-07) ergänzen:

```csharp
    [Theory]
    [InlineData("Der Betrag wird am 30.11.2026 per Lastschrift eingezogen.", 2026, 11, 30)]
    [InlineData("Die Belastung erfolgt frühestens am\n03.11.26.", 2026, 11, 3)]
    [InlineData("Abbuchung am 30.11.2026", 2026, 11, 30)]
    [InlineData("Der Einzug erfolgt am 30.11.2026", 2026, 11, 30)]
    public void Einzugsdatum_gilt_als_Faelligkeit(string text, int jahr, int monat, int tag)
    {
        ZahlungszielErkenner.Faelligkeit(text, Rechnungsdatum).ShouldBe(new DateOnly(jahr, monat, tag));
    }

    [Fact]
    public void Einzugsdatum_vor_dem_Rechnungsdatum_zaehlt_nicht()
    {
        ZahlungszielErkenner.Faelligkeit("Lastschriftmandat erteilt am 01.03.2020", Rechnungsdatum).ShouldBeNull();
    }
```

Der vorhandene Negativ-Fall „Leistung vom 01.10.2026 bis 31.10.2026, Zahlung per Lastschrift“ bleibt unverändert.

- [ ] **Step 2: Tests laufen lassen, sie müssen fehlschlagen**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~ZahlungszielErkennerTests"`
Expected: FAIL in `Einzugsdatum_gilt_als_Faelligkeit` (4 Fälle), Ergebnis `null` statt des Datums.

- [ ] **Step 3: Erkenner erweitern**

In `ZahlungszielErkenner.cs` zwei neue Regexes neben den vorhandenen `[GeneratedRegex]`-Methoden:

```csharp
    /// <summary>Wörter, nach denen ein Abbuchungsdatum auf der nächsten Zeile stehen kann.</summary>
    [GeneratedRegex(@"einzug|eingezogen|abbuchung|abgebucht|belastung|belastet|lastschrift", RegexOptions.IgnoreCase)]
    private static partial Regex EinzugWort();

    /// <summary>
    /// „Einzug/Abbuchung/Belastung/Lastschrift … am TT.MM.JJJJ“ oder „am TT.MM.JJJJ … eingezogen/abgebucht/belastet“.
    /// </summary>
    [GeneratedRegex(
        @"(?:\b(?:einzug|abbuchung|belastung|lastschrift)\w*\b(?:\W+\w+){0,4}?\W+am\s+|\bam\s+(?=\d{1,2}\.\s?\d{1,2}\.\s?(?:\d{4}|\d{2})(?!\d)\s+(?:\w+\s+){0,4}?(?:eingezogen|abgebucht|belastet)\b))(?<tag>\d{1,2})\.\s?(?<monat>\d{1,2})\.\s?(?<jahr>\d{4}|\d{2})(?!\d)",
        RegexOptions.IgnoreCase)]
    private static partial Regex EinzugDatumMuster();
```

In `Faelligkeit` die Bedingung für die Folgezeile erweitern. Vorher:

```csharp
if (frist is null && i + 1 < zeilen.Length && ZahlungsWort().IsMatch(zeilen[i]) && !SatzEnde().IsMatch(zeilen[i]))
```

Nachher:

```csharp
if (frist is null && i + 1 < zeilen.Length
    && (ZahlungsWort().IsMatch(zeilen[i]) || EinzugWort().IsMatch(zeilen[i]))
    && !SatzEnde().IsMatch(zeilen[i]))
```

In `AusZeile` in der Schleife `foreach (var satz in SatzTrenner().Split(zeile))` als erste Anweisung, also vor
`if (!ZahlungsWort()… && !NettoFrist()…) continue;`:

```csharp
            foreach (Match m in EinzugDatumMuster().Matches(satz))
            {
                if (Datum(m) is { } datum && (rechnungsdatum is not { } r || (datum >= r && datum <= r.AddYears(1))))
                {
                    ergebnis = Spaeter(ergebnis, datum);
                }
            }
```

`Datum(m)` liest die Gruppen `tag`, `monat` und `jahr`; die Gruppe `monatsname` fehlt in diesem Muster, deshalb
nimmt `Datum` den Zweig über `monat`.

- [ ] **Step 4: Tests laufen lassen, sie müssen grün sein**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~ZahlungszielErkennerTests"`
Expected: grün, auch alle vorhandenen Fälle.

- [ ] **Step 5: Commit**

```bash
git add backend/src/Biber.Invoice.Domain/Regeln/ZahlungszielErkenner.cs \
  backend/tests/Biber.Invoice.UnitTests/Regeln/ZahlungszielErkennerTests.cs
git commit -m "Lastschrift: Abbuchungsdatum als Fälligkeit erkennen" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Lastschrift aus der E-Rechnung taggen

**Files:**
- Modify: `backend/src/Biber.Invoice.Domain/Pipeline/ExtraktionsErgebnis.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/ERechnungParser.cs:175`
- Modify: `backend/src/Biber.Invoice.Contracts/Dienste/IZuordnungsDienst.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Zuordnung/ZuordnungsDienst.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Zuordnung/ZuordnungSchritt.cs`
- Modify: `backend/tests/Biber.Invoice.UnitTests/Pipeline/ERechnungParserTests.cs`
- Create: `backend/tests/Biber.Invoice.IntegrationTests/Pipeline/LastschriftZuordnungTests.cs`

**Interfaces:**
- Consumes: `Tag.IstLastschriftTag` (Task 1), `LastschriftMuster.Standard` (Task 1).
- Produces: `ExtraktionsErgebnis.Lastschrift` (`bool`, init); `IZuordnungsDienst.LastschriftTagSetzenAsync(Beleg beleg, CancellationToken ct)`.

- [ ] **Step 1: Failing Parser-Test schreiben**

In `ERechnungParserTests.cs` ergänzen:

```csharp
    [Fact]
    public void Zahlungsart_Lastschrift_wird_erkannt()
    {
        var pfad = Path.Combine(AppContext.BaseDirectory, "Testdateien", "erechnung", "xrechnung-cii.xml");
        var xml = File.ReadAllText(pfad).Replace("<ram:TypeCode>58</ram:TypeCode>", "<ram:TypeCode>59</ram:TypeCode>");

        var lastschrift = _parser.Parsen(Encoding.UTF8.GetBytes(xml));
        var ueberweisung = Lesen("xrechnung-cii.xml");

        lastschrift.Lastschrift.ShouldBeTrue();
        ueberweisung.Lastschrift.ShouldBeFalse();
    }
```

- [ ] **Step 2: Failing Pipeline-Tests schreiben**

`backend/tests/Biber.Invoice.IntegrationTests/Pipeline/LastschriftZuordnungTests.cs`:

```csharp
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Domain.Regeln;
using Biber.Invoice.Infrastructure.Module.Zuordnung;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Pipeline;

[Collection("Api")]
public sealed class LastschriftZuordnungTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private Tag _lastschrift = null!;

    public async Task InitializeAsync()
    {
        await fabrik.ZuruecksetzenAsync();
        var tag = Testdaten.Tag("Lastschrift", "lila");
        tag.IstLastschriftTag = true;
        tag.Matching = new Matching { Algorithmus = MatchingAlgorithmus.Regex, Muster = LastschriftMuster.Standard };
        _lastschrift = await fabrik.SpeichernAsync(tag);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task E_Rechnung_mit_Lastschrift_bekommt_den_Tag_auch_ohne_Text()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Rechnung Strom November"));

        await SchrittAsync(beleg.Id, lastschrift: true);

        (await TagIdsAsync(beleg.Id)).ShouldBe([_lastschrift.Id]);
    }

    [Fact]
    public async Task Ohne_Kennzeichen_und_ohne_Text_kein_Tag()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Rechnung Strom November"));

        await SchrittAsync(beleg.Id, lastschrift: false);

        (await TagIdsAsync(beleg.Id)).ShouldBeEmpty();
    }

    [Fact]
    public async Task Tag_aus_dem_Text_wird_nicht_doppelt_gesetzt()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Der Betrag wird per SEPA-Lastschrift eingezogen."));

        await SchrittAsync(beleg.Id, lastschrift: true);

        (await TagIdsAsync(beleg.Id)).ShouldBe([_lastschrift.Id]);
    }

    [Fact]
    public async Task Ohne_Lastschrift_Tag_bleibt_der_Beleg_ungetaggt()
    {
        using (var scope = fabrik.ErzeugeScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
            await db.Tags.Where(t => t.Id == _lastschrift.Id).ExecuteDeleteAsync();
        }

        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Rechnung Strom November"));

        await SchrittAsync(beleg.Id, lastschrift: true);

        (await TagIdsAsync(beleg.Id)).ShouldBeEmpty();
    }

    private async Task SchrittAsync(Guid belegId, bool lastschrift)
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        var schritt = scope.ServiceProvider.GetServices<IPipelineSchritt>().OfType<ZuordnungSchritt>().Single();
        var kontext = new VerarbeitungsKontext
        {
            Vorgang = new ImportVorgang(),
            Beleg = await db.Belege.SingleAsync(b => b.Id == belegId),
            DateiPfad = "",
            Dateiname = "",
            Extraktion = new ExtraktionsErgebnis { Lastschrift = lastschrift },
        };

        await schritt.AusfuehrenAsync(kontext, CancellationToken.None);
        await db.SaveChangesAsync();
    }

    private async Task<List<Guid>> TagIdsAsync(Guid belegId)
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        return await db.BelegTags.AsNoTracking().Where(t => t.BelegId == belegId).Select(t => t.TagId).ToListAsync();
    }
}
```

- [ ] **Step 3: Tests laufen lassen, sie müssen fehlschlagen**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~ERechnungParserTests"`
Expected: Build-Fehler „'ExtraktionsErgebnis' does not contain a definition for 'Lastschrift'“.

- [ ] **Step 4: Feld und Parser ergänzen**

In `ExtraktionsErgebnis.cs` (sealed record mit init-Properties):

```csharp
    /// <summary>E-Rechnung mit Zahlungsart Lastschrift (UNTDID 4461: 49, 59).</summary>
    public bool Lastschrift { get; init; }
```

In `ERechnungParser.cs` nach `Skonto = Skonto(r),` (Zeile 175):

```csharp
            Lastschrift = IstLastschrift(r),
```

und als neue Methode:

```csharp
    private static bool IstLastschrift(InvoiceDescriptor r) =>
        r.PaymentMeans?.TypeCode is PaymentMeansTypeCodes.SEPADirectDebit or PaymentMeansTypeCodes.DirectDebit;
```

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~ERechnungParserTests"`
Expected: grün.

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~LastschriftZuordnungTests"`
Expected: FAIL in `E_Rechnung_mit_Lastschrift_bekommt_den_Tag_auch_ohne_Text` (keine Tags gesetzt).

- [ ] **Step 5: Zuordnung erweitern**

In `IZuordnungsDienst.cs`:

```csharp
    /// <summary>Setzt den Lastschrift-Tag, falls es einen gibt und der Beleg ihn noch nicht hat; speichert nicht.</summary>
    Task LastschriftTagSetzenAsync(Beleg beleg, CancellationToken ct);
```

In `ZuordnungsDienst.cs` (Konstruktor `BiberDbContext db, TimeProvider zeit`):

```csharp
    public async Task LastschriftTagSetzenAsync(Beleg beleg, CancellationToken ct)
    {
        var tag = await db.Tags.FirstOrDefaultAsync(t => t.IstLastschriftTag, ct);
        if (tag is null
            || beleg.Tags.Any(t => t.TagId == tag.Id)
            || await db.BelegTags.AnyAsync(t => t.BelegId == beleg.Id && t.TagId == tag.Id, ct))
        {
            return;
        }

        beleg.Tags.Add(new BelegTag { BelegId = beleg.Id, TagId = tag.Id, GesetztAm = zeit.GetUtcNow(), GesetztVonId = null });
    }
```

`ZuordnungSchritt.cs` ersetzen:

```csharp
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Domain.Pipeline;

namespace Biber.Invoice.Infrastructure.Module.Zuordnung;

/// <summary>
/// Schritt 7: Kategorie und Tags über Default-Kategorie und Matching-Regeln. Meldet die E-Rechnung die Zahlungsart
/// Lastschrift, setzt der Schritt zusätzlich den Lastschrift-Tag, unabhängig vom Text.
/// </summary>
public sealed class ZuordnungSchritt(IZuordnungsDienst zuordnung) : IPipelineSchritt
{
    public int Reihenfolge => SchrittReihenfolge.Zuordnung;

    public string Name => "Zuordnung";

    public async Task<SchrittErgebnis> AusfuehrenAsync(VerarbeitungsKontext kontext, CancellationToken ct)
    {
        await zuordnung.ZuordnenAsync(kontext.Beleg, ct);
        if (kontext.Extraktion?.Lastschrift == true)
        {
            await zuordnung.LastschriftTagSetzenAsync(kontext.Beleg, ct);
        }

        return SchrittErgebnis.Weiter;
    }
}
```

- [ ] **Step 6: Tests laufen lassen, sie müssen grün sein**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~LastschriftZuordnungTests|FullyQualifiedName~ZuordnungTests"`
Expected: grün.

- [ ] **Step 7: Commit**

```bash
git add backend/src/Biber.Invoice.Domain/Pipeline/ExtraktionsErgebnis.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/ERechnung/ERechnungParser.cs \
  backend/src/Biber.Invoice.Contracts/Dienste/IZuordnungsDienst.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Zuordnung/ZuordnungsDienst.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Zuordnung/ZuordnungSchritt.cs \
  backend/tests/Biber.Invoice.UnitTests/Pipeline/ERechnungParserTests.cs \
  backend/tests/Biber.Invoice.IntegrationTests/Pipeline/LastschriftZuordnungTests.cs
git commit -m "Lastschrift: Zahlungsart der E-Rechnung setzt den Lastschrift-Tag" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Zahlstatus in Belegliste, Detail, Suche und Korrespondent

**Files:**
- Modify: `backend/src/Biber.Invoice.Contracts/Dto/Einstellungen/EinstellungenDtos.cs:18-27`
- Modify: `backend/src/Biber.Invoice.Contracts/Dto/Belege/BelegLeseDtos.cs:39,86`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Belege/Lesen/BelegAbfragen.cs` (ganz)
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Belege/Lesen/BelegAbfrageDienst.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Suche/SuchDienst.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Korrespondenten/KorrespondentDienst.cs` (Konstruktor, `LetzteBelegeAsync`)
- Create: `backend/tests/Biber.Invoice.IntegrationTests/Belege/LastschriftTests.cs`
- Modify (generiert): `docs/api/openapi.json`

**Interfaces:**
- Consumes: `ZahlstatusRegel` (Task 2), `TagKurzDto.IstLastschriftTag` (Task 3).
- Produces:
  - `AllgemeinEinstellungen.LastschriftModus` (`LastschriftModus`, init, Vorgabe `SofortBezahlt`), JSON `lastschriftModus`.
  - `BelegListeneintragDto` und `BelegDetailDto` mit letztem Feld `Zahlstatus? Zahlstatus`, JSON `zahlstatus`.
  - `BelegAbfragen.MitZahlstatus(this IQueryable<Beleg>, Zahlstatus? status, LastschriftModus modus, DateOnly heute)`,
    `NurBezahlte(modus, heute)`, `NurWirdEingezogen(modus, heute)`; `NurOffene()`, `NurUeberfaellige(heute)`, `MitAnsicht(ansicht, heute)` behalten ihre Signatur.
  - Query-Filter `zahlstatus=WirdEingezogen` an `GET /api/belege`.

- [ ] **Step 1: Failing Integrationstests schreiben**

`backend/tests/Biber.Invoice.IntegrationTests/Belege/LastschriftTests.cs`:

```csharp
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Contracts.Dto.Einstellungen;
using Biber.Invoice.Contracts.Dto.Korrespondenten;
using Biber.Invoice.Contracts.Dto.Sonstiges;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Belege;

/// <summary>
/// Sechs Belege eines Korrespondenten am 30.11.2026: drei mit Lastschrift-Tag (Fälligkeit gestern, in zwei Wochen,
/// keine), einer offen, einer überfällig, einer mit Zahlungs-Tag.
/// </summary>
[Collection("Api")]
public sealed class LastschriftTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private static readonly DateTimeOffset Jetzt = new(2026, 11, 30, 10, 0, 0, TimeSpan.Zero);

    private Guid _korrespondent;
    private Guid _vergangen;
    private Guid _kuenftig;
    private Guid _ohneDatum;
    private Guid _offen;
    private Guid _ueberfaellig;
    private Guid _bezahlt;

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

        _korrespondent = (await fabrik.SpeichernAsync(Testdaten.Korrespondent("Stadtwerke"))).Id;
        var lastschrift = Testdaten.Tag("Lastschrift", "lila");
        lastschrift.IstLastschriftTag = true;
        var bezahlt = Testdaten.Tag("bezahlt", "gruen");
        bezahlt.IstZahlungsTag = true;
        await fabrik.SpeichernAsync(lastschrift);
        await fabrik.SpeichernAsync(bezahlt);

        _vergangen = await BelegAsync("LS-1", new(2026, 11, 1), new(2026, 11, 29), lastschrift.Id);
        _kuenftig = await BelegAsync("LS-4711", new(2026, 11, 20), new(2026, 12, 15), lastschrift.Id, brutto: 50m);
        _ohneDatum = await BelegAsync("LS-3", new(2026, 11, 2), null, lastschrift.Id);
        _offen = await BelegAsync("RE-1", new(2026, 11, 3), new(2026, 12, 15));
        _ueberfaellig = await BelegAsync("RE-2", new(2026, 10, 1), new(2026, 11, 1));
        _bezahlt = await BelegAsync("RE-3", new(2026, 10, 2), new(2026, 10, 20), bezahlt.Id);
    }

    public Task DisposeAsync() => ModusAsync(LastschriftModus.SofortBezahlt);

    [Fact]
    public async Task Sofort_bezahlt_Lastschrift_Belege_gelten_als_bezahlt()
    {
        var liste = await ListeAsync();

        Status(liste, _vergangen).ShouldBe(Zahlstatus.Bezahlt);
        Status(liste, _kuenftig).ShouldBe(Zahlstatus.Bezahlt);
        Status(liste, _ohneDatum).ShouldBe(Zahlstatus.Bezahlt);
        Status(liste, _offen).ShouldBe(Zahlstatus.Offen);
        Status(liste, _ueberfaellig).ShouldBe(Zahlstatus.Ueberfaellig);
        Status(liste, _bezahlt).ShouldBe(Zahlstatus.Bezahlt);
        liste.Eintraege.Single(e => e.Id == _kuenftig).Tags.ShouldHaveSingleItem().IstLastschriftTag.ShouldBeTrue();
        Ids(await ListeAsync("zahlstatus=Bezahlt")).ShouldBe([_vergangen, _kuenftig, _ohneDatum, _bezahlt], ignoreOrder: true);
        Ids(await ListeAsync("zahlstatus=WirdEingezogen")).ShouldBeEmpty();
    }

    [Fact]
    public async Task Wird_eingezogen_bis_zur_Faelligkeit_danach_bezahlt()
    {
        await ModusAsync(LastschriftModus.WirdEingezogen);

        var liste = await ListeAsync();

        Status(liste, _kuenftig).ShouldBe(Zahlstatus.WirdEingezogen);
        liste.Eintraege.Single(e => e.Id == _kuenftig).Ueberfaellig.ShouldBeFalse();
        Status(liste, _vergangen).ShouldBe(Zahlstatus.Bezahlt);
        Status(liste, _ohneDatum).ShouldBe(Zahlstatus.Bezahlt);
        Ids(await ListeAsync("zahlstatus=WirdEingezogen")).ShouldBe([_kuenftig]);
        Ids(await ListeAsync("zahlstatus=Bezahlt")).ShouldBe([_vergangen, _ohneDatum, _bezahlt], ignoreOrder: true);
    }

    [Theory]
    [InlineData(LastschriftModus.SofortBezahlt)]
    [InlineData(LastschriftModus.WirdEingezogen)]
    public async Task Offen_und_ueberfaellig_ohne_Lastschrift_Belege(LastschriftModus modus)
    {
        await ModusAsync(modus);

        var zaehler = (await fabrik.ErzeugeClient().GetJsonAsync<BelegZaehlerDto>(ApiRouten.Belege.Zaehler)).ShouldNotBeNull();

        zaehler.Offen.ShouldBe(2);
        zaehler.Ueberfaellig.ShouldBe(1);
        Ids(await ListeAsync("zahlstatus=Offen")).ShouldBe([_offen, _ueberfaellig], ignoreOrder: true);
    }

    [Fact]
    public async Task Detail_Suche_und_Korrespondent_zeigen_wird_eingezogen()
    {
        await ModusAsync(LastschriftModus.WirdEingezogen);
        var client = fabrik.ErzeugeClient();

        var detail = (await client.GetJsonAsync<BelegDetailDto>(
            ApiRouten.Belege.Einzeln.Replace("{id}", _kuenftig.ToString()))).ShouldNotBeNull();
        var suche = (await client.GetJsonAsync<SuchergebnisDto>($"{ApiRouten.Suche.Global}?q=LS-4711")).ShouldNotBeNull();
        var korrespondent = (await client.GetJsonAsync<KorrespondentDetailDto>(
            ApiRouten.Korrespondenten.Einzeln.Replace("{id}", _korrespondent.ToString()))).ShouldNotBeNull();

        detail.Zahlstatus.ShouldBe(Zahlstatus.WirdEingezogen);
        suche.Belege.ShouldHaveSingleItem().Zahlstatus.ShouldBe(Zahlstatus.WirdEingezogen);
        korrespondent.LetzteBelege[0].Id.ShouldBe(_kuenftig);
        korrespondent.LetzteBelege[0].Zahlstatus.ShouldBe(Zahlstatus.WirdEingezogen);
    }

    private async Task<Guid> BelegAsync(string nummer, DateOnly datum, DateOnly? faellig, Guid? tag = null, decimal brutto = 119m)
    {
        var beleg = Testdaten.Beleg(rechnungsnummer: nummer, rechnungsdatum: datum, brutto: brutto, korrespondentId: _korrespondent);
        beleg.Faelligkeitsdatum = faellig;
        if (tag is { } t)
        {
            beleg.Tags = [new BelegTag { BelegId = beleg.Id, TagId = t, GesetztAm = Jetzt }];
        }

        await fabrik.SpeichernAsync(beleg);
        return beleg.Id;
    }

    private async Task ModusAsync(LastschriftModus modus)
    {
        using var scope = fabrik.ErzeugeScope();
        var einstellungen = scope.ServiceProvider.GetRequiredService<IEinstellungen>();
        var allgemein = await einstellungen.LesenAsync<AllgemeinEinstellungen>(CancellationToken.None);
        await einstellungen.SpeichernAsync(allgemein with { LastschriftModus = modus }, CancellationToken.None);
    }

    private async Task<BelegListeDto> ListeAsync(string query = "") =>
        (await fabrik.ErzeugeClient().GetJsonAsync<BelegListeDto>($"{ApiRouten.Belege.Liste}?{query}")).ShouldNotBeNull();

    private static Zahlstatus? Status(BelegListeDto liste, Guid id) => liste.Eintraege.Single(e => e.Id == id).Zahlstatus;

    private static List<Guid> Ids(BelegListeDto liste) => liste.Eintraege.Select(e => e.Id).ToList();
}
```

- [ ] **Step 2: Tests laufen lassen, sie müssen fehlschlagen**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~LastschriftTests"`
Expected: Build-Fehler, `AllgemeinEinstellungen` hat kein `LastschriftModus` und `BelegListeneintragDto` kein `Zahlstatus`.

- [ ] **Step 3: Einstellung und DTO-Felder ergänzen**

In `EinstellungenDtos.cs` in `AllgemeinEinstellungen` nach `InboxTagId`:

```csharp
    /// <summary>Ob Belege mit Lastschrift-Tag sofort als bezahlt gelten oder bis zur Fälligkeit „wird eingezogen“.</summary>
    public LastschriftModus LastschriftModus { get; init; } = LastschriftModus.SofortBezahlt;
```

In `BelegLeseDtos.cs` beide Records am Ende erweitern (`using Biber.Invoice.Domain.Enums;` ergänzen, falls er fehlt):

```csharp
    SkontoDto? Skonto,
    Zahlstatus? Zahlstatus);
```

(einmal in `BelegListeneintragDto` nach Zeile 39, einmal in `BelegDetailDto` nach Zeile 86).

- [ ] **Step 4: BelegAbfragen auf die Regel umstellen**

`BelegAbfragen.cs` vollständig ersetzen:

```csharp
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Regeln;

namespace Biber.Invoice.Infrastructure.Module.Belege.Lesen;

/// <summary>
/// Fachbegriffe der Belegliste als wiederverwendbare Filter. Die Zahlstatus-Regel steht in
/// <see cref="ZahlstatusRegel"/>: offen = weder Zahlungs- noch Lastschrift-Tag, überfällig = offen und Fälligkeit vor
/// heute, Dubletten zählen weder als offen noch als überfällig. Ob ein Lastschrift-Beleg bezahlt ist oder noch
/// eingezogen wird, hängt vom <see cref="LastschriftModus"/> ab; offen und überfällig hängen nicht davon ab.
/// </summary>
public static class BelegAbfragen
{
    /// <summary>Belege, die die Liste überhaupt zeigt: fertig verarbeitet oder mit Fehler abgebrochen.</summary>
    public static IQueryable<Beleg> Grundmenge(this IQueryable<Beleg> belege) =>
        belege.Where(b => b.Status == BelegStatus.Fertig || b.Status == BelegStatus.Fehler);

    public static IQueryable<Beleg> OhneDubletten(this IQueryable<Beleg> belege) =>
        belege.Where(b => b.DuplikatVonId == null);

    public static IQueryable<Beleg> NurBezahlte(this IQueryable<Beleg> belege, LastschriftModus modus, DateOnly heute) =>
        belege.Where(ZahlstatusRegel.Bezahlt(modus, heute));

    public static IQueryable<Beleg> NurWirdEingezogen(this IQueryable<Beleg> belege, LastschriftModus modus, DateOnly heute) =>
        belege.Where(ZahlstatusRegel.WirdEingezogen(modus, heute));

    public static IQueryable<Beleg> NurOffene(this IQueryable<Beleg> belege) =>
        belege.Where(ZahlstatusRegel.Offen());

    public static IQueryable<Beleg> NurUeberfaellige(this IQueryable<Beleg> belege, DateOnly heute) =>
        belege.Where(ZahlstatusRegel.Ueberfaellig(heute));

    public static IQueryable<Beleg> NurInbox(this IQueryable<Beleg> belege) =>
        belege.Where(b => b.Tags.Any(t => t.Tag!.IstInbox));

    public static IQueryable<Beleg> NurZuPruefen(this IQueryable<Beleg> belege) =>
        belege.Where(b => b.Tags.Any(t => t.TagId == SystemIds.TagZuPruefen));

    public static IQueryable<Beleg> MitAnsicht(this IQueryable<Beleg> belege, BelegAnsicht ansicht, DateOnly heute) => ansicht switch
    {
        BelegAnsicht.Inbox => belege.NurInbox(),
        BelegAnsicht.ZuPruefen => belege.NurZuPruefen(),
        BelegAnsicht.Offen => belege.NurOffene(),
        BelegAnsicht.Ueberfaellig => belege.NurUeberfaellige(heute),
        _ => belege,
    };

    public static IQueryable<Beleg> MitZahlstatus(
        this IQueryable<Beleg> belege, Zahlstatus? status, LastschriftModus modus, DateOnly heute) => status switch
    {
        Zahlstatus.Offen => belege.NurOffene(),
        Zahlstatus.Bezahlt => belege.NurBezahlte(modus, heute),
        Zahlstatus.Ueberfaellig => belege.NurUeberfaellige(heute),
        Zahlstatus.WirdEingezogen => belege.NurWirdEingezogen(modus, heute),
        _ => belege,
    };
}
```

`SkontoHinweisJob` (Zeile 43) nutzt `NurOffene()` und lässt Lastschrift-Belege damit ab jetzt weg. Das ist gewollt
(Spec: Skonto gilt nur für offene Belege).

- [ ] **Step 5: BelegAbfrageDienst anpassen**

In `BelegAbfrageDienst.cs` (Konstruktor `BiberDbContext db, IEinstellungen einstellungen, TimeProvider zeit`):

1. using `Biber.Invoice.Domain.Regeln` ergänzen (der vorhandene `…FachlicheDublette.Domain.Regeln` ist ein anderer Namespace).
2. Neue Methode:

```csharp
    private async Task<LastschriftModus> ModusAsync(CancellationToken ct) =>
        (await einstellungen.LesenAsync<AllgemeinEinstellungen>(ct)).LastschriftModus;
```

3. `Filtern` (Zeile 414) bekommt den Parameter `modus`:

```csharp
    private IQueryable<Beleg> Filtern(BelegFilterDto filter, DateOnly heute, LastschriftModus modus)
```

   und die Zahlstatus-Zeile (Zeile ~463) wird zu:

```csharp
        abfrage = abfrage.MitZahlstatus(filter.Zahlstatus, modus, heute);
```

   (Variablenname wie vorhanden.)
4. `Eintrag` (Zeilen 560–593) vollständig ersetzen:

```csharp
    private static BelegListeneintragDto Eintrag(ListenZeile z, DateOnly heute, LastschriftModus modus)
    {
        var tags = z.Tags.ToArray();
        var zahlstatus = ZahlstatusRegel.Ermitteln(
            tags.Any(t => t.IstZahlungsTag), tags.Any(t => t.IstLastschriftTag), z.Faelligkeitsdatum,
            z.DuplikatVonId is not null, modus, heute);
        var k = z.Korrespondent;
        return new BelegListeneintragDto(
            z.Id,
            z.Rechnungsnummer,
            k is null ? null : new VerweisDto(k.Id, k.Name),
            k is null
                ? new LogoDto(null, "?", LogoQuelle.Keine)
                : new LogoDto(
                    k.LogoPfad is null ? null : ApiRouten.Korrespondenten.Logo.Replace("{id}", k.Id.ToString(), StringComparison.Ordinal),
                    Initialen(k.Name),
                    k.LogoPfad is null ? LogoQuelle.Keine : k.LogoQuelle),
            z.Titel ?? z.Rechnungsnummer ?? k?.Name ?? "",
            z.Kategorie,
            z.Rechnungsdatum,
            z.Faelligkeitsdatum,
            zahlstatus == Zahlstatus.Ueberfaellig,
            z.Netto,
            z.Brutto,
            z.Waehrung,
            z.Seitenanzahl,
            z.Quelle,
            Format(z.ExtraktionsQuelle, z.Quelle),
            tags,
            Auszug(z.VolltextAnfang),
            z.HatVorschau ? ApiRouten.Belege.Vorschau.Replace("{id}", z.Id.ToString(), StringComparison.Ordinal) : null,
            z.DuplikatVonId is not null,
            z.Konfidenz,
            z.Leistungsdatum,
            SkontoAnzeige.Erzeugen(z.SkontoProzent, z.SkontoBis, z.SkontoBetrag, heute),
            zahlstatus);
    }
```

5. Alle Aufrufer weiterreichen:
   - `SuchenAsync` (Zeilen 35–48):

```csharp
        var heute = Heute();
        var modus = await ModusAsync(ct);
        var gefiltert = Filtern(filter, heute, modus);
```

     und Zeile 48 `zeilen.Select(z => Eintrag(z, heute, modus))`.
   - `AbrufenAsync` (Zeilen 90–91):

```csharp
        var heute = Heute();
        var modus = await ModusAsync(ct);
        var kopf = Eintrag(await db.Belege.AsNoTracking().Where(b => b.Id == id).Select(Projektion).FirstAsync(ct), heute, modus);
```

     Zeile 177: `await DublettenAsync(beleg, heute, modus, ct),`. Der `BelegDetailDto`-Konstruktor endet heute mit
     `SkontoAnzeige.Erzeugen(beleg.SkontoProzent, beleg.SkontoBis, beleg.SkontoBetrag, heute)`; dahinter als neues
     letztes Argument `, kopf.Zahlstatus`.
   - Nachbarn (Zeile 236): `Sortieren(Filtern(filter, Heute(), await ModusAsync(ct)), filter)`.
   - Ähnliche Belege (Zeilen 292–294): nach `var heute = Heute();` `var modus = await ModusAsync(ct);`, dann
     `Select(z => Eintrag(z, heute, modus))`.
   - `DublettenAsync` (Zeile 353): `private async Task<DubletteDto> DublettenAsync(Beleg beleg, DateOnly heute, LastschriftModus modus, CancellationToken ct)`;
     Zeile 382: `duplikate.Select(z => Eintrag(z, heute, modus))`.
   - Der Zähler (Zeilen 53–58) bleibt unverändert.

- [ ] **Step 6: SuchDienst und KorrespondentDienst anpassen**

`SuchDienst.cs`: Konstruktor `(BiberDbContext db, IEinstellungen einstellungen, TimeProvider zeit)`; usings
`Biber.Invoice.Contracts.Dto.Einstellungen` und `Biber.Invoice.Domain.Regeln`. In `BelegeAsync` nach `heute`
(Zeile 49):

```csharp
        var modus = (await einstellungen.LesenAsync<AllgemeinEinstellungen>(ct)).LastschriftModus;
```

Die Berechnung von `bezahlt` (Zeile 102) ersetzen:

```csharp
            var zahlstatus = ZahlstatusRegel.Ermitteln(
                z.Tags.Any(t => t.IstZahlungsTag), z.Tags.Any(t => t.IstLastschriftTag), z.Faelligkeitsdatum,
                z.DuplikatVonId is not null, modus, heute);
```

Zeile 112 (`Ueberfaellig`) → `zahlstatus == Zahlstatus.Ueberfaellig`; als letztes Argument `zahlstatus`. Heißen die
Tags in der Projektion anders als `z.Tags`, den vorhandenen Namen verwenden. Nebenwirkung: Dubletten gelten in der
Suche nicht mehr als überfällig, wie in der Belegliste.

`KorrespondentDienst.cs`: Konstruktor `(BiberDbContext db, IEinstellungen einstellungen, TimeProvider zeit)`; usings
`Biber.Invoice.Contracts.Dto.Einstellungen` und `Biber.Invoice.Domain.Regeln`. In `LetzteBelegeAsync` (Zeilen 407–470)
den Modus wie oben lesen; Zeile 445:

```csharp
            var zahlstatus = ZahlstatusRegel.Ermitteln(
                b.Tags.Any(t => t.IstZahlungsTag), b.Tags.Any(t => t.IstLastschriftTag), b.Faelligkeitsdatum,
                b.DuplikatVonId != null, modus, heute);
```

Zeile 455 (`Ueberfaellig`) → `zahlstatus == Zahlstatus.Ueberfaellig`; als letztes Argument `zahlstatus`.

Run: `dotnet build backend/Biber.Invoice.sln`
Expected: `Build succeeded`. Meldet der Build weitere Konstruktionen von `BelegListeneintragDto`/`BelegDetailDto`,
dort ebenfalls `ZahlstatusRegel.Ermitteln(…)` als letztes Argument übergeben.

- [ ] **Step 7: OpenAPI-Vertrag neu erzeugen**

Run: `BIBER_OPENAPI_SCHREIBEN=1 dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests`
Expected: grün; `docs/api/openapi.json` enthält `zahlstatus`, `lastschriftModus` und `WirdEingezogen`.

- [ ] **Step 8: Tests laufen lassen, sie müssen grün sein**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~LastschriftTests|FullyQualifiedName~BelegLeseTests|FullyQualifiedName~SucheTests|FullyQualifiedName~Korrespondent"`
Expected: grün.

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests`
Expected: grün.

- [ ] **Step 9: Commit**

```bash
git add backend/src/Biber.Invoice.Contracts/Dto/Einstellungen/EinstellungenDtos.cs \
  backend/src/Biber.Invoice.Contracts/Dto/Belege/BelegLeseDtos.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Belege/Lesen/BelegAbfragen.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Belege/Lesen/BelegAbfrageDienst.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Suche/SuchDienst.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Korrespondenten/KorrespondentDienst.cs \
  backend/tests/Biber.Invoice.IntegrationTests/Belege/LastschriftTests.cs docs/api/openapi.json
git commit -m "Lastschrift: Zahlstatus in Liste, Detail, Suche und Korrespondent, Filter „wird eingezogen“" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Offen-Summen und Dashboard

**Files:**
- Modify: `backend/src/Biber.Invoice.Contracts/Dto/Auswertung/AuswertungDtos.cs:14-28`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/AuswertungsDienst.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Korrespondenten/KorrespondentDienst.cs:100,396-405,622-628`
- Modify: `backend/tests/Biber.Invoice.IntegrationTests/Belege/LastschriftTests.cs`
- Modify (generiert): `docs/api/openapi.json`

**Interfaces:**
- Consumes: `ZahlstatusRegel` (Task 2), `AllgemeinEinstellungen.LastschriftModus` (Task 6), `LastschriftTests` (Task 6).
- Produces: `DashboardDto.WirdEingezogen` (`DashboardKennzahlDto`, nach `Ueberfaellig`), JSON `wirdEingezogen`.

- [ ] **Step 1: Failing Tests schreiben**

In `LastschriftTests.cs` den using `Biber.Invoice.Contracts.Dto.Auswertung;` ergänzen und vor den Helfern einfügen:

```csharp
    [Fact]
    public async Task Dashboard_ohne_Einzug_bei_sofort_bezahlt()
    {
        var dashboard = await DashboardAsync();

        dashboard.WirdEingezogen.Anzahl.ShouldBe(0);
        dashboard.WirdEingezogen.Betrag.ShouldBe(0m);
        dashboard.Offen.Anzahl.ShouldBe(2);
        dashboard.Ueberfaellig.Anzahl.ShouldBe(1);
    }

    [Fact]
    public async Task Dashboard_zeigt_Einzug_bei_wird_eingezogen()
    {
        await ModusAsync(LastschriftModus.WirdEingezogen);

        var dashboard = await DashboardAsync();

        dashboard.WirdEingezogen.Anzahl.ShouldBe(1);
        dashboard.WirdEingezogen.Betrag.ShouldBe(50m);
        dashboard.Offen.Anzahl.ShouldBe(2);
        dashboard.Ueberfaellig.Anzahl.ShouldBe(1);
    }

    [Theory]
    [InlineData(LastschriftModus.SofortBezahlt)]
    [InlineData(LastschriftModus.WirdEingezogen)]
    public async Task Korrespondent_zaehlt_Lastschrift_nicht_als_offen(LastschriftModus modus)
    {
        await ModusAsync(modus);

        var korrespondent = (await fabrik.ErzeugeClient().GetJsonAsync<KorrespondentDetailDto>(
            ApiRouten.Korrespondenten.Einzeln.Replace("{id}", _korrespondent.ToString()))).ShouldNotBeNull();

        korrespondent.Kennzahlen.OffenAnzahl.ShouldBe(2);
        korrespondent.Kennzahlen.OffenSumme.ShouldBe(238m);
    }

    private async Task<DashboardDto> DashboardAsync()
    {
        var antwort = await fabrik.ErzeugeClient().GetAsync($"{ApiRouten.Auswertung.Dashboard}?zeitraum=Monat");
        antwort.EnsureSuccessStatusCode();
        return (await antwort.Content.LesenAsync<DashboardDto>()).ShouldNotBeNull();
    }
```

- [ ] **Step 2: Tests laufen lassen, sie müssen fehlschlagen**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~LastschriftTests"`
Expected: Build-Fehler „'DashboardDto' does not contain a definition for 'WirdEingezogen'“.

- [ ] **Step 3: DashboardDto erweitern**

In `AuswertungDtos.cs` in `DashboardDto` nach `DashboardKennzahlDto Ueberfaellig,`:

```csharp
    DashboardKennzahlDto WirdEingezogen,
```

- [ ] **Step 4: AuswertungsDienst anpassen**

In `AuswertungsDienst.cs` (hat `einstellungen` und `HeuteAsync`) den using `Biber.Invoice.Domain.Regeln` ergänzen.

Zeile 243 (offene Rechnungen) ersetzen durch:

```csharp
        KostenBelege().Where(b => b.Belegart == Belegart.Rechnung).Where(ZahlstatusRegel.Offen());
```

Den Doc-Kommentar von `OffenAsync` (Zeile ~220) auf „offen = weder Zahlungs- noch Lastschrift-Tag, keine Dublette“
ändern.

In `DashboardAsync` nach `heute`:

```csharp
        var modus = (await einstellungen.LesenAsync<AllgemeinEinstellungen>(ct)).LastschriftModus;
```

und im `DashboardDto`-Konstruktor nach dem Argument `Ueberfaellig: …`:

```csharp
            WirdEingezogen: await WirdEingezogenAsync(heute, modus, ct),
```

Neue Methode:

```csharp
    /// <summary>Rechnungen mit Lastschrift-Tag, deren Einzug noch bevorsteht (nur im Modus „wird eingezogen“).</summary>
    private async Task<DashboardKennzahlDto> WirdEingezogenAsync(DateOnly heute, LastschriftModus modus, CancellationToken ct)
    {
        var belege = KostenBelege()
            .Where(b => b.Belegart == Belegart.Rechnung)
            .Where(ZahlstatusRegel.WirdEingezogen(modus, heute));
        return new DashboardKennzahlDto(
            await belege.CountAsync(ct), await belege.SumAsync(b => b.Brutto!.Value, ct), null, null, null);
    }
```

- [ ] **Step 5: Offen-Summe im KorrespondentDienst anpassen**

`BelegZeile` (Zeilen 622–628) ersetzen:

```csharp
    private sealed record BelegZeile(
        Guid? KorrespondentId,
        DateOnly? Rechnungsdatum,
        DateOnly? Faelligkeitsdatum,
        decimal? Brutto,
        string Waehrung,
        bool ZahlungsTag,
        bool LastschriftTag);
```

In `BelegZeilen` (Zeilen 396–405) die Projektion um `b.Tags.Any(t => t.Tag!.IstLastschriftTag)` als letztes Argument
erweitern. Zeile 100:

```csharp
        var offen = belege.Where(b => ZahlstatusRegel.IstOffen(b.ZahlungsTag, b.LastschriftTag, dublette: false)).ToList();
```

`BelegZeilen` filtert Dubletten schon heraus, deshalb `dublette: false`. Den restlichen Ausdruck der Zeile (z. B. ein
folgendes `.ToList()` oder die Summenbildung) unverändert lassen.

- [ ] **Step 6: OpenAPI-Vertrag neu erzeugen**

Run: `BIBER_OPENAPI_SCHREIBEN=1 dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests`
Expected: grün; `docs/api/openapi.json` enthält `wirdEingezogen`.

- [ ] **Step 7: Tests laufen lassen, sie müssen grün sein**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~LastschriftTests|FullyQualifiedName~Auswertung|FullyQualifiedName~Dashboard|FullyQualifiedName~Korrespondent|FullyQualifiedName~Skonto"`
Expected: grün.

- [ ] **Step 8: Commit**

```bash
git add backend/src/Biber.Invoice.Contracts/Dto/Auswertung/AuswertungDtos.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/AuswertungsDienst.cs \
  backend/src/Biber.Invoice.Infrastructure/Module/Korrespondenten/KorrespondentDienst.cs \
  backend/tests/Biber.Invoice.IntegrationTests/Belege/LastschriftTests.cs docs/api/openapi.json
git commit -m "Lastschrift: Offen-Summen ohne Lastschrift, Dashboard-Kennzahl „wird eingezogen“" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: MCP gibt den Zahlstatus aus

**Files:**
- Modify: `backend/src/Biber.Invoice.Api/Module/Mcp/BelegTools.cs:33,44,74-85,111,143-151`
- Modify: `backend/tests/Biber.Invoice.IntegrationTests/Mcp/McpTests.cs`

**Interfaces:**
- Consumes: `BelegListeneintragDto.Zahlstatus`, `BelegDetailDto.Zahlstatus`, Filter `Zahlstatus.WirdEingezogen` (Task 6).
- Produces: MCP-Feld `zahlstatus` in `belege_suchen` und `beleg_abrufen`; Status-Filter `wird_eingezogen`.

- [ ] **Step 1: Failing Test schreiben**

In `McpTests.cs` (Uhrzeit des Tests: 2026-03-15) nach `Belege_suchen_findet_Toner_und_filtert_nach_Korrespondent_und_Kategorie`:

```csharp
    [Fact]
    public async Task Belege_suchen_gibt_Zahlstatus_aus_und_filtert_wird_eingezogen()
    {
        var lastschrift = Testdaten.Tag("Lastschrift", "lila");
        lastschrift.IstLastschriftTag = true;
        await fabrik.SpeichernAsync(lastschrift);
        var eingezogen = Testdaten.Beleg(rechnungsnummer: "LS-1", volltext: "Strom");
        eingezogen.Faelligkeitsdatum = new DateOnly(2026, 4, 1);
        eingezogen.Tags = [new BelegTag { BelegId = eingezogen.Id, TagId = lastschrift.Id, GesetztAm = new DateTimeOffset(2026, 3, 15, 10, 0, 0, TimeSpan.Zero) }];
        await fabrik.SpeichernAsync(eingezogen);
        var offen = await fabrik.SpeichernAsync(Testdaten.Beleg(rechnungsnummer: "RE-1", volltext: "Toner"));
        await using var client = await ClientAsync(await TokenAsync(Rolle.Benutzer, TokenScopes.Lesen));

        var alle = await AufrufAsync(client, "belege_suchen", new());
        var gefiltert = await AufrufAsync(client, "belege_suchen", new() { ["status"] = "wird_eingezogen" });
        var detail = await AufrufAsync(client, "beleg_abrufen", new() { ["id"] = offen.Id.ToString() });

        var status = alle.GetProperty("belege").EnumerateArray()
            .ToDictionary(b => b.GetProperty("id").GetGuid(), b => b.GetProperty("zahlstatus").GetString());
        status[eingezogen.Id].ShouldBe("Bezahlt");
        status[offen.Id].ShouldBe("Offen");
        gefiltert.GetProperty("gesamt").GetInt32().ShouldBe(0);
        detail.GetProperty("zahlstatus").GetString().ShouldBe("Offen");
    }
```

Der Test prüft nur den Vorgabe-Modus `SofortBezahlt`; die Umschaltung des Modus decken die `LastschriftTests` ab.
Deshalb steht `LS-1` hier als „Bezahlt“ und der Filter `wird_eingezogen` liefert nichts.

- [ ] **Step 2: Test laufen lassen, er muss fehlschlagen**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~McpTests.Belege_suchen_gibt_Zahlstatus"`
Expected: FAIL mit `KeyNotFoundException` für `zahlstatus`.

- [ ] **Step 3: BelegTools anpassen**

In `BelegTools.cs` den using `Biber.Invoice.Domain.Enums` ergänzen (falls er fehlt).

Zeile 33, Beschreibung des Parameters `status`:

```csharp
"Status: alle, inbox, zu_pruefen, offen, ueberfaellig oder wird_eingezogen."
```

Zeile 44: `Ansicht = Ansicht(status)` ersetzen. Vor dem Filter-Objekt `var (ansicht, zahlstatus) = Status(status);`,
im Filter-Objekt:

```csharp
            Ansicht = ansicht,
            Zahlstatus = zahlstatus,
```

Die Methode `Ansicht` (Zeilen 143–151) ersetzen:

```csharp
    private static (BelegAnsicht Ansicht, Zahlstatus? Zahlstatus) Status(string? status) => status?.Trim().ToLowerInvariant() switch
    {
        null or "" or "alle" => (BelegAnsicht.Alle, null),
        "inbox" => (BelegAnsicht.Inbox, null),
        "zu_pruefen" => (BelegAnsicht.ZuPruefen, null),
        "offen" => (BelegAnsicht.Offen, null),
        "ueberfaellig" => (BelegAnsicht.Ueberfaellig, null),
        "wird_eingezogen" => (BelegAnsicht.Alle, Zahlstatus.WirdEingezogen),
        _ => throw new McpException(
            $"Unbekannter Status „{status}“. Erlaubt: alle, inbox, zu_pruefen, offen, ueberfaellig, wird_eingezogen."),
    };
```

In der Ausgabe von `belege_suchen` (anonymes Objekt, Zeilen 74–85) nach dem Fälligkeitsfeld `b.Zahlstatus,` ergänzen;
in `beleg_abrufen` (Zeile 111) nach `b.Ueberfaellig,` ebenfalls `b.Zahlstatus,`.

- [ ] **Step 4: Tests laufen lassen, sie müssen grün sein**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~McpTests"`
Expected: grün.

- [ ] **Step 5: Commit**

```bash
git add backend/src/Biber.Invoice.Api/Module/Mcp/BelegTools.cs backend/tests/Biber.Invoice.IntegrationTests/Mcp/McpTests.cs
git commit -m "Lastschrift: MCP gibt den Zahlstatus aus und filtert „wird_eingezogen“" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Frontend – Schema, Mocks und Lastschrift-Tag

**Files:**
- Modify (generiert): `frontend/src/api/schema.d.ts`
- Modify: `frontend/src/api/typen.ts:167`
- Modify: `frontend/src/mocks/fixtures/tags.ts`, `frontend/src/mocks/handlers/belege.ts:52-119`,
  `frontend/src/mocks/fixtures/belege.ts:609-620`, `frontend/src/mocks/fixtures/dashboard.ts:72`,
  `frontend/src/mocks/fixtures/einstellungen.ts:6-11`
- Modify: `frontend/src/features/tags/BearbeitenDialog.tsx:28,58,146,241`, `frontend/src/features/tags/TagTabelle.tsx`
- Modify: `frontend/src/components/auswahl/TagAuswahl.tsx:39,58,120-121`,
  `frontend/src/features/belege/liste/Massenaktionen.tsx:72`, `frontend/src/features/belege/liste/Zeilenmenue.tsx:93`
- Modify: `frontend/src/features/tags/TagsSeite.test.tsx`, `frontend/src/features/belege/liste/Zeilenmenue.test.tsx:92`,
  `frontend/src/features/belege/liste/Massenaktionen.test.tsx:123`

**Interfaces:**
- Consumes: `docs/api/openapi.json` aus Task 3, 6 und 7.
- Produces: `type LastschriftModus` in `@/api/typen`; `zahlstatusVon(beleg: BelegDetail): Zahlstatus | null` in
  `@/mocks/handlers/belege`; Mock-Tag `tagIds.ls` mit `istLastschriftTag: true`.

Alle Befehle dieses Tasks laufen im Ordner `frontend`.

- [ ] **Step 1: Schema erzeugen**

Run: `npm run gen:api`
Expected: `src/api/schema.d.ts` enthält `istLastschriftTag`, `zahlstatus`, `wirdEingezogen`, `LastschriftModus`.

Run: `npm run typecheck`
Expected: Fehler in den Mocks (`istLastschriftTag`, `zahlstatus`, `wirdEingezogen` fehlen), in `TagAuswahl.tsx` und in
`BearbeitenDialog.tsx`.

- [ ] **Step 2: Typ und Mocks ergänzen**

`src/api/typen.ts` nach `Zahlstatus` (Zeile 167):

```ts
export type LastschriftModus = S['LastschriftModus']
```

`src/mocks/fixtures/tags.ts`: Alle Tags bekommen `istLastschriftTag: false` nach `istZahlungsTag`. Der Tag
`tagIds.ls` („Lastschrift“) wird zu:

```ts
  {
    id: tagIds.ls,
    name: 'Lastschrift',
    farbe: 'lila',
    istInbox: false,
    istZahlungsTag: false,
    istLastschriftTag: true,
    istSystem: false,
    matching: { algorithmus: 'Regex', muster: 'lastschrift|sepa-mandat|wird .* abgebucht', grossKlein: false },
    anzahlBelege: 58,
  },
```

`tagKurz` ersetzen:

```ts
export function tagKurz(tag: Tag): TagKurz {
  const { id, name, farbe, istInbox, istZahlungsTag, istLastschriftTag, istSystem } = tag
  return { id, name, farbe, istInbox, istZahlungsTag, istLastschriftTag, istSystem }
}
```

`src/mocks/handlers/belege.ts` (die Mocks verhalten sich wie das Backend im Modus „Sofort bezahlt“):

```ts
export function istBezahlt(beleg: BelegDetail): boolean {
  return beleg.tags.some((t) => t.istZahlungsTag || t.istLastschriftTag)
}
```

Nach `istInbox` einfügen:

```ts
/** Zahlstatus wie im Backend mit Modus „Sofort bezahlt“; `null` für eine unbezahlte Dublette. */
export function zahlstatusVon(beleg: BelegDetail): Zahlstatus | null {
  if (istBezahlt(beleg)) return 'Bezahlt'
  if (beleg.istDublette) return null
  return istUeberfaellig(beleg) ? 'Ueberfaellig' : 'Offen'
}
```

In `listeneintrag` nach `skonto: beleg.skonto ?? null,` die Zeile `zahlstatus: zahlstatusVon(beleg),` ergänzen.
`detail` ersetzen:

```ts
function detail(beleg: BelegDetail): BelegDetail {
  return { ...beleg, ueberfaellig: istUeberfaellig(beleg), zahlstatus: zahlstatusVon(beleg) }
}
```

`passtZumZahlstatus` ersetzen:

```ts
function passtZumZahlstatus(beleg: BelegDetail, status: Zahlstatus): boolean {
  if (status === 'WirdEingezogen') return false
  if (status === 'Bezahlt') return istBezahlt(beleg)
  if (status === 'Ueberfaellig') return istUeberfaellig(beleg)
  return !istBezahlt(beleg)
}
```

`src/mocks/fixtures/belege.ts` (Zeilen ~609–620):

```ts
  const bezahlt = belegTags.some((t) => t.istZahlungsTag || t.istLastschriftTag)
```

und im Rückgabeobjekt nach `ueberfaellig: …`:

```ts
    zahlstatus: bezahlt ? 'Bezahlt' : zeile.faellig < mockHeute ? 'Ueberfaellig' : 'Offen',
```

`src/mocks/fixtures/dashboard.ts` nach `ueberfaellig` (Zeile 72):

```ts
  wirdEingezogen: { anzahl: 0, betrag: 0, aenderungProzent: null, vergleichszeitraum: null, aeltesteTage: null },
```

`src/mocks/fixtures/einstellungen.ts` in `allgemein` (Zeilen 6–11):

```ts
    lastschriftModus: 'SofortBezahlt',
```

Run: `npm run typecheck`
Expected: nur noch Fehler in `TagAuswahl.tsx` und `BearbeitenDialog.tsx`. Nennt der Typecheck weitere Mocks, die
`BelegListeneintrag` von Hand bauen, dort `zahlstatus: zahlstatusVon(beleg)` ergänzen.

- [ ] **Step 3: Failing Tests für die Tag-Oberfläche schreiben**

In `src/features/tags/TagsSeite.test.tsx` im vorhandenen `describe` ergänzen:

```tsx
  it('zeigt „Lastschrift-Tag“ in der Tabelle', async () => {
    const { ende } = renderSeite()
    await zeilen()
    const zeile = screen.getByRole('row', { name: /^Lastschrift/ })
    expect(within(zeile).getByText('Lastschrift-Tag')).toBeInTheDocument()
    ende()
  })

  it('wählt im Dialog die Sonderform „Lastschrift-Tag“', async () => {
    const { ende } = renderSeite(`/tags?bearbeiten=${tagIds.ls}`)
    const dialog = await screen.findByRole('dialog', { name: 'Tag bearbeiten' })
    expect(within(dialog).getByRole('radio', { name: /Lastschrift-Tag/ })).toBeChecked()
    expect(within(dialog).getByRole('radio', { name: /Zahlungs-Tag/ })).not.toBeChecked()
    ende()
  })
```

Im vorhandenen Test mit `toContainEqual` (Zeilen ~103–108) im erwarteten `koerper` nach `istZahlungsTag: true,`
ergänzen: `istLastschriftTag: false,`.

Run: `npx vitest run src/features/tags/TagsSeite.test.tsx`
Expected: FAIL in den beiden neuen Tests und im `toContainEqual`-Test.

- [ ] **Step 4: Dialog und Tabelle umsetzen**

`src/features/tags/BearbeitenDialog.tsx`:

- Zeile 28: `type Sonderform = 'keine' | 'inbox' | 'zahlung' | 'lastschrift'`
- Zeile 58:

```ts
    sonderform: t?.istInbox ? 'inbox' : t?.istZahlungsTag ? 'zahlung' : t?.istLastschriftTag ? 'lastschrift' : 'keine',
```

  (die vorhandene Zuweisung an derselben Stelle ersetzen; Name des Felds wie vorhanden).
- Zeile 146, im gesendeten Körper nach `istZahlungsTag: …`:

```ts
      istLastschriftTag: werte.sonderform === 'lastschrift',
```

- Radioliste (Zeile ~241) um einen vierten Eintrag erweitern:

```tsx
                    ['keine', 'Keine', null],
                    ['inbox', 'Inbox-Tag', 'wird jedem neuen Beleg automatisch gesetzt'],
                    ['zahlung', 'Zahlungs-Tag', 'markiert als bezahlt – ohne Datum; offen = kein Zahlungs-Tag'],
                    [
                      'lastschrift',
                      'Lastschrift-Tag',
                      'Beleg wird per Lastschrift eingezogen; zählt je nach Einstellung als bezahlt',
                    ],
```

  Der neue Text darf weder „Zahlungs-Tag“ noch „Inbox-Tag“ enthalten, sonst treffen die Radio-Abfragen der Tests zwei
  Einträge.

`src/features/tags/TagTabelle.tsx`, in `sonderform()` vor dem Rückfall:

```ts
  if (tag.istLastschriftTag) return 'Lastschrift-Tag'
```

- [ ] **Step 5: Zahlungsmenüs um den Lastschrift-Tag erweitern**

Der Lastschrift-Tag gehört wie die Zahlungs-Tags in die Menüs „Als bezahlt markieren“.

- `src/features/belege/liste/Massenaktionen.tsx:72` und `src/features/belege/liste/Zeilenmenue.tsx:93`:

```ts
  const zahlungsTags = tags.filter((t) => t.istZahlungsTag || t.istLastschriftTag)
```

- `src/components/auswahl/TagAuswahl.tsx:39`:

```ts
      (!nurZahlungsTags || t.istZahlungsTag || t.istLastschriftTag) &&
```

- `TagAuswahl.tsx:58` (`neuAnlegen`), nach `istZahlungsTag: nurZahlungsTags,`:

```ts
        istLastschriftTag: false,
```

- `TagAuswahl.tsx:120-122`:

```tsx
                {(tag.istZahlungsTag || tag.istLastschriftTag || tag.istSystem) && (
                  <span className="ml-auto text-xs text-gedaempft">
                    {tag.istSystem ? 'System' : tag.istLastschriftTag ? 'Lastschrift' : 'Zahlung'}
                  </span>
                )}
```

Tests nachziehen:

- `src/features/belege/liste/Zeilenmenue.test.tsx:92`: `db.tags.filter((t) => !t.istZahlungsTag && !t.istLastschriftTag)`
- `src/features/belege/liste/Massenaktionen.test.tsx:123`:
  `db.tags.filter((t) => (!t.istZahlungsTag && !t.istLastschriftTag) || t.id === tagIds.bez)`

- [ ] **Step 6: Alles prüfen**

Run: `npm run typecheck`
Expected: keine Fehler.

Run: `npm run test`
Expected: alle Tests grün, auch `src/api/schema.test.ts`.

Run: `npm run lint`
Expected: keine Fehler.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/api/schema.d.ts frontend/src/api/typen.ts frontend/src/mocks \
  frontend/src/features/tags frontend/src/components/auswahl/TagAuswahl.tsx \
  frontend/src/features/belege/liste/Massenaktionen.tsx frontend/src/features/belege/liste/Zeilenmenue.tsx \
  frontend/src/features/belege/liste/Massenaktionen.test.tsx frontend/src/features/belege/liste/Zeilenmenue.test.tsx
git commit -m "Lastschrift: Frontend-Schema, Mocks und Sonderform Lastschrift-Tag" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Frontend – „Wird eingezogen“ anzeigen und einstellen

**Files:**
- Modify: `frontend/src/features/belege/liste/suche.ts:68,240`, `frontend/src/features/belege/liste/suche.test.ts`
- Modify: `frontend/src/features/belege/liste/bausteine.tsx:79-95`
- Create: `frontend/src/features/belege/liste/bausteine.test.ts`
- Modify: `frontend/src/features/belege/liste/KleineKarten.tsx:78`
- Modify: `frontend/src/features/mobil/MobilBeleg.tsx:156-158`, `frontend/src/features/mobil/MobilBelege.tsx:163-166`
- Modify: `frontend/src/features/dashboard/OffenKarte.tsx`, `frontend/src/features/dashboard/DashboardSeite.tsx:~121`
- Create: `frontend/src/features/dashboard/OffenKarte.test.tsx`
- Modify: `frontend/src/features/einstellungen/allgemein.tsx`, `frontend/src/features/einstellungen/Einstellungen.test.tsx`

**Interfaces:**
- Consumes: `BelegListeneintrag.zahlstatus`, `DashboardKennzahl`, `LastschriftModus` (Task 9).
- Produces: Prop `wirdEingezogen: DashboardKennzahl` an `OffenKarte`; Filterwert `'WirdEingezogen'` in `zahlstatusWerte`.

Alle Befehle dieses Tasks laufen im Ordner `frontend`.

- [ ] **Step 1: Failing Tests schreiben**

`src/features/belege/liste/bausteine.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { BelegListeneintrag, Skonto } from '@/api/typen'
import { db } from '@/mocks/db'
import { listeneintrag } from '@/mocks/handlers/belege'
import { faelligText, laufendesSkonto } from './bausteine'

function eintrag(aenderung: Partial<BelegListeneintrag>): BelegListeneintrag {
  return { ...listeneintrag(db.belege[0]), ...aenderung }
}

const skonto: Skonto = { prozent: 2, bis: '2026-12-01', betrag: 2, abgelaufen: false }

describe('faelligText', () => {
  it('nennt bei laufender Lastschrift den Einzug', () => {
    const beleg = eintrag({ faelligkeitsdatum: '2026-12-15', ueberfaellig: false, zahlstatus: 'WirdEingezogen' })
    expect(faelligText(beleg)).toBe('15.12.2026 · Einzug')
  })

  it('bleibt bei Überfälligkeit', () => {
    const beleg = eintrag({ faelligkeitsdatum: '2026-11-01', ueberfaellig: true, zahlstatus: 'Ueberfaellig' })
    expect(faelligText(beleg)).toBe('01.11.2026 · überfällig')
  })
})

describe('laufendesSkonto', () => {
  it('gilt nur für offene Belege', () => {
    expect(laufendesSkonto(eintrag({ skonto, zahlstatus: 'Offen' }))).toMatchObject({ bis: '2026-12-01' })
    expect(laufendesSkonto(eintrag({ skonto, zahlstatus: 'WirdEingezogen' }))).toBeNull()
    expect(laufendesSkonto(eintrag({ skonto, zahlstatus: 'Bezahlt' }))).toBeNull()
    expect(laufendesSkonto(eintrag({ skonto, zahlstatus: null }))).toBeNull()
  })
})
```

In `src/features/belege/liste/suche.test.ts` im vorhandenen `describe` für `sucheValidieren`:

```ts
  it('nimmt „WirdEingezogen“ als Zahlstatus an', () => {
    expect(sucheValidieren({ zahlstatus: 'WirdEingezogen' })).toMatchObject({ zahlstatus: 'WirdEingezogen' })
  })
```

`src/features/dashboard/OffenKarte.test.tsx`:

```tsx
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DashboardKennzahl } from '@/api/typen'
import { renderMitApp } from '@/test/render'
import { OffenKarte } from './OffenKarte'

function kennzahl(anzahl: number, betrag: number): DashboardKennzahl {
  return { anzahl, betrag, aenderungProzent: null, vergleichszeitraum: null, aeltesteTage: null }
}

describe('OffenKarte', () => {
  it('zeigt laufende Lastschriften als eigene Zeile mit Link', async () => {
    renderMitApp(
      <OffenKarte offen={kennzahl(2, 238)} ueberfaellig={kennzahl(1, 119)} wirdEingezogen={kennzahl(1, 50)} eintraege={[]} />,
    )
    const link = await screen.findByRole('link', { name: /Wird eingezogen/ })
    expect(link).toHaveTextContent('Wird eingezogen · 1 · 50,00 €')
    expect(link.getAttribute('href')).toContain('zahlstatus=WirdEingezogen')
  })

  it('blendet die Zeile ohne laufende Lastschrift aus', async () => {
    renderMitApp(
      <OffenKarte offen={kennzahl(2, 238)} ueberfaellig={kennzahl(1, 119)} wirdEingezogen={kennzahl(0, 0)} eintraege={[]} />,
    )
    await screen.findByText('Offen & überfällig')
    expect(screen.queryByText(/Wird eingezogen/)).not.toBeInTheDocument()
  })
})
```

In `src/features/einstellungen/Einstellungen.test.tsx` nach dem Test „Allgemein lädt die Fixtures …“:

```tsx
  it('Allgemein sendet den Lastschrift-Modus', async () => {
    const { user, anfragen, ende } = renderSeite('/einstellungen/allgemein')
    await formular('Allgemein')
    const auswahl = screen.getByLabelText('Lastschrift-Belege')
    expect(auswahl).toHaveValue('SofortBezahlt')
    await user.selectOptions(auswahl, 'WirdEingezogen')
    await user.click(speichernKnopf())
    const anfrage = await gespeichert(anfragen)
    expect(anfrage).toMatchObject({
      methode: 'PUT',
      pfad: '/api/einstellungen/allgemein',
      koerper: { lastschriftModus: 'WirdEingezogen' },
    })
    ende()
  })
```

- [ ] **Step 2: Tests laufen lassen, sie müssen fehlschlagen**

Run: `npx vitest run src/features/belege/liste src/features/dashboard/OffenKarte.test.tsx src/features/einstellungen/Einstellungen.test.tsx`
Expected: FAIL in `bausteine.test.ts` („15.12.2026“ statt „15.12.2026 · Einzug“), in `suche.test.ts`, in
`OffenKarte.test.tsx` (kein Link „Wird eingezogen“) und im neuen Einstellungstest (Label nicht gefunden).

- [ ] **Step 3: Filter, Fälligkeit und Skonto umsetzen**

`src/features/belege/liste/suche.ts`:

```ts
export const zahlstatusWerte: Zahlstatus[] = ['Offen', 'Bezahlt', 'Ueberfaellig', 'WirdEingezogen']
```

```ts
export const zahlstatusText: Record<Zahlstatus, string> = {
  Offen: 'Offen',
  Bezahlt: 'Bezahlt',
  Ueberfaellig: 'Überfällig',
  WirdEingezogen: 'Wird eingezogen',
}
```

`src/features/belege/liste/bausteine.tsx`, `faelligText` und `laufendesSkonto` ersetzen:

```ts
/** „TT.MM.JJJJ“, bei Überfälligkeit mit „· überfällig“, bei laufender Lastschrift mit „· Einzug“. */
export function faelligText(beleg: BelegListeneintrag): string {
  if (!beleg.faelligkeitsdatum) return '–'
  const datum = formatDatum(beleg.faelligkeitsdatum)
  if (beleg.zahlstatus === 'WirdEingezogen') return `${datum} · Einzug`
  return beleg.ueberfaellig ? `${datum} · überfällig` : datum
}

/**
 * Skonto einer offenen Rechnung, dessen Frist heute oder später endet; sonst `null`. Bezahlte, überfällige,
 * eingezogene und doppelte Belege zeigen ihre normale Fälligkeit.
 */
export function laufendesSkonto(beleg: BelegListeneintrag): (Skonto & { bis: string }) | null {
  const skonto = beleg.skonto
  if (!skonto?.bis || skonto.abgelaufen || beleg.zahlstatus !== 'Offen') return null
  return { ...skonto, bis: skonto.bis }
}
```

`src/features/belege/liste/KleineKarten.tsx:78`, direkt hinter der Fälligkeitsangabe:

```tsx
{beleg.zahlstatus === 'WirdEingezogen' && ' · Einzug'}
```

(`BelegTabelle` und `GrosseKarten` nutzen `faelligText` und brauchen nichts.)

- [ ] **Step 4: Mobile Ansichten umsetzen**

`src/features/mobil/MobilBeleg.tsx` (Zeilen 156–158, Fälligkeitszeile), hinter dem vorhandenen Datum:

```tsx
{beleg.zahlstatus === 'WirdEingezogen' && beleg.faelligkeitsdatum &&
  ` · wird am ${formatDatum(beleg.faelligkeitsdatum)} eingezogen`}
```

`src/features/mobil/MobilBelege.tsx` (Zeilen 163–166, `unterzeile`): vor dem letzten Rückfall einen Fall einfügen:

```tsx
beleg.zahlstatus === 'WirdEingezogen' && beleg.faelligkeitsdatum
  ? `Einzug ${formatDatum(beleg.faelligkeitsdatum)}`
  :
```

(als weiteres Glied der vorhandenen Bedingungskette; `formatDatum` ist dort schon importiert, sonst aus `@/lib/format`).

- [ ] **Step 5: Dashboard-Karte umsetzen**

`src/features/dashboard/OffenKarte.tsx`:

```tsx
/** „Offen & überfällig“: zwei Summenfelder, laufende Lastschriften und die offenen Belege nach Fälligkeit. */
export function OffenKarte({
  offen,
  ueberfaellig,
  wirdEingezogen,
  eintraege,
}: {
  offen: DashboardKennzahl
  ueberfaellig: DashboardKennzahl
  wirdEingezogen: DashboardKennzahl
  eintraege: OffenEintrag[]
}) {
```

Direkt nach dem `<div className="flex flex-wrap gap-2.5">…</div>` der beiden Summenfelder:

```tsx
      {wirdEingezogen.anzahl > 0 && (
        <Link
          to="/belege"
          search={{ zahlstatus: 'WirdEingezogen' } as never}
          className="num rounded-[10px] bg-[var(--color-flaeche)] px-3 py-2 text-sm text-text no-underline hover:text-text"
        >
          Wird eingezogen · {wirdEingezogen.anzahl} · {formatEuro(wirdEingezogen.betrag ?? 0)}
        </Link>
      )}
```

Hinweistext am Ende ersetzen:

```tsx
      <p className="gedaempft m-0 text-xs">
        „Offen“ = kein Zahlungs- oder Lastschrift-Tag gesetzt. „Überfällig“ = offen und Fälligkeit überschritten.
      </p>
```

`src/features/dashboard/DashboardSeite.tsx` (~Zeile 121), am `<OffenKarte …>`:

```tsx
wirdEingezogen={dashboard.data.wirdEingezogen}
```

- [ ] **Step 6: Einstellung umsetzen**

`src/features/einstellungen/allgemein.tsx`: `import type { LastschriftModus } from '@/api/typen'` ergänzen,
Doc-Kommentar auf „Firmenname, Währung, Zeitzone, Inbox-Tag, Lastschrift-Belege, Ablage und Adresse im LAN“ ändern
und nach dem Block „Inbox-Tag“ einfügen:

```tsx
              <div>
                <label className="label" htmlFor="a-lastschrift">
                  Lastschrift-Belege
                </label>
                <select
                  id="a-lastschrift"
                  className="eingabe"
                  value={wert.lastschriftModus}
                  onChange={(ev) => setze({ lastschriftModus: ev.target.value as LastschriftModus })}
                >
                  <option value="SofortBezahlt">Sofort bezahlt</option>
                  <option value="WirdEingezogen">Wird eingezogen, danach bezahlt</option>
                </select>
                <span className="hinweis">Ohne erkanntes Abbuchungsdatum gilt der Beleg immer als bezahlt.</span>
              </div>
```

- [ ] **Step 7: Alles prüfen**

Run: `npm run typecheck`
Expected: keine Fehler.

Run: `npm run test`
Expected: alle Tests grün.

Run: `npm run lint`
Expected: keine Fehler.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/features/belege/liste frontend/src/features/mobil/MobilBeleg.tsx \
  frontend/src/features/mobil/MobilBelege.tsx frontend/src/features/dashboard \
  frontend/src/features/einstellungen/allgemein.tsx frontend/src/features/einstellungen/Einstellungen.test.tsx
git commit -m "Lastschrift: „wird eingezogen“ in Liste, Filter, Dashboard, mobil und Einstellungen" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Abschluss

- [ ] **Gesamtlauf Backend:** `dotnet test backend/Biber.Invoice.sln` – Expected: grün.
- [ ] **Gesamtlauf Frontend** (im Ordner `frontend`): `npm run typecheck && npm run test && npm run lint` – Expected: grün.
- [ ] **Sichtprüfung im Browser** (Skill `run` oder Dev-Server aus `.claude/launch.json`): Einstellungen → Allgemein
  auf „Wird eingezogen, danach bezahlt“ stellen; ein Beleg mit Lastschrift-Tag und künftiger Fälligkeit zeigt
  „TT.MM.JJJJ · Einzug“, das Dashboard die Zeile „Wird eingezogen“; danach wieder „Sofort bezahlt“ einstellen.

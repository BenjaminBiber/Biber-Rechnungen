# Dashboard-Baukasten – Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Das fest verdrahtete Dashboard wird ein Baukasten: Admins legen benannte Dashboards an und konfigurieren
je Kachel Kennzahl, Gruppierung, Zeitraum, Filter und Anzeigeart.

**Architecture:** Eine generische Abfrage-Engine (`AuswertungsAbfrage`) rechnet Auswertungs-Kacheln; die heutigen
Spezialkarten leben als Fertigkacheln weiter. Dashboards liegen als jsonb in einer Tabelle, die Anzeige holt die
Daten je Kachel per GET, der Editor die Vorschau per POST. Die Lieferung läuft in fünf Phasen, jede für sich
lauffähig. Dieser Plan beschreibt Phase 1 im Detail und die Phasen 2–5 als Gliederung; deren Details kommen in
diese Datei, wenn sie anstehen.

**Tech Stack:** .NET 10 Minimal APIs, EF Core + Npgsql (Postgres 17, snake_case, Enums als Text), xUnit + Shouldly,
Testcontainers + Respawn; React 19 + TypeScript, Vite, TanStack Router/Query, openapi-fetch, Vitest, MSW.

Spec: `docs/superpowers/specs/2026-12-01-dashboard-baukasten-design.md` ·
Tickets: MCA-0112 (Phase 1) bis MCA-0116 (Phase 5)

## Global Constraints

- **Grundmenge der Engine:** immer `Status == Fertig` und `DuplikatVonId == null`.
- **Richtung:** Vorgabe `Eingang`; `null` = beide Richtungen.
- **Beträge:** Ist Kennzahl oder Nebenkennzahl ein Betrag (alles außer `Anzahl`), zählen nur Belege mit
  `Waehrung == "EUR" && Brutto != null`.
- **Zeit:** Zeitbasis ist immer `Rechnungsdatum`. Ein Zeitraum ungleich `Gesamt` oder eine Zeit-Gruppierung
  (`Monat`, `Quartal`, `Jahr`) schließt Belege ohne Rechnungsdatum aus.
- **Gutschriften negativ:** `b.Belegart == Belegart.Gutschrift ? -Math.Abs(x) : x` für Brutto, Netto und Steuer
  (wie `AuswertungsDienst.KostenAsync`).
- **Stichtag:** im laufenden Jahr heute, in einem vergangenen Jahr der 31.12., in einem künftigen der 1.1.
  „Heute" kommt aus `AuswertungsZeit.Heute(zeit, AllgemeinEinstellungen.Zeitzone)`.
- **Änderung in Prozent:** `vorjahr == 0 ? null : Math.Round((summe - vorjahr) / Math.Abs(vorjahr) * 100, 1, MidpointRounding.AwayFromZero)`.
- **Durchschnitt:** `anzahl == 0 ? 0 : Math.Round(brutto / anzahl, 2, MidpointRounding.AwayFromZero)`.
- **Besondere Schlüssel:** `ohne` (leere Gruppe), `sonstige` (Top-N-Rest), `gesamt` (Gruppierung `Keine`).
- **Texte:** „Ohne Kategorie", „Ohne Korrespondent", „Ohne Tag", „Sonstige", „Gesamt", „Überfällig",
  „Wird eingezogen". Farbe der leeren Kategorie: `#9AA1AD`.
- **Zahlstatus** steht ausschließlich in `Domain/Regeln/ZahlstatusRegel.cs`.
- **Kompatibilität Anzeige ↔ Gruppierung** steht ausschließlich in `KachelRegeln`; `docs/api/kachel-regeln.json` ist
  der Abgleich fürs Frontend.
- Deutsche Bezeichner. DTOs als `sealed record` unter `Contracts/Dto`. Routen als Konstanten in `ApiRouten`.
  Neue Enum-Werte nur anhängen. `TreatWarningsAsErrors` ist an.
- Jeder Endpunkt: genau eine Richtlinie, ein Eintrag in `tests/Biber.Invoice.UnitTests/Vertrag/ApiEndpunkte.cs`.
  Nach einer Vertragsänderung (aus dem Repo-Wurzelordner):
  `BIBER_OPENAPI_SCHREIBEN=1 dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests`
  (PowerShell: `$env:BIBER_OPENAPI_SCHREIBEN = '1'; dotnet test …; Remove-Item Env:BIBER_OPENAPI_SCHREIBEN`).
- `OpenApiVertragTests.Jedes_Objekt_Schema_hat_einen_gleichnamigen_Record_und_umgekehrt` verlangt, dass jeder Record
  unter `Contracts/Dto` im Vertrag vorkommt. **Von Task 1 bis Task 6 ist dieser Test rot** („Records ohne Schema");
  Task 6 trägt den Endpunkt ein und erzeugt den Vertrag neu. Bis dahin Unit-Tests mit `--filter` ausführen.
  Deshalb legt Phase 1 nur die DTOs an, die der Endpunkt aus Phase 1 benutzt (keine Kachel-/Dashboard-Records).
- `frontend/src/api/schema.test.ts` und die beiden `abdeckung.test.ts` sind von Task 6 bis Task 7 rot; Task 7
  erzeugt `schema.d.ts` neu und ergänzt Hook und MSW-Handler.
- Integrationstests brauchen Docker (Testcontainers). Einstellungen werden zwischengespeichert und überleben den
  Datenbank-Reset der Tests.
- Läuft `Biber.Invoice.Api` gerade in der IDE, sperrt sie `backend/src/Biber.Invoice.Api/bin/Debug`. Dann den
  Solution-Build und die Integrationstests mit `--artifacts-path <Ordner außerhalb des Repos>` ausführen; die
  laufende Sitzung nicht beenden.
- **Je Phase ein Commit, erst nach dem Nachweis der ganzen Phase** (Freigabe des Nutzers vom 01.12.2026: „Phase 2
  danach auch gleich committen und immer so weiter"). Nicht pushen, kein PR. Jede Task endet mit dem Abhaken des
  Board-Schritts (`nexus board step MCA-0112 <n> --by claude`); die je Task genannte Commit-Nachricht ist Stoff für
  den Body des Phasen-Commits.
- Nicht anfassen: `backend/src/Biber.Invoice.Api/appsettings.Development.json` (lokale Änderung des Nutzers) und
  der Ordner `tools/`.
- **Ab Phase 2 (MCA-0113):**
  - Board-Schritt einer Task: `nexus board step MCA-0113 <n> --by claude` mit n = Task-Nummer − 7 (Task 8 → 1,
    Task 13 → 6).
  - Läuft `Biber.Invoice.Api` in der IDE, gilt statt eines Ordners außerhalb des Repos
    `--artifacts-path backend/tests/Biber.Invoice.IntegrationTests/bin/claude-artefakte` (ignoriert über das Muster
    `bin/` in `.gitignore`, Zeile 8).
  - Rote Fenster: `OpenApiVertragTests.Jedes_Objekt_Schema_hat_einen_gleichnamigen_Record_und_umgekehrt` ist von
    Task 8 bis Task 12 rot (neue Records ohne Schema) – Unit-Tests bis dahin mit `--filter`. `frontend/src/api/schema.test.ts`
    und beide `abdeckung.test.ts` sind von Task 12 (neuer Vertrag) bis Task 13 (`npm run gen:api`, Hooks, Handler) rot.
  - Ein ausdrückliches `null` im JSON überschreibt Vorgabewerte und füllt auch nicht-nullbare Referenzen positionaler
    Records mit `null`. Jede Prüfung fängt `null` ab: 400, nie 500.
  - Records mit Arrays nie als Ganzes vergleichen (Arrays vergleichen per Referenz): Feld für Feld oder über das
    serialisierte JSON.

---

## Phase 1 – Abfrage-Engine (MCA-0112)

Sichtbar ist nach dieser Phase noch nichts. Ergebnis: `POST /api/auswertung/abfrage` liefert für jede zulässige
Kachel-Definition das Ergebnis; Gleichwertigkeitstests belegen, dass die künftigen Standard-Kacheln dieselben
Zahlen liefern wie das heutige `DashboardDto`.

### Dateien

| Datei | Aufgabe |
| --- | --- |
| `backend/src/Biber.Invoice.Contracts/Dto/Auswertung/DashboardBaukastenDtos.cs` (neu) | Enums und DTOs der Abfrage |
| `backend/src/Biber.Invoice.Contracts/Dienste/IAuswertungsAbfrage.cs` (neu) | Schnittstelle der Engine |
| `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/AuswertungsZeit.cs` (neu) | „Heute", Stichtag, Zeitraum auflösen, Schlüssel und Namen von Zeitabschnitten |
| `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/KachelRegeln.cs` (neu) | Zulässige Kombinationen, Prüfung, JSON-Abbild |
| `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/AuswertungsAbfrage.cs` (neu) | Engine |
| `backend/src/Biber.Invoice.Domain/Regeln/ZahlstatusRegel.cs` | neuer Ausdruck `OffenNichtUeberfaellig` |
| `backend/src/Biber.Invoice.Infrastructure/Module/Belege/Lesen/BelegAbfragen.cs` | `MitRichtung`, `MitBelegarten`, `MitStammdatenFilter` |
| `backend/src/Biber.Invoice.Contracts/Dto/Belege/BelegFilterDto.cs`, `Api/Module/Belege/BelegFilterLeser.cs` | Filter `Richtung`, `Belegarten` |
| `backend/src/Biber.Invoice.Api/Module/Auswertung/AuswertungEndpunkte.cs`, `Contracts/ApiRouten.cs` | Endpunkt |
| `docs/api/openapi.json`, `docs/api/kachel-regeln.json` | Verträge |
| `frontend/src/api/auswertung.ts`, `src/mocks/handlers/auswertung.ts`, `src/features/dashboard/regeln.ts` (neu) | Frontend-Minimum |

### Task 1: Verträge und Zeitauflösung

**Files:**

- Create: `backend/src/Biber.Invoice.Contracts/Dto/Auswertung/DashboardBaukastenDtos.cs`
- Create: `backend/src/Biber.Invoice.Contracts/Dienste/IAuswertungsAbfrage.cs`
- Create: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/AuswertungsZeit.cs`
- Test: `backend/tests/Biber.Invoice.UnitTests/Auswertung/AuswertungsZeitTests.cs`

**Interfaces:**

- Consumes: `Domain.Enums.Richtung`, `Belegart`, `Zahlstatus`; `Contracts.Dto.Belege.BelegAnsicht`; `Contracts.Dto.LogoDto`.
- Produces: alle Enums und DTOs unten; `IAuswertungsAbfrage.AbfragenAsync`; `AuswertungsZeit.Heute`, `.Stichtag`,
  `.Aufloesen`, `.MonatSchluessel`, `.QuartalSchluessel`, `.MonatName`, `.MonatKurz`; Record `AufgeloesterZeitraum`.

- [ ] **Step 1: DTO-Datei anlegen**

```csharp
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;

namespace Biber.Invoice.Contracts.Dto.Auswertung;

public enum AuswertungKennzahl
{
    Brutto,
    Netto,
    Steuer,
    Anzahl,
    DurchschnittBrutto,
}

public enum AuswertungGruppierung
{
    Keine,
    Monat,
    Quartal,
    Jahr,
    Kategorie,
    Oberkategorie,
    Korrespondent,
    Tag,
    Zahlstatus,
    Belegart,
}

/// <summary><see cref="Dashboard"/> folgt dem Umschalter im Seitenkopf; alle anderen beziehen sich auf den Stichtag.</summary>
public enum AuswertungZeitraum
{
    Dashboard,
    Monat,
    Quartal,
    Jahr,
    JahrBisStichtag,
    Letzte12Monate,
    Vorjahr,
    Gesamt,
}

public enum AuswertungAnzeige
{
    Zahl,
    Balken,
    Linie,
    Ring,
    Rangliste,
    Tabelle,
}

/// <summary>Umschalter im Seitenkopf des Dashboards.</summary>
public enum DashboardZeitraum
{
    Monat,
    Quartal,
    Jahr,
}

/// <summary>Filter einer Auswertungs-Kachel. <see cref="Richtung"/> <c>null</c> = beide Richtungen.</summary>
public sealed record AuswertungFilterDto
{
    public Richtung? Richtung { get; init; } = Domain.Enums.Richtung.Eingang;
    public Belegart[] Belegarten { get; init; } = [];
    public BelegAnsicht Ansicht { get; init; } = BelegAnsicht.Alle;
    public Zahlstatus? Zahlstatus { get; init; }
    public Guid[] KategorieIds { get; init; } = [];
    public Guid[] KorrespondentIds { get; init; } = [];
    public Guid[] TagIds { get; init; } = [];
}

/// <summary>Definition einer Auswertungs-Kachel: Kennzahl × Gruppierung × Zeitraum × Filter × Anzeigeart.</summary>
public sealed record AuswertungKachelDto
{
    public AuswertungKennzahl Kennzahl { get; init; } = AuswertungKennzahl.Brutto;
    public AuswertungKennzahl? Nebenkennzahl { get; init; }
    public AuswertungGruppierung Gruppierung { get; init; } = AuswertungGruppierung.Keine;
    public AuswertungGruppierung? Unterteilung { get; init; }
    public AuswertungZeitraum Zeitraum { get; init; } = AuswertungZeitraum.Dashboard;
    public bool VergleichVorjahr { get; init; }
    public int? Limit { get; init; }
    public bool LeereGruppeAusblenden { get; init; }
    public AuswertungFilterDto Filter { get; init; } = new();
    public AuswertungAnzeige Anzeige { get; init; } = AuswertungAnzeige.Zahl;
}

/// <summary>Abfrage einer Kachel; <see cref="Zeitraum"/> und <see cref="Jahr"/> sind die Wahl im Seitenkopf.</summary>
public sealed record AuswertungAbfrageDto
{
    public AuswertungKachelDto Kachel { get; init; } = new();
    public DashboardZeitraum Zeitraum { get; init; } = DashboardZeitraum.Monat;

    /// <summary><c>null</c> = laufendes Jahr.</summary>
    public int? Jahr { get; init; }
}

/// <summary>
/// Ergebnis einer Auswertung. <see cref="Summe"/> ist die Kennzahl über die ganze Menge (auch bei
/// <see cref="Mehrfachzuordnung"/>, wo die Zeilen zusammen mehr ergeben).
/// </summary>
public sealed record AuswertungErgebnisDto(
    AuswertungsZeitraumDto Zeitraum,
    AuswertungZeileDto[] Zeilen,
    decimal Summe,
    decimal? SummeVorjahr,
    decimal? AenderungProzent,
    int AnzahlBelege,
    bool Mehrfachzuordnung,
    string[] Hinweise);

/// <summary>Vom Server aufgelöster Zeitraum; <c>null</c>-Grenzen bei „Gesamt".</summary>
public sealed record AuswertungsZeitraumDto(DateOnly? Von, DateOnly? Bis, string Bezeichnung, string? Vergleichsbezeichnung);

/// <summary>
/// Zeile einer Auswertung. <see cref="Schluessel"/> ist <c>yyyy-MM</c>, <c>yyyy-Qn</c>, <c>yyyy</c>, eine ID, ein
/// Enum-Name oder <c>ohne</c>/<c>sonstige</c>/<c>gesamt</c>. <see cref="Farbe"/> gibt es nur für Kategorien.
/// </summary>
public sealed record AuswertungZeileDto(
    string Schluessel,
    string Bezeichnung,
    Guid? Id,
    string? Farbe,
    LogoDto? Logo,
    decimal Wert,
    decimal? Nebenwert,
    decimal? Vorjahr,
    int AnzahlBelege,
    AuswertungTeilDto[] Teile);

/// <summary>Anteil einer Unterteilung an einer Zeile.</summary>
public sealed record AuswertungTeilDto(string Schluessel, string Bezeichnung, Guid? Id, string? Farbe, decimal Wert);
```

- [ ] **Step 2: Schnittstelle anlegen**

```csharp
using Biber.Invoice.Contracts.Dto.Auswertung;

namespace Biber.Invoice.Contracts.Dienste;

/// <summary>Rechnet eine Auswertungs-Kachel. Die Definition muss <c>KachelRegeln.Pruefen</c> bestehen.</summary>
public interface IAuswertungsAbfrage
{
    Task<AuswertungErgebnisDto> AbfragenAsync(AuswertungAbfrageDto abfrage, CancellationToken ct);
}
```

- [ ] **Step 3: Fehlschlagende Tests schreiben** (`AuswertungsZeitTests.cs`)

```csharp
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Infrastructure.Module.Auswertung;

namespace Biber.Invoice.UnitTests.Auswertung;

public sealed class AuswertungsZeitTests
{
    private static readonly DateOnly Heute = new(2026, 11, 23);

    [Fact]
    public void Heute_richtet_sich_nach_der_Zeitzone()
    {
        var zeit = new Uhr(new DateTimeOffset(2026, 12, 31, 23, 30, 0, TimeSpan.Zero));

        AuswertungsZeit.Heute(zeit, "Europe/Berlin").ShouldBe(new DateOnly(2027, 1, 1));
        AuswertungsZeit.Heute(zeit, "gibt/es-nicht").ShouldBe(new DateOnly(2026, 12, 31));
    }

    [Theory]
    [InlineData(2026, "2026-11-23")]
    [InlineData(2025, "2025-12-31")]
    [InlineData(2027, "2027-01-01")]
    public void Stichtag(int jahr, string erwartet) =>
        AuswertungsZeit.Stichtag(jahr, Heute).ShouldBe(DateOnly.Parse(erwartet));

    public static TheoryData<AuswertungZeitraum, string?, string?, string, string?, string?, string?> Faelle => new()
    {
        { AuswertungZeitraum.Monat, "2026-11-01", "2026-11-30", "November 2026", "2025-11-01", "2025-11-30", "Nov 2025" },
        { AuswertungZeitraum.Quartal, "2026-10-01", "2026-12-31", "Q4 2026", "2025-10-01", "2025-12-31", "Q4 2025" },
        { AuswertungZeitraum.Jahr, "2026-01-01", "2026-12-31", "2026", "2025-01-01", "2025-12-31", "2025" },
        { AuswertungZeitraum.JahrBisStichtag, "2026-01-01", "2026-11-23", "Jan–Nov 2026", "2025-01-01", "2025-11-23", "Jan–Nov 2025" },
        { AuswertungZeitraum.Letzte12Monate, "2025-12-01", "2026-11-30", "Dez 2025 – Nov 2026", "2024-12-01", "2025-11-30", "Dez 2024 – Nov 2025" },
        { AuswertungZeitraum.Vorjahr, "2025-01-01", "2025-12-31", "2025", "2024-01-01", "2024-12-31", "2024" },
        { AuswertungZeitraum.Gesamt, null, null, "Gesamt", null, null, null },
    };

    [Theory]
    [MemberData(nameof(Faelle))]
    public void Aufloesen_im_laufenden_Jahr(
        AuswertungZeitraum zeitraum, string? von, string? bis, string bezeichnung, string? vergleichVon, string? vergleichBis, string? vergleich)
    {
        var ergebnis = AuswertungsZeit.Aufloesen(zeitraum, DashboardZeitraum.Monat, 2026, Heute);

        ergebnis.ShouldBe(new AufgeloesterZeitraum(Datum(von), Datum(bis), bezeichnung, Datum(vergleichVon), Datum(vergleichBis), vergleich));
    }

    [Fact]
    public void Dashboard_folgt_dem_Umschalter()
    {
        AuswertungsZeit.Aufloesen(AuswertungZeitraum.Dashboard, DashboardZeitraum.Quartal, 2026, Heute)
            .ShouldBe(AuswertungsZeit.Aufloesen(AuswertungZeitraum.Quartal, DashboardZeitraum.Monat, 2026, Heute));
        AuswertungsZeit.Aufloesen(AuswertungZeitraum.Dashboard, DashboardZeitraum.Jahr, 2026, Heute).Bezeichnung.ShouldBe("2026");
    }

    [Fact]
    public void Vergangenes_Jahr_nimmt_den_Dezember()
    {
        AuswertungsZeit.Aufloesen(AuswertungZeitraum.Monat, DashboardZeitraum.Monat, 2025, Heute)
            .ShouldBe(new AufgeloesterZeitraum(new(2025, 12, 1), new(2025, 12, 31), "Dezember 2025", new(2024, 12, 1), new(2024, 12, 31), "Dez 2024"));
        AuswertungsZeit.Aufloesen(AuswertungZeitraum.JahrBisStichtag, DashboardZeitraum.Monat, 2025, Heute)
            .ShouldBe(new AufgeloesterZeitraum(new(2025, 1, 1), new(2025, 12, 31), "Jan–Dez 2025", new(2024, 1, 1), new(2024, 12, 31), "Jan–Dez 2024"));
    }

    [Fact]
    public void Jahr_bis_Stichtag_im_Januar_nennt_nur_den_Januar()
    {
        var ergebnis = AuswertungsZeit.Aufloesen(AuswertungZeitraum.JahrBisStichtag, DashboardZeitraum.Monat, 2026, new DateOnly(2026, 1, 9));

        ergebnis.Bezeichnung.ShouldBe("Jan 2026");
        ergebnis.Vergleichsbezeichnung.ShouldBe("Jan 2025");
    }

    [Fact]
    public void Vergleichsmonat_im_Schaltjahr_ist_der_ganze_Februar()
    {
        var ergebnis = AuswertungsZeit.Aufloesen(AuswertungZeitraum.Monat, DashboardZeitraum.Monat, 2025, new DateOnly(2025, 2, 10));

        ergebnis.VergleichVon.ShouldBe(new DateOnly(2024, 2, 1));
        ergebnis.VergleichBis.ShouldBe(new DateOnly(2024, 2, 29));
    }

    [Fact]
    public void Schluessel_und_Namen()
    {
        AuswertungsZeit.MonatSchluessel(2026, 3).ShouldBe("2026-03");
        AuswertungsZeit.QuartalSchluessel(2026, 11).ShouldBe("2026-Q4");
        AuswertungsZeit.MonatName(2026, 3).ShouldBe("März 2026");
        AuswertungsZeit.MonatKurz(3).ShouldBe("Mär");
    }

    private static DateOnly? Datum(string? wert) => wert is null ? null : DateOnly.Parse(wert);

    private sealed class Uhr(DateTimeOffset jetzt) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => jetzt;
    }
}
```

Das Unit-Test-Projekt hat keine Test-Uhr (die `FesteZeit` liegt im Integrationstest-Projekt); die kleine Klasse
`Uhr` oben reicht, ein neues Paket ist nicht nötig.

- [ ] **Step 4: Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter AuswertungsZeitTests`
Expected: Build-Fehler „AuswertungsZeit existiert nicht".

- [ ] **Step 5: `AuswertungsZeit` umsetzen**

```csharp
using Biber.Invoice.Contracts.Dto.Auswertung;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>Von/Bis sind <c>null</c> bei „Gesamt"; die Vergleichsfelder fehlen, wenn es keinen Vorjahresvergleich gibt.</summary>
public sealed record AufgeloesterZeitraum(
    DateOnly? Von, DateOnly? Bis, string Bezeichnung, DateOnly? VergleichVon, DateOnly? VergleichBis, string? Vergleichsbezeichnung);

/// <summary>
/// Die einzige Stelle für „heute", Stichtag und Zeiträume der Auswertungen. Dashboard, Belegliste und
/// Abfrage-Engine nutzen sie, damit alle dieselben Tage meinen.
/// </summary>
public static class AuswertungsZeit
{
    private static readonly string[] Monatsnamen =
        ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

    private static readonly string[] Monatskurz =
        ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

    /// <summary>Heutiges Datum in der Zeitzone der Einstellungen; unbekannte Zone = UTC.</summary>
    public static DateOnly Heute(TimeProvider zeit, string zeitzone)
    {
        var jetzt = zeit.GetUtcNow();
        if (TimeZoneInfo.TryFindSystemTimeZoneById(zeitzone, out var zone))
        {
            jetzt = TimeZoneInfo.ConvertTime(jetzt, zone);
        }

        return DateOnly.FromDateTime(jetzt.DateTime);
    }

    /// <summary>Heute im laufenden Jahr, sonst das Ende (vergangen) bzw. der Anfang (künftig) des Jahres.</summary>
    public static DateOnly Stichtag(int jahr, DateOnly heute) =>
        jahr == heute.Year ? heute
        : jahr < heute.Year ? new DateOnly(jahr, 12, 31)
        : new DateOnly(jahr, 1, 1);

    public static AufgeloesterZeitraum Aufloesen(AuswertungZeitraum zeitraum, DashboardZeitraum dashboard, int jahr, DateOnly heute)
    {
        if (zeitraum == AuswertungZeitraum.Dashboard)
        {
            zeitraum = dashboard switch
            {
                DashboardZeitraum.Quartal => AuswertungZeitraum.Quartal,
                DashboardZeitraum.Jahr => AuswertungZeitraum.Jahr,
                _ => AuswertungZeitraum.Monat,
            };
        }

        var stichtag = Stichtag(jahr, heute);
        switch (zeitraum)
        {
            case AuswertungZeitraum.Monat:
            {
                var (von, bis) = Monat(stichtag.Year, stichtag.Month);
                var (vonVorjahr, bisVorjahr) = Monat(stichtag.Year - 1, stichtag.Month);
                return new(von, bis, MonatName(stichtag.Year, stichtag.Month), vonVorjahr, bisVorjahr,
                    $"{MonatKurz(stichtag.Month)} {stichtag.Year - 1}");
            }

            case AuswertungZeitraum.Quartal:
            {
                var nummer = (stichtag.Month - 1) / 3 + 1;
                var von = new DateOnly(stichtag.Year, (nummer - 1) * 3 + 1, 1);
                return new(von, von.AddMonths(3).AddDays(-1), $"Q{nummer} {stichtag.Year}",
                    von.AddYears(-1), von.AddYears(-1).AddMonths(3).AddDays(-1), $"Q{nummer} {stichtag.Year - 1}");
            }

            case AuswertungZeitraum.Jahr:
                return GanzesJahr(stichtag.Year);

            case AuswertungZeitraum.Vorjahr:
                return GanzesJahr(stichtag.Year - 1);

            case AuswertungZeitraum.JahrBisStichtag:
            {
                var bereich = stichtag.Month == 1 ? "Jan" : $"Jan–{MonatKurz(stichtag.Month)}";
                return new(new DateOnly(stichtag.Year, 1, 1), stichtag, $"{bereich} {stichtag.Year}",
                    new DateOnly(stichtag.Year - 1, 1, 1), stichtag.AddYears(-1), $"{bereich} {stichtag.Year - 1}");
            }

            case AuswertungZeitraum.Letzte12Monate:
            {
                var bis = Monat(stichtag.Year, stichtag.Month).Bis;
                var von = new DateOnly(stichtag.Year, stichtag.Month, 1).AddMonths(-11);
                var vonVorjahr = von.AddYears(-1);
                var bisVorjahr = Monat(stichtag.Year - 1, stichtag.Month).Bis;
                return new(von, bis, Spanne(von, bis), vonVorjahr, bisVorjahr, Spanne(vonVorjahr, bisVorjahr));
            }

            default:
                return new(null, null, "Gesamt", null, null, null);
        }
    }

    public static string MonatSchluessel(int jahr, int monat) => $"{jahr:D4}-{monat:D2}";

    public static string QuartalSchluessel(int jahr, int monat) => $"{jahr:D4}-Q{(monat - 1) / 3 + 1}";

    public static string MonatName(int jahr, int monat) => $"{Monatsnamen[monat - 1]} {jahr}";

    public static string MonatKurz(int monat) => Monatskurz[monat - 1];

    private static (DateOnly Von, DateOnly Bis) Monat(int jahr, int monat)
    {
        var von = new DateOnly(jahr, monat, 1);
        return (von, von.AddMonths(1).AddDays(-1));
    }

    private static AufgeloesterZeitraum GanzesJahr(int jahr) =>
        new(new DateOnly(jahr, 1, 1), new DateOnly(jahr, 12, 31), $"{jahr}",
            new DateOnly(jahr - 1, 1, 1), new DateOnly(jahr - 1, 12, 31), $"{jahr - 1}");

    private static string Spanne(DateOnly von, DateOnly bis) =>
        $"{MonatKurz(von.Month)} {von.Year} – {MonatKurz(bis.Month)} {bis.Year}";
}
```

- [ ] **Step 6: Tests laufen lassen – grün**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter AuswertungsZeitTests`
Expected: alle bestanden.

- [ ] **Step 7: `AuswertungsDienst` auf den Helfer umstellen**

In `AuswertungsDienst.cs`: `HeuteAsync` gibt `AuswertungsZeit.Heute(zeit, allgemein.Zeitzone)` zurück, der Stichtag in
`DashboardAsync` wird `AuswertungsZeit.Stichtag(jahr, heute)`. Das Verhalten bleibt gleich.

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter AuswertungTests`
Expected: alle bestanden (unverändert).

- [ ] **Step 8: Board**

`nexus board step MCA-0112 1 --by claude` und `nexus board step MCA-0112 2 --by claude`.
Commit-Nachricht für später: „Auswertung: Verträge der Abfrage und gemeinsame Zeitauflösung".

### Task 2: Kachel-Regeln

**Files:**

- Create: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/KachelRegeln.cs`
- Create: `docs/api/kachel-regeln.json` (vom Test geschrieben)
- Test: `backend/tests/Biber.Invoice.UnitTests/Auswertung/KachelRegelnTests.cs`

**Interfaces:**

- Consumes: Enums und `AuswertungKachelDto` aus Task 1.
- Produces:
  - `KachelRegeln.LimitMinimum = 1`, `LimitMaximum = 50`, `MaxFilterIds = 50`
  - `bool KachelRegeln.IstZeitachse(AuswertungGruppierung)`, `bool KachelRegeln.IstBetrag(AuswertungKennzahl)`
  - `IReadOnlyList<AuswertungGruppierung> KachelRegeln.ErlaubteGruppierungen(AuswertungAnzeige)`
  - `IReadOnlyList<AuswertungGruppierung> KachelRegeln.Unterteilungen` (Kategorie, Oberkategorie, Korrespondent, Zahlstatus, Belegart)
  - `Dictionary<string, string[]> KachelRegeln.Pruefen(AuswertungKachelDto)` – leer = gültig; Schlüssel sind die
    Feldnamen in camelCase (`anzeige`, `gruppierung`, `unterteilung`, `nebenkennzahl`, `vergleichVorjahr`, `limit`,
    `kennzahl`, `zeitraum`, `filter`)
  - `string KachelRegeln.AlsJson()` – Inhalt von `docs/api/kachel-regeln.json` (LF, zwei Leerzeichen, Zeilenende am Schluss)

**Regeln:**

| Anzeigeart | erlaubte Gruppierung |
| --- | --- |
| Zahl | nur `Keine` |
| Linie | nur `Monat`, `Quartal`, `Jahr` |
| Ring | `Kategorie`, `Oberkategorie`, `Korrespondent`, `Zahlstatus`, `Belegart`; Kennzahl nicht `DurchschnittBrutto` |
| Rangliste | `Kategorie`, `Oberkategorie`, `Korrespondent`, `Tag`, `Zahlstatus`, `Belegart` |
| Balken | alles außer `Keine` |
| Tabelle | alles |

- Unterteilung: nur Anzeige `Balken` oder `Tabelle`; nur die Dimensionen aus `Unterteilungen`; ungleich der
  Gruppierung; Gruppierung weder `Keine` noch `Tag`; Kennzahl nicht `DurchschnittBrutto`.
- Nebenkennzahl ungleich Kennzahl.
- Vergleich Vorjahr nicht beim Zeitraum `Gesamt`.
- Limit nur bei Gruppierung ungleich `Keine` und ohne Zeitachse; Wert 1–50.
- Je Filterliste höchstens 50 IDs.
- Jeder Enum-Wert muss definiert sein (`Enum.IsDefined`), auch im Filter.

- [ ] **Step 1: Fehlschlagende Tests schreiben**

```csharp
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.Auswertung;
using Biber.Invoice.UnitTests.Vertrag;
using A = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungAnzeige;
using G = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungGruppierung;
using K = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungKennzahl;

namespace Biber.Invoice.UnitTests.Auswertung;

public sealed class KachelRegelnTests
{
    [Theory]
    [InlineData(A.Zahl, G.Keine)]
    [InlineData(A.Linie, G.Monat)]
    [InlineData(A.Linie, G.Quartal)]
    [InlineData(A.Linie, G.Jahr)]
    [InlineData(A.Ring, G.Kategorie)]
    [InlineData(A.Ring, G.Zahlstatus)]
    [InlineData(A.Rangliste, G.Tag)]
    [InlineData(A.Rangliste, G.Korrespondent)]
    [InlineData(A.Balken, G.Monat)]
    [InlineData(A.Balken, G.Tag)]
    [InlineData(A.Tabelle, G.Keine)]
    [InlineData(A.Tabelle, G.Belegart)]
    public void Zulaessige_Kombination(A anzeige, G gruppierung) =>
        KachelRegeln.Pruefen(new AuswertungKachelDto { Anzeige = anzeige, Gruppierung = gruppierung }).ShouldBeEmpty();

    [Theory]
    [InlineData(A.Zahl, G.Monat)]
    [InlineData(A.Linie, G.Kategorie)]
    [InlineData(A.Linie, G.Keine)]
    [InlineData(A.Ring, G.Tag)]
    [InlineData(A.Ring, G.Monat)]
    [InlineData(A.Rangliste, G.Monat)]
    [InlineData(A.Rangliste, G.Keine)]
    [InlineData(A.Balken, G.Keine)]
    public void Unzulaessige_Gruppierung_zur_Anzeige(A anzeige, G gruppierung) =>
        KachelRegeln.Pruefen(new AuswertungKachelDto { Anzeige = anzeige, Gruppierung = gruppierung }).Keys.ShouldBe(["anzeige"]);

    [Fact]
    public void Ring_nicht_mit_Durchschnitt() =>
        Fehler(new() { Anzeige = A.Ring, Gruppierung = G.Kategorie, Kennzahl = K.DurchschnittBrutto }).ShouldBe(["anzeige"]);

    [Fact]
    public void Unterteilung_bei_Balken_und_Tabelle()
    {
        Fehler(new() { Anzeige = A.Balken, Gruppierung = G.Monat, Unterteilung = G.Kategorie }).ShouldBeEmpty();
        Fehler(new() { Anzeige = A.Tabelle, Gruppierung = G.Korrespondent, Unterteilung = G.Zahlstatus }).ShouldBeEmpty();
        Fehler(new() { Anzeige = A.Linie, Gruppierung = G.Monat, Unterteilung = G.Kategorie }).ShouldBe(["unterteilung"]);
    }

    [Theory]
    [InlineData(G.Monat, G.Tag, K.Brutto)]
    [InlineData(G.Monat, G.Jahr, K.Brutto)]
    [InlineData(G.Kategorie, G.Kategorie, K.Brutto)]
    [InlineData(G.Tag, G.Kategorie, K.Brutto)]
    [InlineData(G.Monat, G.Kategorie, K.DurchschnittBrutto)]
    public void Unzulaessige_Unterteilung(G gruppierung, G unterteilung, K kennzahl) =>
        Fehler(new() { Anzeige = A.Balken, Gruppierung = gruppierung, Unterteilung = unterteilung, Kennzahl = kennzahl })
            .ShouldBe(["unterteilung"]);

    [Fact]
    public void Unterteilung_ohne_Gruppierung() =>
        Fehler(new() { Anzeige = A.Tabelle, Gruppierung = G.Keine, Unterteilung = G.Kategorie }).ShouldBe(["unterteilung"]);

    [Fact]
    public void Nebenkennzahl_ungleich_Kennzahl()
    {
        Fehler(new() { Kennzahl = K.Brutto, Nebenkennzahl = K.Anzahl }).ShouldBeEmpty();
        Fehler(new() { Kennzahl = K.Brutto, Nebenkennzahl = K.Brutto }).ShouldBe(["nebenkennzahl"]);
    }

    [Fact]
    public void Vorjahr_nicht_bei_Gesamt()
    {
        Fehler(new() { Zeitraum = AuswertungZeitraum.Gesamt, VergleichVorjahr = true }).ShouldBe(["vergleichVorjahr"]);
        Fehler(new() { Zeitraum = AuswertungZeitraum.Jahr, VergleichVorjahr = true }).ShouldBeEmpty();
    }

    [Theory]
    [InlineData(G.Korrespondent, 1, true)]
    [InlineData(G.Korrespondent, 50, true)]
    [InlineData(G.Korrespondent, 0, false)]
    [InlineData(G.Korrespondent, 51, false)]
    [InlineData(G.Monat, 5, false)]
    [InlineData(G.Keine, 5, false)]
    public void Limit(G gruppierung, int limit, bool gueltig)
    {
        var fehler = Fehler(new() { Anzeige = A.Tabelle, Gruppierung = gruppierung, Limit = limit });

        fehler.ShouldBe(gueltig ? [] : ["limit"]);
    }

    [Fact]
    public void Zu_viele_Filter_IDs()
    {
        var ids = Enumerable.Range(0, 51).Select(_ => Guid.NewGuid()).ToArray();

        Fehler(new() { Filter = new() { KategorieIds = ids } }).ShouldBe(["filter"]);
    }

    [Fact]
    public void Unbekannte_Enum_Werte()
    {
        Fehler(new() { Anzeige = (A)99 }).ShouldContain("anzeige");
        Fehler(new() { Kennzahl = (K)99 }).ShouldContain("kennzahl");
        Fehler(new() { Gruppierung = (G)99, Anzeige = A.Tabelle }).ShouldContain("gruppierung");
        Fehler(new() { Zeitraum = (AuswertungZeitraum)99 }).ShouldContain("zeitraum");
        Fehler(new() { Filter = new() { Ansicht = (BelegAnsicht)99 } }).ShouldContain("filter");
        Fehler(new() { Filter = new() { Belegarten = [(Belegart)99] } }).ShouldContain("filter");
    }

    [Fact]
    public void Erlaubte_Gruppierungen_je_Anzeige()
    {
        KachelRegeln.ErlaubteGruppierungen(A.Zahl).ShouldBe([G.Keine]);
        KachelRegeln.ErlaubteGruppierungen(A.Linie).ShouldBe([G.Monat, G.Quartal, G.Jahr]);
        KachelRegeln.ErlaubteGruppierungen(A.Tabelle).ShouldBe(Enum.GetValues<G>());
    }

    [Fact]
    public void Datei_kachel_regeln_json_entspricht_den_Regeln()
    {
        var pfad = Path.Combine(VertragsTypen.RepoOrdner(), "docs", "api", "kachel-regeln.json");
        var erzeugt = KachelRegeln.AlsJson();
        if (Environment.GetEnvironmentVariable("BIBER_OPENAPI_SCHREIBEN") == "1")
        {
            File.WriteAllText(pfad, erzeugt);
        }

        File.ReadAllText(pfad).ReplaceLineEndings("\n").ShouldBe(
            erzeugt,
            "docs/api/kachel-regeln.json ist veraltet – mit BIBER_OPENAPI_SCHREIBEN=1 dotnet test --filter KachelRegelnTests neu erzeugen");
    }

    private static string[] Fehler(AuswertungKachelDto kachel) => [.. KachelRegeln.Pruefen(kachel).Keys];
}
```

- [ ] **Step 2: Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter KachelRegelnTests`
Expected: Build-Fehler „KachelRegeln existiert nicht".

- [ ] **Step 3: `KachelRegeln` umsetzen**

Statische Klasse nach den Regeln oben. Vorgaben für die Umsetzung:

- Eine Tabelle `Dictionary<AuswertungAnzeige, AuswertungGruppierung[]>` in Enum-Reihenfolge ist die Quelle für
  `ErlaubteGruppierungen`, `Pruefen` und `AlsJson`.
- `Pruefen` sammelt je Feld höchstens eine Meldung in deutscher Sprache, z. B.
  `["anzeige"] = ["Die Anzeigeart „Zahl" passt nicht zur Gruppierung „Monat"."]`. Unbekannte Enum-Werte zuerst
  prüfen und dann sofort zurückgeben (die Kombinationsregeln setzen definierte Werte voraus).
- `AlsJson` schreibt mit `System.Text.Json` (`WriteIndented = true`, Zeilenenden `\n`, abschließendes `\n`,
  `Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping`) dieses Objekt:

```json
{
  "anzeigen": {
    "Zahl": ["Keine"],
    "Balken": ["Monat", "Quartal", "Jahr", "Kategorie", "Oberkategorie", "Korrespondent", "Tag", "Zahlstatus", "Belegart"],
    "Linie": ["Monat", "Quartal", "Jahr"],
    "Ring": ["Kategorie", "Oberkategorie", "Korrespondent", "Zahlstatus", "Belegart"],
    "Rangliste": ["Kategorie", "Oberkategorie", "Korrespondent", "Tag", "Zahlstatus", "Belegart"],
    "Tabelle": ["Keine", "Monat", "Quartal", "Jahr", "Kategorie", "Oberkategorie", "Korrespondent", "Tag", "Zahlstatus", "Belegart"]
  },
  "zeitachsen": ["Monat", "Quartal", "Jahr"],
  "ringOhneKennzahlen": ["DurchschnittBrutto"],
  "unterteilung": {
    "anzeigen": ["Balken", "Tabelle"],
    "dimensionen": ["Kategorie", "Oberkategorie", "Korrespondent", "Zahlstatus", "Belegart"],
    "ohneGruppierungen": ["Keine", "Tag"],
    "ohneKennzahlen": ["DurchschnittBrutto"]
  },
  "ohneVorjahr": ["Gesamt"],
  "limit": { "minimum": 1, "maximum": 50 },
  "maxFilterIds": 50
}
```

  (Die Arrays stehen in der Datei mehrzeilig, wie `WriteIndented` sie schreibt.)

- [ ] **Step 4: Datei erzeugen und Tests laufen lassen – grün**

Run (PowerShell): `$env:BIBER_OPENAPI_SCHREIBEN = '1'; dotnet test backend/tests/Biber.Invoice.UnitTests --filter KachelRegelnTests; Remove-Item Env:BIBER_OPENAPI_SCHREIBEN`
Danach ohne Variable: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter KachelRegelnTests`
Expected: alle bestanden, `docs/api/kachel-regeln.json` existiert.

- [ ] **Step 5: Board**

`nexus board step MCA-0112 3 --by claude`. Commit-Nachricht: „Auswertung: Regeln für zulässige Kachel-Kombinationen".

### Task 3: Belegfilter – gemeinsame Bausteine, Richtung und Belegart, „heute" mit Zeitzone

**Files:**

- Modify: `backend/src/Biber.Invoice.Domain/Regeln/ZahlstatusRegel.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Belege/Lesen/BelegAbfragen.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Belege/Lesen/BelegAbfrageDienst.cs` (`Filtern` Z. 423-481, `Heute()` Z. 418)
- Modify: `backend/src/Biber.Invoice.Contracts/Dto/Belege/BelegFilterDto.cs`
- Modify: `backend/src/Biber.Invoice.Api/Module/Belege/BelegFilterLeser.cs`
- Test: `backend/tests/Biber.Invoice.UnitTests/Regeln/ZahlstatusRegelTests.cs`,
  `backend/tests/Biber.Invoice.IntegrationTests/Belege/BelegLeseTests.cs`

**Interfaces:**

- Consumes: `AuswertungsZeit.Heute` (Task 1).
- Produces:
  - `Expression<Func<Beleg, bool>> ZahlstatusRegel.OffenNichtUeberfaellig(DateOnly heute)`
  - `IQueryable<Beleg> BelegAbfragen.MitRichtung(this IQueryable<Beleg>, Richtung?)`
  - `IQueryable<Beleg> BelegAbfragen.MitBelegarten(this IQueryable<Beleg>, IReadOnlyCollection<Belegart>)`
  - `IQueryable<Beleg> BelegAbfragen.MitStammdatenFilter(this IQueryable<Beleg>, IReadOnlyCollection<Guid> tagIds, IReadOnlyCollection<Guid> korrespondentIds, IReadOnlyCollection<Guid> kategorieIds)`
  - `BelegFilterDto.Richtung` (`Richtung?`, Vorgabe `null`), `BelegFilterDto.Belegarten` (`Belegart[]`, Vorgabe leer);
    Query-Parameter `richtung` und `belegarten` (mehrfach)

- [ ] **Step 1: Fehlschlagende Tests schreiben**

In `ZahlstatusRegelTests.cs` (Muster der vorhandenen Ausdrucks-Tests in der Datei übernehmen; die Ausdrücke werden
dort kompiliert und auf Belege im Speicher angewendet):

```csharp
[Theory]
[InlineData(null, true)]
[InlineData("2026-11-23", true)]
[InlineData("2026-12-01", true)]
[InlineData("2026-11-22", false)]
public void OffenNichtUeberfaellig_schliesst_ueberfaellige_aus(string? faellig, bool erwartet)
{
    var beleg = new Beleg { Faelligkeitsdatum = faellig is null ? null : DateOnly.Parse(faellig) };

    ZahlstatusRegel.OffenNichtUeberfaellig(new DateOnly(2026, 11, 23)).Compile()(beleg).ShouldBe(erwartet);
}

[Fact]
public void OffenNichtUeberfaellig_gilt_nicht_fuer_Dubletten_und_getaggte_Belege()
{
    var regel = ZahlstatusRegel.OffenNichtUeberfaellig(new DateOnly(2026, 11, 23)).Compile();

    regel(new Beleg { DuplikatVonId = Guid.NewGuid() }).ShouldBeFalse();
    regel(MitTag(new Tag { IstZahlungsTag = true })).ShouldBeFalse();
    regel(MitTag(new Tag { IstLastschriftTag = true })).ShouldBeFalse();
}

private static Beleg MitTag(Tag tag) => new() { Tags = [new BelegTag { Tag = tag }] };
```

In `BelegLeseTests.cs`:

```csharp
[Fact]
public async Task Filter_Richtung_und_Belegarten()
{
    var eingang = Testdaten.Beleg(rechnungsnummer: "RICHTUNG-EIN");
    var ausgang = Testdaten.Beleg(rechnungsnummer: "RICHTUNG-AUS");
    ausgang.Richtung = Richtung.Ausgang;
    var gutschrift = Testdaten.Beleg(rechnungsnummer: "RICHTUNG-GUT");
    gutschrift.Belegart = Belegart.Gutschrift;
    var quittung = Testdaten.Beleg(rechnungsnummer: "RICHTUNG-QUI");
    quittung.Belegart = Belegart.Quittung;
    foreach (var beleg in new[] { eingang, ausgang, gutschrift, quittung })
    {
        await fabrik.SpeichernAsync(beleg);
    }

    (await NummernAsync("?suche=RICHTUNG&suchfeld=Rechnungsnummer&richtung=Ausgang")).ShouldBe(["RICHTUNG-AUS"]);
    (await NummernAsync("?suche=RICHTUNG&suchfeld=Rechnungsnummer&richtung=Eingang"))
        .ShouldBe(["RICHTUNG-EIN", "RICHTUNG-GUT", "RICHTUNG-QUI"], ignoreOrder: true);
    (await NummernAsync("?suche=RICHTUNG&suchfeld=Rechnungsnummer&belegarten=Gutschrift&belegarten=Quittung"))
        .ShouldBe(["RICHTUNG-GUT", "RICHTUNG-QUI"], ignoreOrder: true);
    (await NummernAsync("?suche=RICHTUNG&suchfeld=Rechnungsnummer")).Length.ShouldBe(4);
}

[Theory]
[InlineData("?richtung=Quer")]
[InlineData("?belegarten=Mahnung")]
public async Task Filter_Richtung_und_Belegarten_pruefen_die_Werte(string query)
{
    var antwort = await fabrik.ErzeugeClient().GetAsync(ApiRouten.Belege.Liste + query);

    antwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
}

private async Task<string?[]> NummernAsync(string query)
{
    var liste = await fabrik.ErzeugeClient().GetJsonAsync<BelegListeDto>(ApiRouten.Belege.Liste + query);
    return [.. liste!.Eintraege.Select(e => e.Rechnungsnummer)];
}
```

(Gibt es in `BelegLeseTests` schon einen gleichwertigen Helfer, diesen verwenden statt `NummernAsync`.)

- [ ] **Step 2: Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter ZahlstatusRegelTests`
Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter BelegLeseTests`
Expected: Build-Fehler bzw. die neuen Tests schlagen fehl.

- [ ] **Step 3: Umsetzen**

`ZahlstatusRegel.cs` – neuer Ausdruck, Klassenkommentar um „Offen und nicht überfällig" ergänzen:

```csharp
/// <summary>Offen und nicht überfällig – die Gruppe „Offen" einer Auswertung nach Zahlstatus.</summary>
public static Expression<Func<Beleg, bool>> OffenNichtUeberfaellig(DateOnly heute) =>
    b => b.DuplikatVonId == null
        && !b.Tags.Any(t => t.Tag!.IstZahlungsTag || t.Tag.IstLastschriftTag)
        && (b.Faelligkeitsdatum == null || b.Faelligkeitsdatum >= heute);
```

`BelegAbfragen.cs` – drei Erweiterungen; `MitStammdatenFilter` ist der unveränderte Block aus
`BelegAbfrageDienst.Filtern` (Tags als UND, Korrespondenten per `Contains`, Kategorien samt Unterkategorien):

```csharp
public static IQueryable<Beleg> MitRichtung(this IQueryable<Beleg> belege, Richtung? richtung) =>
    richtung is { } wert ? belege.Where(b => b.Richtung == wert) : belege;

public static IQueryable<Beleg> MitBelegarten(this IQueryable<Beleg> belege, IReadOnlyCollection<Belegart> belegarten) =>
    belegarten.Count == 0 ? belege : belege.Where(b => belegarten.Contains(b.Belegart));

/// <summary>Tags: der Beleg trägt alle; Korrespondenten: einer davon; Kategorien: eine davon, Oberkategorien samt Unterkategorien.</summary>
public static IQueryable<Beleg> MitStammdatenFilter(
    this IQueryable<Beleg> belege,
    IReadOnlyCollection<Guid> tagIds,
    IReadOnlyCollection<Guid> korrespondentIds,
    IReadOnlyCollection<Guid> kategorieIds)
{
    foreach (var tagId in tagIds.Distinct())
    {
        belege = belege.Where(b => b.Tags.Any(t => t.TagId == tagId));
    }

    if (korrespondentIds.Count > 0)
    {
        belege = belege.Where(b => b.KorrespondentId != null && korrespondentIds.Contains(b.KorrespondentId.Value));
    }

    if (kategorieIds.Count > 0)
    {
        belege = belege.Where(b => b.KategorieId != null
            && (kategorieIds.Contains(b.KategorieId.Value)
                || (b.Kategorie!.ElternId != null && kategorieIds.Contains(b.Kategorie.ElternId.Value))));
    }

    return belege;
}
```

`BelegFilterDto.cs` – nach `Zahlstatus` ergänzen:

```csharp
/// <summary><c>null</c> = beide Richtungen.</summary>
public Richtung? Richtung { get; init; }

/// <summary>Leer = alle Belegarten.</summary>
public Belegart[] Belegarten { get; init; } = [];
```

`BelegFilterLeser.cs` – nach dem Muster von `Zahlstatus` und `Quellen`:

```csharp
Richtung = Text(query, "richtung") is null ? null : EnumWert(query, "richtung", Richtung.Eingang, fehler),
Belegarten = [.. Werte(query, "belegarten").Select(w => EnumAus<Belegart>("belegarten", w, fehler)).OfType<Belegart>()],
```

(Vorlagen sind die Zeilen 30 und 31 der Datei für `Zahlstatus` und `Quellen`.)

`BelegAbfrageDienst.cs`:

- `Filtern`: die drei Blöcke für Tags, Korrespondenten und Kategorien durch
  `abfrage = abfrage.MitStammdatenFilter(filter.TagIds, filter.KorrespondentIds, filter.KategorieIds);` ersetzen und
  direkt danach `abfrage = abfrage.MitRichtung(filter.Richtung).MitBelegarten(filter.Belegarten);` einfügen.
- `Heute()` wird `private async Task<DateOnly> HeuteAsync(CancellationToken ct)` und liefert
  `AuswertungsZeit.Heute(zeit, (await einstellungen.LesenAsync<AllgemeinEinstellungen>(ct)).Zeitzone)`. Alle fünf
  Aufrufer (Z. 36, 55, 92, 241, 297) umstellen.
- `KorrespondentDienst.cs:87` und `SuchDienst.cs:51` rechnen „heute" ebenfalls ohne Zeitzone. Beide auf
  `AuswertungsZeit.Heute` umstellen, wenn der Dienst `IEinstellungen` schon hat; sonst unverändert lassen und im
  Board-Kommentar vermerken.

- [ ] **Step 4: Tests laufen lassen – grün**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "ZahlstatusRegelTests|BelegFilter"`
Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "BelegLeseTests|LastschriftTests|AuswertungTests"`
Expected: alle bestanden.

- [ ] **Step 5: Board**

`nexus board step MCA-0112 4 --by claude`. Commit-Nachricht: „Belegfilter: Richtung und Belegart, gemeinsame
Stammdaten-Filter, heute nach Zeitzone".

### Task 4: Engine – Kennzahlen, Zeiträume, Zeitachsen

**Files:**

- Create: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/AuswertungsAbfrage.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/AuswertungModul.cs`
  (`dienste.AddScoped<IAuswertungsAbfrage, AuswertungsAbfrage>();`)
- Modify: `backend/tests/Biber.Invoice.IntegrationTests/Auswertung/AuswertungTests.cs` (nur: Klasse wird `partial`)
- Test: `backend/tests/Biber.Invoice.IntegrationTests/Auswertung/AuswertungTests.Abfrage.cs` (neu, `partial`)

**Interfaces:**

- Consumes: DTOs und `IAuswertungsAbfrage` (Task 1), `AuswertungsZeit` (Task 1), `KachelRegeln` (Task 2),
  `BelegAbfragen.MitRichtung/MitBelegarten/MitStammdatenFilter/MitAnsicht/MitZahlstatus` (Task 3).
- Produces: `AuswertungsAbfrage : IAuswertungsAbfrage` mit den Konstanten `SchluesselOhne = "ohne"`,
  `SchluesselSonstige = "sonstige"`, `SchluesselGesamt = "gesamt"`. Nach dieser Task rechnet die Engine die
  Gruppierungen `Keine`, `Monat`, `Quartal`, `Jahr`; alle anderen folgen in Task 5.

Der Bestand der Tests steht in `AuswertungTests.BestandAnlegenAsync` („heute" = 23.11.2026). Die neue Datei ist ein
zweiter Teil derselben Klasse und benutzt deren Felder und `DashboardAsync`.

- [ ] **Step 1: Fehlschlagende Tests schreiben** (`AuswertungTests.Abfrage.cs`)

```csharp
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.Extensions.DependencyInjection;
using G = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungGruppierung;
using K = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungKennzahl;
using Z = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungZeitraum;

namespace Biber.Invoice.IntegrationTests.Auswertung;

/// <summary>
/// Abfrage-Engine gegen denselben Bestand. Die Gleichwertigkeitstests belegen, dass die Standard-Kacheln des
/// Baukastens dieselben Zahlen liefern wie das feste <see cref="DashboardDto"/>.
/// </summary>
public sealed partial class AuswertungTests
{
    private static readonly AuswertungFilterDto NurRechnungen = new() { Belegarten = [Belegart.Rechnung] };

    [Fact]
    public async Task Abfrage_Kosten_des_Monats_entspricht_dem_Dashboard()
    {
        var ergebnis = await AbfrageAsync(new() { VergleichVorjahr = true });
        var dashboard = await DashboardAsync("Monat");

        ergebnis.Zeitraum.ShouldBe(new AuswertungsZeitraumDto(new(2026, 11, 1), new(2026, 11, 30), "November 2026", "Nov 2025"));
        ergebnis.Summe.ShouldBe(320.00m);
        ergebnis.SummeVorjahr.ShouldBe(200.00m);
        ergebnis.AenderungProzent.ShouldBe(60.0m);
        ergebnis.AnzahlBelege.ShouldBe(4);
        ergebnis.Mehrfachzuordnung.ShouldBeFalse();
        ergebnis.Hinweise.ShouldBeEmpty();
        ergebnis.Zeilen.ShouldBe([new AuswertungZeileDto("gesamt", "Gesamt", null, null, null, 320.00m, null, 200.00m, 4, [])]);
        Kennzahl(ergebnis).ShouldBe(dashboard.Kosten);
    }

    [Fact]
    public async Task Abfrage_Kosten_des_Quartals_und_des_Jahres_entsprechen_dem_Dashboard()
    {
        var quartal = await AbfrageAsync(new() { VergleichVorjahr = true }, DashboardZeitraum.Quartal);
        var jahr = await AbfrageAsync(new() { VergleichVorjahr = true }, DashboardZeitraum.Jahr);

        Kennzahl(quartal).ShouldBe(new DashboardKennzahlDto(5, 720.00m, 140.0m, "Q4 2025", null));
        Kennzahl(quartal).ShouldBe((await DashboardAsync("Quartal")).Kosten);
        Kennzahl(jahr).ShouldBe(new DashboardKennzahlDto(9, 2050.00m, 133.0m, "2025", null));
        Kennzahl(jahr).ShouldBe((await DashboardAsync("Jahr")).Kosten);
    }

    [Fact]
    public async Task Abfrage_Jahr_bis_Stichtag_entspricht_dem_Dashboard()
    {
        var ergebnis = await AbfrageAsync(new() { Zeitraum = Z.JahrBisStichtag, VergleichVorjahr = true });

        ergebnis.Zeitraum.ShouldBe(new AuswertungsZeitraumDto(new(2026, 1, 1), new(2026, 11, 23), "Jan–Nov 2026", "Jan–Nov 2025"));
        Kennzahl(ergebnis).ShouldBe(new DashboardKennzahlDto(8, 1650.00m, 111.5m, "Jan–Nov 2025", null));
        Kennzahl(ergebnis).ShouldBe((await DashboardAsync("Monat")).KostenJahr);
    }

    [Fact]
    public async Task Abfrage_vergangenes_Jahr_nimmt_den_Dezember_als_Stichtag()
    {
        var monat = await AbfrageAsync(new() { VergleichVorjahr = true }, jahr: 2025);
        var jahrBisStichtag = await AbfrageAsync(new() { Zeitraum = Z.JahrBisStichtag, VergleichVorjahr = true }, jahr: 2025);
        var dashboard = await DashboardAsync("Monat", 2025);

        monat.SummeVorjahr.ShouldBe(0m);
        Kennzahl(monat).ShouldBe(new DashboardKennzahlDto(1, 100.00m, null, "Dez 2024", null));
        Kennzahl(monat).ShouldBe(dashboard.Kosten);
        Kennzahl(jahrBisStichtag).ShouldBe(new DashboardKennzahlDto(4, 880.00m, null, "Jan–Dez 2024", null));
        Kennzahl(jahrBisStichtag).ShouldBe(dashboard.KostenJahr);
    }

    [Fact]
    public async Task Abfrage_ohne_Vorjahresvergleich_liefert_keine_Vergleichswerte()
    {
        var ergebnis = await AbfrageAsync(new());

        ergebnis.SummeVorjahr.ShouldBeNull();
        ergebnis.AenderungProzent.ShouldBeNull();
        ergebnis.Zeitraum.Vergleichsbezeichnung.ShouldBeNull();
        ergebnis.Zeilen[0].Vorjahr.ShouldBeNull();
    }

    [Fact]
    public async Task Abfrage_Offen_Ueberfaellig_und_Wird_eingezogen_entsprechen_dem_Dashboard()
    {
        var dashboard = await DashboardAsync("Monat");
        var offen = await AbfrageAsync(Stand(NurRechnungen with { Ansicht = BelegAnsicht.Offen }));
        var ueberfaellig = await AbfrageAsync(Stand(NurRechnungen with { Ansicht = BelegAnsicht.Ueberfaellig }));
        var eingezogen = await AbfrageAsync(Stand(NurRechnungen with { Zahlstatus = Zahlstatus.WirdEingezogen }));

        offen.Zeitraum.ShouldBe(new AuswertungsZeitraumDto(null, null, "Gesamt", null));
        (offen.Summe, offen.AnzahlBelege, offen.Zeilen[0].Nebenwert).ShouldBe((380.00m, 3, 3m));
        (offen.AnzahlBelege, (decimal?)offen.Summe).ShouldBe((dashboard.Offen.Anzahl, dashboard.Offen.Betrag));
        (ueberfaellig.Summe, ueberfaellig.AnzahlBelege).ShouldBe((180.00m, 2));
        (ueberfaellig.AnzahlBelege, (decimal?)ueberfaellig.Summe).ShouldBe((dashboard.Ueberfaellig.Anzahl, dashboard.Ueberfaellig.Betrag));
        (eingezogen.Summe, eingezogen.AnzahlBelege).ShouldBe((0m, 0));
        (eingezogen.AnzahlBelege, (decimal?)eingezogen.Summe).ShouldBe((dashboard.WirdEingezogen.Anzahl, dashboard.WirdEingezogen.Betrag));

        static AuswertungKachelDto Stand(AuswertungFilterDto filter) =>
            new() { Kennzahl = K.Brutto, Nebenkennzahl = K.Anzahl, Zeitraum = Z.Gesamt, Filter = filter };
    }

    [Fact]
    public async Task Abfrage_Inbox_und_zu_pruefen_entsprechen_dem_Dashboard()
    {
        var dashboard = await DashboardAsync("Monat");
        var inbox = await AbfrageAsync(Zaehler(BelegAnsicht.Inbox));
        var zuPruefen = await AbfrageAsync(Zaehler(BelegAnsicht.ZuPruefen));

        inbox.Summe.ShouldBe(2m);
        inbox.AnzahlBelege.ShouldBe(dashboard.Inbox.Anzahl);
        zuPruefen.Summe.ShouldBe(2m);
        zuPruefen.AnzahlBelege.ShouldBe(dashboard.ZuPruefen.Anzahl);

        // Beide Richtungen, wie die Zähler des Dashboards.
        static AuswertungKachelDto Zaehler(BelegAnsicht ansicht) =>
            new() { Kennzahl = K.Anzahl, Zeitraum = Z.Gesamt, Filter = new() { Richtung = null, Ansicht = ansicht } };
    }

    [Fact]
    public async Task Abfrage_Anzahl_zaehlt_Fremdwaehrung_nur_ohne_Betrag()
    {
        // November 2026: vier EUR-Belege und ein fertiger USD-Beleg; Dublette und unfertiger Beleg zählen nie.
        (await AbfrageAsync(new() { Kennzahl = K.Anzahl })).Summe.ShouldBe(5m);
        (await AbfrageAsync(new() { Kennzahl = K.Anzahl, Nebenkennzahl = K.Brutto })).Summe.ShouldBe(4m);
    }

    [Fact]
    public async Task Abfrage_Durchschnitt_ist_Summe_durch_Anzahl()
    {
        (await AbfrageAsync(new() { Kennzahl = K.DurchschnittBrutto })).Summe.ShouldBe(80.00m);
    }

    [Fact]
    public async Task Abfrage_Richtung_Eingang_ist_die_Vorgabe()
    {
        var ausgang = Testdaten.Beleg(rechnungsdatum: new DateOnly(2026, 11, 12), brutto: 500m);
        ausgang.Richtung = Richtung.Ausgang;
        await fabrik.SpeichernAsync(ausgang);

        (await AbfrageAsync(new())).Summe.ShouldBe(320.00m);
        (await AbfrageAsync(new() { Filter = new() { Richtung = Richtung.Ausgang } })).Summe.ShouldBe(500.00m);
        (await AbfrageAsync(new() { Filter = new() { Richtung = null } })).Summe.ShouldBe(820.00m);
    }

    [Fact]
    public async Task Abfrage_nach_Monat_mit_Netto_und_Steuer_ist_lueckenlos()
    {
        var ergebnis = await AbfrageAsync(new()
        {
            Kennzahl = K.Netto,
            Nebenkennzahl = K.Steuer,
            Gruppierung = G.Monat,
            Zeitraum = Z.JahrBisStichtag,
            Anzeige = AuswertungAnzeige.Tabelle,
        });

        ergebnis.Zeilen.Select(z => z.Schluessel).ShouldBe(Enumerable.Range(1, 11).Select(m => $"2026-{m:D2}"));
        ergebnis.Zeilen[0].Bezeichnung.ShouldBe("Januar 2026");
        ergebnis.Zeilen.Select(z => z.Wert).ShouldBe([50.42m, 16.81m, 840.34m, 0m, 0m, 210.08m, 0m, 0m, 0m, 0m, 268.91m]);
        ergebnis.Zeilen.Select(z => z.Nebenwert).ShouldBe([9.58m, 3.19m, 159.66m, 0m, 0m, 39.92m, 0m, 0m, 0m, 0m, 51.09m]);
        ergebnis.Zeilen.Select(z => z.AnzahlBelege).ShouldBe([1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 4]);
        ergebnis.Summe.ShouldBe(1386.56m);
        ergebnis.AnzahlBelege.ShouldBe(8);
    }

    [Fact]
    public async Task Abfrage_Kosten_pro_Monat_mit_Vorjahr_entspricht_dem_Dashboard()
    {
        var ergebnis = await AbfrageAsync(new()
        {
            Gruppierung = G.Monat,
            Zeitraum = Z.Jahr,
            VergleichVorjahr = true,
            Anzeige = AuswertungAnzeige.Balken,
        });
        var monate = (await DashboardAsync("Monat")).KostenProMonat;

        ergebnis.Zeilen.Select(z => z.Schluessel).ShouldBe(monate.Select(m => m.Monat));
        ergebnis.Zeilen.Select(z => z.Wert).ShouldBe([60m, 20m, 1000m, 0m, 0m, 250m, 0m, 0m, 0m, 0m, 320m, 400m]);
        ergebnis.Zeilen.Select(z => z.Wert).ShouldBe(monate.Select(m => m.Summe));
        ergebnis.Zeilen.Select(z => z.Vorjahr).ShouldBe([0m, 0m, 500m, 0m, 0m, 80m, 0m, 0m, 0m, 0m, 200m, 100m]);
        ergebnis.Zeilen.Select(z => z.Vorjahr).ShouldBe(monate.Select(m => (decimal?)m.SummeVorjahr));
        ergebnis.Summe.ShouldBe(2050.00m);
        ergebnis.SummeVorjahr.ShouldBe(880.00m);
    }

    [Fact]
    public async Task Abfrage_nach_Quartal_und_nach_Jahr()
    {
        var quartale = await AbfrageAsync(new() { Gruppierung = G.Quartal, Zeitraum = Z.Jahr, Anzeige = AuswertungAnzeige.Balken });
        var jahre = await AbfrageAsync(new() { Gruppierung = G.Jahr, Zeitraum = Z.Gesamt, Anzeige = AuswertungAnzeige.Balken });

        quartale.Zeilen.Select(z => (z.Schluessel, z.Bezeichnung, z.Wert)).ShouldBe(
        [
            ("2026-Q1", "Q1 2026", 1080m),
            ("2026-Q2", "Q2 2026", 250m),
            ("2026-Q3", "Q3 2026", 0m),
            ("2026-Q4", "Q4 2026", 720m),
        ]);
        jahre.Zeilen.Select(z => (z.Schluessel, z.Bezeichnung, z.Wert)).ShouldBe([("2025", "2025", 880m), ("2026", "2026", 2050m)]);
    }

    [Fact]
    public async Task Abfrage_mit_unzulaessiger_Definition_wirft()
    {
        var kachel = new AuswertungKachelDto { Anzeige = AuswertungAnzeige.Zahl, Gruppierung = G.Monat };

        await Should.ThrowAsync<ArgumentException>(() => AbfrageAsync(kachel));
    }

    private static DashboardKennzahlDto Kennzahl(AuswertungErgebnisDto ergebnis) =>
        new(ergebnis.AnzahlBelege, ergebnis.Summe, ergebnis.AenderungProzent, ergebnis.Zeitraum.Vergleichsbezeichnung, null);

    private async Task<AuswertungErgebnisDto> AbfrageAsync(
        AuswertungKachelDto kachel, DashboardZeitraum zeitraum = DashboardZeitraum.Monat, int? jahr = null)
    {
        using var scope = fabrik.ErzeugeScope();
        return await scope.ServiceProvider.GetRequiredService<IAuswertungsAbfrage>()
            .AbfragenAsync(new AuswertungAbfrageDto { Kachel = kachel, Zeitraum = zeitraum, Jahr = jahr }, CancellationToken.None);
    }
}
```

In `AuswertungTests.cs` nur die Klassenzeile ändern: `public sealed partial class AuswertungTests(ApiFabrik fabrik) : IAsyncLifetime`.

- [ ] **Step 2: Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~AuswertungTests.Abfrage_"`
Expected: Fehler „Kein Dienst für IAuswertungsAbfrage registriert".

- [ ] **Step 3: Engine umsetzen**

Aufbau von `AuswertungsAbfrage` (Konstruktor wie der Dienst: `BiberDbContext db, IEinstellungen einstellungen, TimeProvider zeit`):

**(1)** `KachelRegeln.Pruefen(abfrage.Kachel)`; bei Fehlern `ArgumentException` mit den Meldungen.

**(2)** `heute` über `AuswertungsZeit.Heute`, `modus` aus `AllgemeinEinstellungen.LastschriftModus`,
   `jahr = abfrage.Jahr is > 0 ? abfrage.Jahr.Value : heute.Year`,
   `zeitraum = AuswertungsZeit.Aufloesen(kachel.Zeitraum, abfrage.Zeitraum, jahr, heute)`.

**(3)** Grundmenge:

```csharp
private IQueryable<Beleg> Grundmenge(AuswertungKachelDto kachel, bool zeitbezug, DateOnly heute, LastschriftModus modus)
{
    var filter = kachel.Filter;
    var belege = db.Belege.AsNoTracking()
        .Where(b => b.Status == BelegStatus.Fertig && b.DuplikatVonId == null)
        .MitRichtung(filter.Richtung)
        .MitBelegarten(filter.Belegarten)
        .MitAnsicht(filter.Ansicht, heute)
        .MitZahlstatus(filter.Zahlstatus, modus, heute)
        .MitStammdatenFilter(filter.TagIds, filter.KorrespondentIds, filter.KategorieIds);
    if (KachelRegeln.IstBetrag(kachel.Kennzahl) || (kachel.Nebenkennzahl is { } neben && KachelRegeln.IstBetrag(neben)))
    {
        belege = belege.Where(b => b.Waehrung == "EUR" && b.Brutto != null);
    }

    return zeitbezug ? belege.Where(b => b.Rechnungsdatum != null) : belege;
}
```

   `zeitbezug = zeitraum.Von != null || KachelRegeln.IstZeitachse(kachel.Gruppierung)`.

**(4)** Zellen: Ein Beleg wird in SQL auf seine Dimensionen und vorzeichenrichtigen Beträge abgebildet, danach nach allen
   Dimensionen gruppiert und summiert. Alles Weitere geschieht im Speicher.

```csharp
private sealed class Zelle
{
    public int Jahr { get; init; }
    public int Monat { get; init; }
    public Guid? KategorieId { get; init; }
    public Guid? ElternId { get; init; }
    public Guid? KorrespondentId { get; init; }
    public Guid? TagId { get; init; }
    public Belegart Belegart { get; init; }
    public decimal Brutto { get; init; }
    public decimal Netto { get; init; }
    public decimal Steuer { get; init; }
}

private sealed record Summe(
    int Jahr, int Monat, Guid? KategorieId, Guid? ElternId, Guid? KorrespondentId, Guid? TagId, Belegart Belegart,
    Zahlstatus? Zahlstatus, decimal Brutto, decimal Netto, decimal Steuer, int Anzahl);

private static IQueryable<Zelle> AlsZellen(IQueryable<Beleg> belege) =>
    belege.Select(b => new Zelle
    {
        Jahr = b.Rechnungsdatum == null ? 0 : b.Rechnungsdatum.Value.Year,
        Monat = b.Rechnungsdatum == null ? 0 : b.Rechnungsdatum.Value.Month,
        KategorieId = b.KategorieId,
        ElternId = b.Kategorie!.ElternId,
        KorrespondentId = b.KorrespondentId,
        TagId = null,
        Belegart = b.Belegart,
        Brutto = b.Belegart == Belegart.Gutschrift ? -Math.Abs(b.Brutto ?? 0) : b.Brutto ?? 0,
        Netto = b.Belegart == Belegart.Gutschrift ? -Math.Abs(b.Netto ?? 0) : b.Netto ?? 0,
        Steuer = b.Belegart == Belegart.Gutschrift ? -Math.Abs(b.Steuer ?? 0) : b.Steuer ?? 0,
    });

private static async Task<List<Summe>> SummierenAsync(IQueryable<Zelle> zellen, Zahlstatus? status, CancellationToken ct)
{
    var gruppen = await zellen
        .GroupBy(z => new { z.Jahr, z.Monat, z.KategorieId, z.ElternId, z.KorrespondentId, z.TagId, z.Belegart })
        .Select(g => new
        {
            g.Key,
            Brutto = g.Sum(z => z.Brutto),
            Netto = g.Sum(z => z.Netto),
            Steuer = g.Sum(z => z.Steuer),
            Anzahl = g.Count(),
        })
        .ToListAsync(ct);
    return [.. gruppen.Select(g => new Summe(
        g.Key.Jahr, g.Key.Monat, g.Key.KategorieId, g.Key.ElternId, g.Key.KorrespondentId, g.Key.TagId, g.Key.Belegart,
        status, g.Brutto, g.Netto, g.Steuer, g.Anzahl))];
}
```

   Übersetzt EF die Gruppierung über die Klasse `Zelle` nicht, dieselbe Projektion als anonymen Typ direkt vor das
   `GroupBy` schreiben (so macht es `AuswertungsDienst.TagesSummenAsync`). Die Zahl der Abfragen bleibt gleich.

**(5)** Laden: je Bereich eine Abfrage – aktueller Bereich `[zeitraum.Von, zeitraum.Bis]` (bei „Gesamt" ohne
   Datumsfilter) und, wenn `kachel.VergleichVorjahr`, der Bereich `[zeitraum.VergleichVon, zeitraum.VergleichBis]`.
   Die Vorjahresgrenzen sind taggenau, deshalb zwei Abfragen statt einer.
**(6)** Kennzahl aus Summen:

```csharp
private static decimal Wert(AuswertungKennzahl kennzahl, IReadOnlyCollection<Summe> summen)
{
    var anzahl = summen.Sum(s => s.Anzahl);
    return kennzahl switch
    {
        AuswertungKennzahl.Netto => summen.Sum(s => s.Netto),
        AuswertungKennzahl.Steuer => summen.Sum(s => s.Steuer),
        AuswertungKennzahl.Anzahl => anzahl,
        AuswertungKennzahl.DurchschnittBrutto =>
            anzahl == 0 ? 0 : Math.Round(summen.Sum(s => s.Brutto) / anzahl, 2, MidpointRounding.AwayFromZero),
        _ => summen.Sum(s => s.Brutto),
    };
}
```

**(7)** Ergebnis:

- `Summe`/`AnzahlBelege` über alle Summen des aktuellen Bereichs; `SummeVorjahr` und `AenderungProzent` nur bei
  `VergleichVorjahr` (sonst `null`); `Zeitraum.Vergleichsbezeichnung` ebenfalls nur dann.
- Gruppierung `Keine`: genau eine Zeile `("gesamt", "Gesamt", null, null, null, Wert, Nebenwert?, Vorjahr?, Anzahl, [])`.
- Zeitachsen: Zeilen lückenlos von `zeitraum.Von` bis `zeitraum.Bis`; bei „Gesamt" vom ersten bis zum letzten
  Abschnitt mit Belegen (keine Belege = keine Zeilen). Schlüssel und Namen aus `AuswertungsZeit`
  (`MonatSchluessel`/`MonatName`, `QuartalSchluessel`/`"Q{n} {jahr}"`, `"{jahr}"`). `Vorjahr` einer Zeile ist
  derselbe Abschnitt ein Jahr früher aus dem Vergleichsbereich, `0` wenn dort nichts liegt.
- Zeilen ohne Belege tragen `Wert = 0`, `Nebenwert = 0` (wenn Nebenkennzahl gesetzt), `AnzahlBelege = 0`.
- Andere Gruppierungen: in dieser Task `NotSupportedException` – Task 5 ersetzt sie.

`AuswertungModul.Registrieren` um `dienste.AddScoped<IAuswertungsAbfrage, AuswertungsAbfrage>();` ergänzen.

- [ ] **Step 4: Tests laufen lassen – grün**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~AuswertungTests"`
Expected: alle bestanden (alte und neue).

- [ ] **Step 5: Board**

`nexus board comment MCA-0112 "Engine Teil 1 (Kennzahlen, Zeiträume, Zeitachsen) grün; Gleichwertigkeit zu Kosten, KostenJahr, Offen, Überfällig, Wird eingezogen, Inbox, Zu prüfen, Kosten pro Monat belegt." --author claude`
Commit-Nachricht: „Auswertung: Abfrage-Engine für Kennzahlen und Zeitachsen".

### Task 5: Engine – Stammdaten-Gruppierungen, Unterteilung, Top-N, Tags, Zahlstatus, Hinweise

**Files:**

- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/AuswertungsAbfrage.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/AuswertungsDienst.cs`
  (`Logo(Korrespondent)` von `private static` auf `internal static`)
- Test: `backend/tests/Biber.Invoice.IntegrationTests/Auswertung/AuswertungTests.Abfrage.cs`

**Interfaces:**

- Consumes: alles aus Task 4; `ZahlstatusRegel.OffenNichtUeberfaellig` (Task 3); `AuswertungsDienst.Logo`,
  `AuswertungsDienst.OhneKategorie`, `.OhneKategorieFarbe`, `.OhneKorrespondent`.
- Produces: vollständige Engine für alle Gruppierungen.

- [ ] **Step 1: Fehlschlagende Tests ergänzen** (in `AuswertungTests.Abfrage.cs`)

```csharp
[Fact]
public async Task Abfrage_nach_Kategorie()
{
    var ergebnis = await AbfrageAsync(Jahr(G.Kategorie));

    ergebnis.Zeilen.ShouldBe(
    [
        new AuswertungZeileDto(_buero.Id.ToString(), "Büro", _buero.Id, "#1F6FEB", null, 1490m, null, null, 5, []),
        new AuswertungZeileDto(_software.Id.ToString(), "Software", _software.Id, "#7C3AED", null, 510m, null, null, 3, []),
        new AuswertungZeileDto("ohne", "Ohne Kategorie", null, "#9AA1AD", null, 50m, null, null, 1, []),
    ]);
    ergebnis.Summe.ShouldBe(2050m);
}

[Fact]
public async Task Abfrage_leere_Gruppe_ausblenden_laesst_die_Summe_unveraendert()
{
    var ergebnis = await AbfrageAsync(Jahr(G.Kategorie) with { LeereGruppeAusblenden = true });

    ergebnis.Zeilen.Select(z => z.Bezeichnung).ShouldBe(["Büro", "Software"]);
    ergebnis.Summe.ShouldBe(2050m);
}

[Fact]
public async Task Abfrage_nach_Kategorie_und_Oberkategorie_mit_Unterkategorie()
{
    var druck = Testdaten.Kategorie("Druck", "#0E7490");
    druck.ElternId = _buero.Id;
    await fabrik.SpeichernAsync(druck);
    await fabrik.SpeichernAsync(Testdaten.Beleg(rechnungsdatum: new DateOnly(2026, 11, 12), brutto: 40m, kategorieId: druck.Id));

    var kategorien = await AbfrageAsync(Jahr(G.Kategorie));
    var oberkategorien = await AbfrageAsync(Jahr(G.Oberkategorie));

    kategorien.Zeilen.Select(z => (z.Bezeichnung, z.Farbe, z.Wert)).ShouldContain(("Büro › Druck", "#0E7490", 40m));
    kategorien.Zeilen.Single(z => z.Id == _buero.Id).Wert.ShouldBe(1490m);
    oberkategorien.Zeilen.Select(z => (z.Bezeichnung, z.Wert, z.AnzahlBelege)).ShouldBe(
    [
        ("Büro", 1530m, 6),
        ("Software", 510m, 3),
        ("Ohne Kategorie", 50m, 1),
    ]);
}

[Fact]
public async Task Abfrage_Top_Korrespondenten_entspricht_dem_Dashboard_plus_Sonstige()
{
    var ergebnis = await AbfrageAsync(Jahr(G.Korrespondent) with { Limit = 5, LeereGruppeAusblenden = true, Anzeige = AuswertungAnzeige.Rangliste });
    var top = (await DashboardAsync("Monat")).TopKorrespondenten;

    ergebnis.Zeilen.Select(z => (z.Bezeichnung, z.Wert, z.AnzahlBelege)).ShouldBe(
    [
        ("Gamma KG", 1000m, 1),
        ("Epsilon SE", 400m, 1),
        ("Alpha GmbH", 300m, 2),
        ("Delta OHG", 250m, 1),
        ("Zeta UG", 60m, 1),
        ("Sonstige", 40m, 3),
    ]);
    ergebnis.Zeilen.Take(5).Select(z => (z.Id, z.Bezeichnung, z.Wert, z.AnzahlBelege, z.Logo))
        .ShouldBe(top.Select(t => ((Guid?)t.Korrespondent.Id, t.Korrespondent.Name, t.Summe, t.AnzahlBelege, (Contracts.Dto.LogoDto?)t.Logo)));
    ergebnis.Zeilen[5].Schluessel.ShouldBe("sonstige");
    ergebnis.Zeilen[5].Id.ShouldBeNull();
}

[Fact]
public async Task Abfrage_nach_Korrespondent_mit_Vorjahr()
{
    var ergebnis = await AbfrageAsync(Jahr(G.Korrespondent) with { VergleichVorjahr = true });

    ergebnis.Zeilen.Single(z => z.Id == _gamma.Id).Vorjahr.ShouldBe(500m);
    ergebnis.Zeilen.Single(z => z.Id == _alpha.Id).Vorjahr.ShouldBe(300m);
    ergebnis.Zeilen.Single(z => z.Id == _delta.Id).Vorjahr.ShouldBe(0m);
}

[Fact]
public async Task Abfrage_nach_Zahlstatus()
{
    var betraege = await AbfrageAsync(Jahr(G.Zahlstatus));
    var anzahlen = await AbfrageAsync(Jahr(G.Zahlstatus) with { Kennzahl = K.Anzahl });

    betraege.Zeilen.Select(z => (z.Schluessel, z.Bezeichnung, z.Wert, z.AnzahlBelege)).ShouldBe(
    [
        ("Bezahlt", "Bezahlt", 1780m, 6),
        ("Offen", "Offen", 170m, 2),
        ("Ueberfaellig", "Überfällig", 100m, 1),
    ]);
    betraege.Summe.ShouldBe(2050m);
    // Ohne Betrag zählt auch der überfällige USD-Beleg.
    anzahlen.Zeilen.Select(z => (z.Schluessel, z.Wert)).ShouldBe([("Bezahlt", 6m), ("Offen", 2m), ("Ueberfaellig", 2m)]);
}

[Fact]
public async Task Abfrage_nach_Belegart()
{
    var ergebnis = await AbfrageAsync(Jahr(G.Belegart));

    ergebnis.Zeilen.Select(z => (z.Schluessel, z.Bezeichnung, z.Wert, z.AnzahlBelege))
        .ShouldBe([("Rechnung", "Rechnung", 2080m, 8), ("Gutschrift", "Gutschrift", -30m, 1)]);
}

[Fact]
public async Task Abfrage_nach_Tag_zaehlt_Belege_mehrfach_und_meldet_das()
{
    var ergebnis = await AbfrageAsync(Jahr(G.Tag) with { Kennzahl = K.Anzahl });

    ergebnis.Mehrfachzuordnung.ShouldBeTrue();
    ergebnis.Zeilen[0].Id.ShouldBe(_bezahlt.Id);
    ergebnis.Zeilen[0].Wert.ShouldBe(6m);
    ergebnis.Zeilen.Single(z => z.Id == SystemIds.TagInbox).Wert.ShouldBe(2m);
    ergebnis.Zeilen.Single(z => z.Id == SystemIds.TagZuPruefen).Wert.ShouldBe(2m);
    ergebnis.Zeilen.Single(z => z.Schluessel == "ohne").ShouldBe(
        new AuswertungZeileDto("ohne", "Ohne Tag", null, null, null, 2m, null, null, 2, []));
    // Zehn Belege, zwölf Zuordnungen: Die Summe zählt jeden Beleg einmal.
    ergebnis.Summe.ShouldBe(10m);
    ergebnis.AnzahlBelege.ShouldBe(10);
}

[Fact]
public async Task Abfrage_Kosten_pro_Monat_unterteilt_nach_Kategorie_entspricht_dem_Dashboard()
{
    var ergebnis = await AbfrageAsync(new()
    {
        Gruppierung = G.Monat,
        Unterteilung = G.Kategorie,
        Zeitraum = Z.Jahr,
        Anzeige = AuswertungAnzeige.Balken,
    });
    var monate = (await DashboardAsync("Monat")).KostenProMonat;

    ergebnis.Zeilen[10].Teile.ShouldBe(
    [
        new AuswertungTeilDto(_software.Id.ToString(), "Software", _software.Id, "#7C3AED", 200m),
        new AuswertungTeilDto(_buero.Id.ToString(), "Büro", _buero.Id, "#1F6FEB", 70m),
        new AuswertungTeilDto("ohne", "Ohne Kategorie", null, "#9AA1AD", 50m),
    ]);
    ergebnis.Zeilen[3].Teile.ShouldBeEmpty();
    for (var i = 0; i < 12; i++)
    {
        ergebnis.Zeilen[i].Teile.Select(t => (t.Id, t.Farbe, t.Wert))
            .ShouldBe(monate[i].NachKategorie.Select(k => (k.Kategorie?.Id, (string?)k.Farbe, k.Summe)), monate[i].Monat);
    }
}

[Fact]
public async Task Abfrage_Filter_nach_Stammdaten_und_Zahlstatus()
{
    (await AbfrageAsync(Jahr(G.Keine) with { Filter = new() { KategorieIds = [_buero.Id] } })).Summe.ShouldBe(1490m);
    (await AbfrageAsync(Jahr(G.Keine) with { Filter = new() { KorrespondentIds = [_alpha.Id] } })).Summe.ShouldBe(300m);
    (await AbfrageAsync(Jahr(G.Keine) with { Filter = new() { TagIds = [_bezahlt.Id] } })).Summe.ShouldBe(1780m);
    (await AbfrageAsync(Jahr(G.Keine) with { Filter = new() { Zahlstatus = Zahlstatus.Bezahlt } })).Summe.ShouldBe(1780m);
}

[Fact]
public async Task Abfrage_meldet_geloeschte_Stammdaten_im_Filter()
{
    var ergebnis = await AbfrageAsync(Jahr(G.Keine) with
    {
        Filter = new() { KategorieIds = [Guid.NewGuid()], KorrespondentIds = [_alpha.Id, Guid.NewGuid()], TagIds = [Guid.NewGuid()] },
    });

    ergebnis.Summe.ShouldBe(0m);
    ergebnis.Hinweise.ShouldBe(
    [
        "Eine gefilterte Kategorie gibt es nicht mehr.",
        "Einen gefilterten Korrespondenten gibt es nicht mehr.",
        "Einen gefilterten Tag gibt es nicht mehr.",
    ]);
}

private static AuswertungKachelDto Jahr(G gruppierung) =>
    new() { Gruppierung = gruppierung, Zeitraum = Z.Jahr, Anzeige = AuswertungAnzeige.Tabelle };
```

- [ ] **Step 2: Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~AuswertungTests.Abfrage_"`
Expected: die neuen Tests scheitern mit `NotSupportedException`.

- [ ] **Step 3: Umsetzen**

Regeln für die Umsetzung (die Tests oben sind verbindlich):

- **Dimension einer Zeile** (gilt gleich für Gruppierung und Unterteilung):

  | Dimension | Schlüssel | Bezeichnung | Id | Farbe | Logo |
  | --- | --- | --- | --- | --- | --- |
  | Kategorie | `KategorieId` | `VollerName` („Ober › Unter") | ja | `Kategorie.Farbe` | – |
  | Oberkategorie | `ElternId ?? KategorieId` | `Name` der Oberkategorie | ja | deren Farbe | – |
  | Korrespondent | `KorrespondentId` | `Name` | ja | – | `AuswertungsDienst.Logo` |
  | Tag | `TagId` | `Name` | ja | – | – |
  | Zahlstatus | Enum-Name | „Offen", „Bezahlt", „Überfällig", „Wird eingezogen" | – | – | – |
  | Belegart | Enum-Name | Enum-Name | – | – | – |

  Fehlt die ID oder gibt es den Stammsatz nicht mehr: Schlüssel `ohne`, Bezeichnung „Ohne Kategorie" /
  „Ohne Korrespondent" / „Ohne Tag", bei Kategorien Farbe `#9AA1AD`.
- **Stammdaten laden:** je benötigter Dimension einmal `AsNoTracking().ToDictionaryAsync` (Kategorien mit `Eltern`
  für `VollerName`).
- **Tag-Gruppierung:** Zellen aus `belege.SelectMany(b => b.Tags, (b, t) => new Zelle { …, TagId = t.TagId })` plus
  Zellen der Belege ohne Tag (`belege.Where(b => !b.Tags.Any())`, `TagId = null`). `Summe`, `AnzahlBelege`,
  `SummeVorjahr` des Ergebnisses kommen aus einer zusätzlichen Abfrage ohne Tag-Dimension. `Mehrfachzuordnung = true`.
- **Zahlstatus als Dimension** (Gruppierung oder Unterteilung): die Zellabfrage läuft je Status einmal über
  `belege.Where(…)` mit `ZahlstatusRegel.Bezahlt(modus, heute)`, `WirdEingezogen(modus, heute)`,
  `OffenNichtUeberfaellig(heute)` und `Ueberfaellig(heute)`; der Status wird an die Summen geschrieben.
- **Sortierung** der Zeilen ohne Zeitachse: `Wert` absteigend, dann `Bezeichnung` (`StringComparer.Ordinal`).
  Gruppen ohne Belege entstehen nicht.
- **Leere Gruppe ausblenden:** die Zeile `ohne` entfällt vor Sortierung und Limit; `Summe` bleibt unverändert.
- **Limit N:** die ersten N Zeilen bleiben, der Rest wird eine Zeile
  `("sonstige", "Sonstige", null, null, null, Kennzahl über den Rest, …)` am Ende; `Teile` der Sonstige-Zeile
  werden ebenso über den Rest gerechnet.
- **Vorjahr je Zeile:** bei `VergleichVorjahr` der Wert derselben Gruppe im Vergleichsbereich, sonst `0`; Gruppen,
  die es nur im Vorjahr gibt, erscheinen nicht.
- **Unterteilung:** `Teile` je Zeile nach der zweiten Dimension, `Wert` absteigend, dann Bezeichnung. Ohne
  Unterteilung ist `Teile` leer.
- **Hinweise:** je Filterliste mit Einträgen eine Zählabfrage; fehlt mindestens eine ID, kommt der Hinweis
  („Eine gefilterte Kategorie gibt es nicht mehr.", „Einen gefilterten Korrespondenten gibt es nicht mehr.",
  „Einen gefilterten Tag gibt es nicht mehr.") in dieser Reihenfolge.

- [ ] **Step 4: Tests laufen lassen – grün**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~AuswertungTests"`
Expected: alle bestanden.

- [ ] **Step 5: Board**

`nexus board step MCA-0112 5 --by claude`. Commit-Nachricht: „Auswertung: Gruppierungen, Unterteilung, Top-N und
Hinweise in der Abfrage-Engine".

### Task 6: Endpunkt und Vertrag

**Files:**

- Modify: `backend/src/Biber.Invoice.Contracts/ApiRouten.cs` (Klasse `Auswertung`, Z. 151-154)
- Modify: `backend/src/Biber.Invoice.Api/Module/Auswertung/AuswertungEndpunkte.cs`
- Modify: `backend/tests/Biber.Invoice.UnitTests/Vertrag/ApiEndpunkte.cs` (nach dem Dashboard-Eintrag, Z. 184-188)
- Modify: `docs/api/openapi.json` (erzeugt)
- Test: `backend/tests/Biber.Invoice.IntegrationTests/Auswertung/AuswertungTests.Abfrage.cs`

**Interfaces:**

- Consumes: `IAuswertungsAbfrage`, `KachelRegeln.Pruefen`.
- Produces: `ApiRouten.Auswertung.Abfrage = "/api/auswertung/abfrage"`; `POST` mit Richtlinie `Lesen`, Body
  `AuswertungAbfrageDto`, Antwort `AuswertungErgebnisDto`, operationId `postAuswertungAbfrage`. Fehler als
  ValidationProblem mit den Schlüsseln `kachel.<feld>`, `zeitraum`, `jahr`.

- [ ] **Step 1: Fehlschlagende Tests ergänzen**

```csharp
[Fact]
public async Task Abfrage_Endpunkt_liefert_das_Ergebnis()
{
    var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).PostJsonAsync(
        ApiRouten.Auswertung.Abfrage,
        new AuswertungAbfrageDto { Kachel = new() { VergleichVorjahr = true }, Zeitraum = DashboardZeitraum.Quartal, Jahr = 2026 });

    antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
    var ergebnis = (await antwort.Content.LesenAsync<AuswertungErgebnisDto>())!;
    ergebnis.Summe.ShouldBe(720.00m);
    ergebnis.Zeitraum.Vergleichsbezeichnung.ShouldBe("Q4 2025");
}

[Fact]
public async Task Abfrage_Endpunkt_weist_unzulaessige_Definitionen_ab()
{
    var client = fabrik.ErzeugeClient();
    var kombination = new AuswertungAbfrageDto { Kachel = new() { Anzeige = AuswertungAnzeige.Zahl, Gruppierung = G.Monat } };
    var jahr = new AuswertungAbfrageDto { Jahr = 1800 };

    var ersteAntwort = await client.PostJsonAsync(ApiRouten.Auswertung.Abfrage, kombination);
    var zweiteAntwort = await client.PostJsonAsync(ApiRouten.Auswertung.Abfrage, jahr);

    ersteAntwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    (await ersteAntwort.Content.ReadAsStringAsync()).ShouldContain("kachel.anzeige");
    zweiteAntwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    (await zweiteAntwort.Content.ReadAsStringAsync()).ShouldContain("jahr");
}

[Fact]
public async Task Abfrage_Endpunkt_verlangt_Anmeldung()
{
    var antwort = await fabrik.ErzeugeAnonymenClient().PostJsonAsync(ApiRouten.Auswertung.Abfrage, new AuswertungAbfrageDto());

    antwort.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
}
```

(`using System.Net;` und `using Biber.Invoice.Contracts;` in der Datei ergänzen.)

- [ ] **Step 2: Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~Abfrage_Endpunkt"`
Expected: Build-Fehler „ApiRouten.Auswertung.Abfrage existiert nicht".

- [ ] **Step 3: Umsetzen**

`ApiRouten.cs`:

```csharp
public static class Auswertung
{
    public const string Dashboard = "/api/dashboard";
    /// <summary>POST: Auswertung einer Kachel berechnen (Editor-Vorschau)</summary>
    public const string Abfrage = "/api/auswertung/abfrage";
}
```

`AuswertungEndpunkte.cs` – Registrierung neben dem Dashboard und Handler:

```csharp
app.MapPost(ApiRouten.Auswertung.Abfrage, AbfrageAsync).RequireAuthorization(Richtlinien.Lesen);
```

```csharp
private static async Task<IResult> AbfrageAsync(AuswertungAbfrageDto abfrage, IAuswertungsAbfrage dienst, CancellationToken ct)
{
    var fehler = KachelRegeln.Pruefen(abfrage.Kachel).ToDictionary(f => $"kachel.{f.Key}", f => f.Value);
    if (!Enum.IsDefined(abfrage.Zeitraum))
    {
        fehler["zeitraum"] = [$"Erlaubt sind {string.Join(", ", Enum.GetNames<DashboardZeitraum>())}."];
    }

    if (abfrage.Jahr is < 1900 or > 9998)
    {
        fehler["jahr"] = ["Das Jahr liegt außerhalb des gültigen Bereichs."];
    }

    return fehler.Count > 0
        ? TypedResults.ValidationProblem(fehler)
        : TypedResults.Ok(await dienst.AbfragenAsync(abfrage, ct));
}
```

`ApiEndpunkte.cs` – nach dem Dashboard-Eintrag. Der Alias `AuswertungRouten` steht seit Task 1 oben in der Datei
(`using AuswertungRouten = Biber.Invoice.Contracts.ApiRouten.Auswertung;`), weil der Namensraum
`Biber.Invoice.UnitTests.Auswertung` den Namen `Auswertung` verdeckt:

```csharp
Post(AuswertungRouten.Abfrage, R.Lesen, "Auswertung einer Kachel berechnen (Editor-Vorschau)") with
{
    Body = typeof(AuswertungAbfrageDto),
    Antwort = typeof(AuswertungErgebnisDto),
},
```

- [ ] **Step 4: Vertrag neu erzeugen**

Run (PowerShell): `$env:BIBER_OPENAPI_SCHREIBEN = '1'; dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests; Remove-Item Env:BIBER_OPENAPI_SCHREIBEN`
Expected: `docs/api/openapi.json` enthält `/api/auswertung/abfrage`, die sieben neuen Records, die fünf neuen
Enums und in `BelegFilterDto` die Felder `richtung` und `belegarten` (auch als Query-Parameter von `GET /api/belege`).
Kennt `OpenApiErzeuger` einen der Typen nicht (z. B. `Richtung?` als Query-Parameter), den Erzeuger nach dem Muster
der vorhandenen Enum-Parameter (`Zahlstatus?`, `ImportQuelle[]`) erweitern.

- [ ] **Step 5: Alle Backend-Tests und Format – grün**

Run: `dotnet build backend/Biber.Invoice.sln -warnaserror`
Run: `dotnet test backend/Biber.Invoice.sln`
Run: `dotnet format backend/Biber.Invoice.sln --verify-no-changes`
Expected: Build und Tests grün. `dotnet format` meldet schon auf dem Stand vor dieser Arbeit 24 `WHITESPACE`-Befunde
in sieben Dateien (unveränderte Zeilen in `BelegAbfragen.cs` Z. 52-58 und `ZahlstatusRegelTests.cs` Z. 41-47,
`TagsKategorien/TagVerwaltung.cs`, vier Migrationen); sie bleiben stehen. Erwartet ist: kein Befund darüber hinaus.

- [ ] **Step 6: Board**

`nexus board step MCA-0112 6 --by claude`. Commit-Nachricht: „Auswertung: Endpunkt POST /api/auswertung/abfrage".

### Task 7: Frontend-Minimum

**Files:**

- Modify: `frontend/src/api/schema.d.ts` (erzeugt), `frontend/src/api/typen.ts`
- Create: `frontend/src/api/auswertung.ts`, `frontend/src/api/auswertung.test.ts`
- Modify: `frontend/src/api/abdeckung.test.ts`
- Create: `frontend/src/mocks/handlers/auswertung.ts`; Modify: `frontend/src/mocks/handlers.ts`
- Create: `frontend/src/features/dashboard/regeln.ts`, `frontend/src/features/dashboard/regeln.test.ts`
- Modify: `frontend/src/features/belege/liste/suche.ts`, `suche.test.ts`, `filterWerte.ts`, `Filterleiste.tsx`,
  `frontend/src/mocks/handlers/belege.ts`

**Interfaces:**

- Consumes: `docs/api/openapi.json`, `docs/api/kachel-regeln.json`.
- Produces:
  - Typen in `typen.ts`: `AuswertungAbfrage`, `AuswertungKachel`, `AuswertungFilter`, `AuswertungErgebnis`,
    `AuswertungZeile`, `AuswertungTeil`, `AuswertungKennzahl`, `AuswertungGruppierung`, `AuswertungZeitraum`,
    `AuswertungAnzeige`, `Richtung`
  - `useAuswertungVorschau(abfrage: AuswertungAbfrage, optionen?: { aktiv?: boolean })` in `api/auswertung.ts`
  - `regeln.ts`: `erlaubteGruppierungen(anzeige)`, `istZeitachse(gruppierung)`, `unterteilungErlaubt(kachel)`,
    `limitErlaubt(gruppierung)`, `vorjahrErlaubt(zeitraum)`, `pruefeKachel(kachel): Partial<Record<string, string>>`
  - `BelegeSuche.richtung?: Richtung`, `BelegeSuche.belegarten?: Belegart[]`

- [ ] **Step 1: Schema erzeugen und Typen ergänzen**

Run (in `frontend/`): `npm run gen:api`

`typen.ts` – alphabetisch einsortieren:

```ts
export type AuswertungAbfrage = S['AuswertungAbfrageDto']
export type AuswertungAnzeige = S['AuswertungAnzeige']
export type AuswertungErgebnis = S['AuswertungErgebnisDto']
export type AuswertungFilter = S['AuswertungFilterDto']
export type AuswertungGruppierung = S['AuswertungGruppierung']
export type AuswertungKachel = S['AuswertungKachelDto']
export type AuswertungKennzahl = S['AuswertungKennzahl']
export type AuswertungTeil = S['AuswertungTeilDto']
export type AuswertungZeile = S['AuswertungZeileDto']
export type AuswertungZeitraum = S['AuswertungZeitraum']
export type Richtung = S['Richtung']
```

(`Richtung` nur ergänzen, wenn der Alias noch fehlt.)

- [ ] **Step 2: Fehlschlagende Tests schreiben**

`src/api/auswertung.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { useAuswertungVorschau } from './auswertung'
import { erwarteDaten, renderMitQuery } from './testHilfe'
import type { AuswertungKachel } from './typen'

const kachel: AuswertungKachel = {
  kennzahl: 'Brutto',
  nebenkennzahl: null,
  gruppierung: 'Keine',
  unterteilung: null,
  zeitraum: 'Dashboard',
  vergleichVorjahr: true,
  limit: null,
  leereGruppeAusblenden: false,
  filter: { richtung: 'Eingang', belegarten: [], ansicht: 'Alle', zahlstatus: null, kategorieIds: [], korrespondentIds: [], tagIds: [] },
  anzeige: 'Zahl',
}

describe('useAuswertungVorschau', () => {
  it('liefert die Kennzahl einer Zahl-Kachel', async () => {
    const { result } = renderMitQuery(() => useAuswertungVorschau({ kachel, zeitraum: 'Monat', jahr: 2026 }))
    const ergebnis = await erwarteDaten(() => result.current)
    expect(ergebnis.zeilen).toHaveLength(1)
    expect(ergebnis.zeilen[0].schluessel).toBe('gesamt')
    expect(ergebnis.summe).toBeGreaterThan(0)
  })

  it('liefert zwölf Monate für „Kosten pro Monat“', async () => {
    const { result } = renderMitQuery(() =>
      useAuswertungVorschau({
        kachel: { ...kachel, gruppierung: 'Monat', zeitraum: 'Jahr', anzeige: 'Balken' },
        zeitraum: 'Monat',
        jahr: 2026,
      }),
    )
    expect((await erwarteDaten(() => result.current)).zeilen).toHaveLength(12)
  })

  it('fragt nicht, solange die Vorschau inaktiv ist', () => {
    const { result } = renderMitQuery(() => useAuswertungVorschau({ kachel, zeitraum: 'Monat', jahr: 2026 }, { aktiv: false }))
    expect(result.current.fetchStatus).toBe('idle')
  })
})
```

`src/features/dashboard/regeln.test.ts`:

```ts
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AuswertungKachel } from '@/api/typen'
import { kachelRegeln, erlaubteGruppierungen, limitErlaubt, pruefeKachel, unterteilungErlaubt, vorjahrErlaubt } from './regeln'

const datei = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../../../docs/api/kachel-regeln.json'), 'utf8'),
) as unknown

const basis: AuswertungKachel = {
  kennzahl: 'Brutto',
  nebenkennzahl: null,
  gruppierung: 'Keine',
  unterteilung: null,
  zeitraum: 'Dashboard',
  vergleichVorjahr: false,
  limit: null,
  leereGruppeAusblenden: false,
  filter: { richtung: 'Eingang', belegarten: [], ansicht: 'Alle', zahlstatus: null, kategorieIds: [], korrespondentIds: [], tagIds: [] },
  anzeige: 'Zahl',
}

describe('Kachel-Regeln', () => {
  it('sind deckungsgleich mit docs/api/kachel-regeln.json', () => {
    expect(kachelRegeln).toEqual(datei)
  })

  it('erlaubte Gruppierungen je Anzeigeart', () => {
    expect(erlaubteGruppierungen('Zahl')).toEqual(['Keine'])
    expect(erlaubteGruppierungen('Linie')).toEqual(['Monat', 'Quartal', 'Jahr'])
  })

  it('Unterteilung, Limit und Vorjahr', () => {
    expect(unterteilungErlaubt({ ...basis, anzeige: 'Balken', gruppierung: 'Monat' })).toBe(true)
    expect(unterteilungErlaubt({ ...basis, anzeige: 'Linie', gruppierung: 'Monat' })).toBe(false)
    expect(unterteilungErlaubt({ ...basis, anzeige: 'Balken', gruppierung: 'Tag' })).toBe(false)
    expect(limitErlaubt('Korrespondent')).toBe(true)
    expect(limitErlaubt('Monat')).toBe(false)
    expect(limitErlaubt('Keine')).toBe(false)
    expect(vorjahrErlaubt('Gesamt')).toBe(false)
    expect(vorjahrErlaubt('Jahr')).toBe(true)
  })

  it('pruefeKachel meldet dieselben Felder wie das Backend', () => {
    expect(pruefeKachel(basis)).toEqual({})
    expect(Object.keys(pruefeKachel({ ...basis, gruppierung: 'Monat' }))).toEqual(['anzeige'])
    expect(Object.keys(pruefeKachel({ ...basis, anzeige: 'Ring', gruppierung: 'Kategorie', kennzahl: 'DurchschnittBrutto' }))).toEqual(['anzeige'])
    expect(Object.keys(pruefeKachel({ ...basis, nebenkennzahl: 'Brutto' }))).toEqual(['nebenkennzahl'])
    expect(Object.keys(pruefeKachel({ ...basis, zeitraum: 'Gesamt', vergleichVorjahr: true }))).toEqual(['vergleichVorjahr'])
    expect(Object.keys(pruefeKachel({ ...basis, anzeige: 'Tabelle', gruppierung: 'Monat', limit: 5 }))).toEqual(['limit'])
    expect(Object.keys(pruefeKachel({ ...basis, anzeige: 'Balken', gruppierung: 'Monat', unterteilung: 'Tag' }))).toEqual(['unterteilung'])
  })
})
```

In `suche.test.ts` (Muster der vorhandenen Fälle):

```ts
it('liest Richtung und Belegarten und verwirft unbekannte Werte', () => {
  expect(sucheValidieren({ richtung: 'Ausgang', belegarten: ['Gutschrift', 'Mahnung'] })).toEqual({
    richtung: 'Ausgang',
    belegarten: ['Gutschrift'],
  })
  expect(sucheValidieren({ richtung: 'Quer' })).toEqual({})
})

it('gibt Richtung und Belegarten an die Abfrage weiter', () => {
  expect(zuAbfrage({ richtung: 'Eingang', belegarten: ['Rechnung'] })).toMatchObject({
    richtung: 'Eingang',
    belegarten: ['Rechnung'],
  })
})
```

- [ ] **Step 3: Tests laufen lassen – rot**

Run (in `frontend/`): `npx vitest run src/api/auswertung.test.ts src/features/dashboard/regeln.test.ts src/features/belege/liste/suche.test.ts`
Expected: Module fehlen bzw. die neuen Fälle scheitern.

- [ ] **Step 4: Umsetzen**

`src/api/auswertung.ts`:

```ts
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, daten } from './client'
import { dashboardKeys } from './dashboard'
import type { AuswertungAbfrage } from './typen'

export const auswertungKeys = {
  /** Unter `dashboard`, damit eine Belegänderung auch die Vorschau erneuert. */
  vorschau: (abfrage: AuswertungAbfrage) => [...dashboardKeys.alle, 'vorschau', abfrage] as const,
}

/** POST /api/auswertung/abfrage – Ergebnis einer Kachel-Definition (Vorschau im Editor). */
export function useAuswertungVorschau(abfrage: AuswertungAbfrage, { aktiv = true }: { aktiv?: boolean } = {}) {
  return useQuery({
    queryKey: auswertungKeys.vorschau(abfrage),
    queryFn: ({ signal }) => daten(api.POST('/api/auswertung/abfrage', { body: abfrage, signal })),
    enabled: aktiv,
    placeholderData: keepPreviousData,
  })
}
```

`abdeckung.test.ts`: `import * as auswertung from './auswertung'`, Eintrag `auswertung` in `module` und
`postAuswertungAbfrage: 'auswertung.useAuswertungVorschau'` in `zuordnung`.

`src/mocks/handlers/auswertung.ts` – rechnet aus den Dashboard-Fixtures, damit Vorschau und festes Dashboard im
Mock dieselben Zahlen zeigen:

```ts
import { HttpResponse } from 'msw'
import type { AuswertungAbfrage, AuswertungErgebnis, AuswertungZeile } from '@/api/typen'
import { db } from '../db'
import { route, type Route } from './gemeinsam'

const monatsnamen = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
]

const zeile = (teil: Partial<AuswertungZeile> & Pick<AuswertungZeile, 'schluessel' | 'bezeichnung' | 'wert'>): AuswertungZeile => ({
  id: null,
  farbe: null,
  logo: null,
  nebenwert: null,
  vorjahr: null,
  anzahlBelege: 0,
  teile: [],
  ...teil,
})

/** Vereinfachte Engine des Mocks: Kosten pro Monat, Top-Korrespondenten und die Kosten-Kennzahl des Designs. */
export function auswertung({ kachel, jahr }: AuswertungAbfrage): AuswertungErgebnis {
  const dashboard = db.dashboard
  const jahrText = String(jahr ?? new Date().getFullYear())
  let zeilen: AuswertungZeile[]
  if (kachel.gruppierung === 'Monat') {
    zeilen = dashboard.kostenProMonat.map((m) =>
      zeile({
        schluessel: m.monat,
        bezeichnung: `${monatsnamen[Number(m.monat.slice(5)) - 1]} ${m.monat.slice(0, 4)}`,
        wert: m.summe,
        vorjahr: kachel.vergleichVorjahr ? m.summeVorjahr : null,
        teile: kachel.unterteilung
          ? m.nachKategorie.map((k) => ({
              schluessel: k.kategorie?.id ?? 'ohne',
              bezeichnung: k.kategorie?.name ?? 'Ohne Kategorie',
              id: k.kategorie?.id ?? null,
              farbe: k.farbe,
              wert: k.summe,
            }))
          : [],
      }),
    )
  } else if (kachel.gruppierung === 'Korrespondent') {
    zeilen = dashboard.topKorrespondenten.slice(0, kachel.limit ?? undefined).map((t) =>
      zeile({
        schluessel: t.korrespondent.id,
        bezeichnung: t.korrespondent.name,
        id: t.korrespondent.id,
        logo: t.logo,
        wert: t.summe,
        anzahlBelege: t.anzahlBelege,
      }),
    )
  } else if (kachel.gruppierung === 'Keine') {
    zeilen = [zeile({ schluessel: 'gesamt', bezeichnung: 'Gesamt', wert: dashboard.kosten.betrag ?? 0, anzahlBelege: dashboard.kosten.anzahl })]
  } else {
    zeilen = []
  }
  const summe = zeilen.reduce((s, z) => s + z.wert, 0)
  return {
    zeitraum: { von: `${jahrText}-01-01`, bis: `${jahrText}-12-31`, bezeichnung: jahrText, vergleichsbezeichnung: null },
    zeilen,
    summe,
    summeVorjahr: null,
    aenderungProzent: kachel.vergleichVorjahr ? dashboard.kosten.aenderungProzent : null,
    anzahlBelege: zeilen.reduce((s, z) => s + z.anzahlBelege, 0),
    mehrfachzuordnung: kachel.gruppierung === 'Tag',
    hinweise: [],
  }
}

export const auswertungRouten: Route[] = [
  route('post', '/api/auswertung/abfrage', 'Lesen', async ({ request }) =>
    HttpResponse.json(auswertung((await request.json()) as AuswertungAbfrage)),
  ),
]
```

In `src/mocks/handlers.ts` `auswertungRouten` importieren und nach `dashboardRouten` einreihen. (Die Signatur des
Antwort-Rückrufs aus `gemeinsam.ts` übernehmen; `/api/ansichten` in `handlers/belege.ts` ist das Muster für einen
POST mit Body.)

`src/features/dashboard/regeln.ts` – Spiegel von `KachelRegeln`:

```ts
import type {
  AuswertungAnzeige,
  AuswertungGruppierung,
  AuswertungKachel,
  AuswertungKennzahl,
  AuswertungZeitraum,
} from '@/api/typen'

/** Spiegel von `KachelRegeln` im Backend; `regeln.test.ts` vergleicht ihn mit `docs/api/kachel-regeln.json`. */
export const kachelRegeln = {
  anzeigen: {
    Zahl: ['Keine'],
    Balken: ['Monat', 'Quartal', 'Jahr', 'Kategorie', 'Oberkategorie', 'Korrespondent', 'Tag', 'Zahlstatus', 'Belegart'],
    Linie: ['Monat', 'Quartal', 'Jahr'],
    Ring: ['Kategorie', 'Oberkategorie', 'Korrespondent', 'Zahlstatus', 'Belegart'],
    Rangliste: ['Kategorie', 'Oberkategorie', 'Korrespondent', 'Tag', 'Zahlstatus', 'Belegart'],
    Tabelle: ['Keine', 'Monat', 'Quartal', 'Jahr', 'Kategorie', 'Oberkategorie', 'Korrespondent', 'Tag', 'Zahlstatus', 'Belegart'],
  },
  zeitachsen: ['Monat', 'Quartal', 'Jahr'],
  ringOhneKennzahlen: ['DurchschnittBrutto'],
  unterteilung: {
    anzeigen: ['Balken', 'Tabelle'],
    dimensionen: ['Kategorie', 'Oberkategorie', 'Korrespondent', 'Zahlstatus', 'Belegart'],
    ohneGruppierungen: ['Keine', 'Tag'],
    ohneKennzahlen: ['DurchschnittBrutto'],
  },
  ohneVorjahr: ['Gesamt'],
  limit: { minimum: 1, maximum: 50 },
  maxFilterIds: 50,
} satisfies {
  anzeigen: Record<AuswertungAnzeige, AuswertungGruppierung[]>
  zeitachsen: AuswertungGruppierung[]
  ringOhneKennzahlen: AuswertungKennzahl[]
  unterteilung: {
    anzeigen: AuswertungAnzeige[]
    dimensionen: AuswertungGruppierung[]
    ohneGruppierungen: AuswertungGruppierung[]
    ohneKennzahlen: AuswertungKennzahl[]
  }
  ohneVorjahr: AuswertungZeitraum[]
  limit: { minimum: number; maximum: number }
  maxFilterIds: number
}

const r = kachelRegeln
const enthaelt = <T>(liste: readonly T[], wert: T) => liste.includes(wert)

export const erlaubteGruppierungen = (anzeige: AuswertungAnzeige): AuswertungGruppierung[] => r.anzeigen[anzeige]

export const istZeitachse = (gruppierung: AuswertungGruppierung) => enthaelt(r.zeitachsen, gruppierung)

/** Ob die Kachel überhaupt eine Unterteilung haben darf (unabhängig von der gewählten Dimension). */
export const unterteilungErlaubt = (kachel: AuswertungKachel) =>
  enthaelt(r.unterteilung.anzeigen, kachel.anzeige) &&
  !enthaelt(r.unterteilung.ohneGruppierungen, kachel.gruppierung) &&
  !enthaelt(r.unterteilung.ohneKennzahlen, kachel.kennzahl)

export const limitErlaubt = (gruppierung: AuswertungGruppierung) => gruppierung !== 'Keine' && !istZeitachse(gruppierung)

export const vorjahrErlaubt = (zeitraum: AuswertungZeitraum) => !enthaelt(r.ohneVorjahr, zeitraum)

/** Meldungen je Feld; leer = zulässig. Dieselben Feldnamen wie `KachelRegeln.Pruefen`. */
export function pruefeKachel(kachel: AuswertungKachel): Partial<Record<string, string>> {
  const fehler: Partial<Record<string, string>> = {}
  if (
    !enthaelt(r.anzeigen[kachel.anzeige], kachel.gruppierung) ||
    (kachel.anzeige === 'Ring' && enthaelt(r.ringOhneKennzahlen, kachel.kennzahl))
  ) {
    fehler.anzeige = 'Diese Anzeigeart passt nicht zur Gruppierung oder Kennzahl.'
  }
  if (
    kachel.unterteilung &&
    (!unterteilungErlaubt(kachel) ||
      !enthaelt(r.unterteilung.dimensionen, kachel.unterteilung) ||
      kachel.unterteilung === kachel.gruppierung)
  ) {
    fehler.unterteilung = 'Diese Unterteilung ist hier nicht möglich.'
  }
  if (kachel.nebenkennzahl && kachel.nebenkennzahl === kachel.kennzahl) {
    fehler.nebenkennzahl = 'Die Nebenkennzahl muss sich von der Kennzahl unterscheiden.'
  }
  if (kachel.vergleichVorjahr && !vorjahrErlaubt(kachel.zeitraum)) {
    fehler.vergleichVorjahr = 'Für „Gesamt“ gibt es keinen Vorjahresvergleich.'
  }
  if (
    kachel.limit != null &&
    (!limitErlaubt(kachel.gruppierung) || kachel.limit < r.limit.minimum || kachel.limit > r.limit.maximum)
  ) {
    fehler.limit = `Das Limit gilt nur für Gruppen ohne Zeitachse und liegt zwischen ${r.limit.minimum} und ${r.limit.maximum}.`
  }
  return fehler
}
```

Belegliste:

- `suche.ts`: Typ-Importe `Belegart`, `Richtung`; `BelegeSuche` um `richtung?: Richtung` und
  `belegarten?: Belegart[]` erweitern; Konstanten
  `export const richtungWerte: Richtung[] = ['Eingang', 'Ausgang']` und
  `export const belegartWerte: Belegart[] = ['Rechnung', 'Gutschrift', 'Quittung']`; in `sucheValidieren`
  `richtung: auswahl(richtungWerte, roh.richtung)` und `belegarten: liste(roh.belegarten, belegartWerte)`; in
  `zuAbfrage` `richtung: suche.richtung` und `belegarten: suche.belegarten`; in `zuFilter`
  `richtung: suche.richtung ?? null` und `belegarten: suche.belegarten ?? []`; die Gegenrichtung (Filter einer
  gespeicherten Ansicht → Suche) ebenso ergänzen (TypeScript nennt jede Stelle, die `BelegFilter` vollständig baut).
- `filterWerte.ts`: `FilterArt` um `'belegart'` erweitern; Kurztext = Richtung („Eingang"/„Ausgang") und
  Belegarten, mit „, " verbunden; leer, wenn beides fehlt.
- `Filterleiste.tsx`: neuer Leistenfilter `belegart` (Titel „Belegart", Icon `receipt_long`) nach dem Muster von
  `herkunft`: ein Auswahlfeld „Richtung" (Alle/Eingang/Ausgang) und drei Kontrollkästchen für die Belegarten;
  Zurücksetzen löscht `richtung` und `belegarten`.
- `mocks/handlers/belege.ts` (`filtereBelege`): `richtung` und `belegarten` aus den Parametern lesen und filtern
  (`b.richtung`, `b.belegart`).

- [ ] **Step 5: Alles im Frontend – grün**

Run (in `frontend/`): `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`
Expected: alles grün, einschließlich `schema.test.ts` und beider `abdeckung.test.ts`.

- [ ] **Step 6: Board und Abschluss der Phase**

`nexus board step MCA-0112 7 --by claude`, Nachweis als Kommentar (Testläufe mit Zahlen), dann
`nexus board move MCA-0112 erledigt --acceptance "POST /api/auswertung/abfrage liefert für alle zulässigen Kachel-Definitionen Ergebnisse; Gleichwertigkeitstests zum DashboardDto grün; Vertrag, Hook und MSW-Handler vorhanden" --by claude`.
Commit-Nachricht: „Dashboard-Baukasten: Frontend-Anbindung der Abfrage und Belegfilter Richtung/Belegart".

---

## Phase 2 – Persistenz (MCA-0113)

Sichtbar ist nach dieser Phase noch nichts; das Frontend zeigt weiter das feste Dashboard. Ergebnis: Dashboards
liegen in der Tabelle `dashboard`. Der erste `GET /api/dashboards` legt „Überblick" und „Mobil" an, genau eines ist
mobil. Admins legen an, speichern (409 bei alter Version), löschen (409 beim letzten) und sortieren um; jede Änderung
schreibt einen Audit-Eintrag. `GET /api/dashboards/{id}/kacheln/{kachelId}/daten` liefert für jede
Auswertungs-Kachel dasselbe wie `POST /api/auswertung/abfrage`. Kaputte Kacheln werden übersprungen und gezählt,
nie ein 500. Hooks, Fixtures, MSW-Handler und Cache-Regel stehen bereit.

### Dateien Phase 2

| Datei | Aufgabe |
| --- | --- |
| `backend/src/Biber.Invoice.Contracts/Dto/Auswertung/DashboardBaukastenDtos.cs` | Enums `KachelArt`, `FertigKachel`; Records `KachelLayoutDto`, `KachelDto`, `DashboardDefinitionDto`, `DashboardSpeichernDto`, `DashboardReihenfolgeDto` |
| `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/KachelRegeln.cs` | Layout- und Dashboard-Prüfung, Mindestgrößen, JSON-Abbild |
| `docs/api/kachel-regeln.json`, `frontend/src/features/dashboard/regeln.ts` | Abgleich der Regeln fürs Frontend |
| `backend/src/Biber.Invoice.Domain/Entitaeten/Dashboard.cs` (neu) | Entität |
| `backend/src/Biber.Invoice.Infrastructure/Persistenz/Konfiguration/DashboardKonfiguration.cs` (neu), `BiberDbContext.cs`, Migration `Dashboards` | Tabelle, jsonb, Concurrency-Token, Indizes |
| `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/DashboardDefinition.cs` (neu) | Gespeicherte Form schreiben, tolerant lesen |
| `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/StandardDashboards.cs` (neu) | „Überblick" und „Mobil" |
| `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/DashboardsDienst.cs`, `DashboardAusgang.cs` (neu) | Lesen, Schreiben, Konflikte, Audit |
| `backend/src/Biber.Invoice.Api/Module/Auswertung/DashboardEndpunkte.cs` (neu), `Contracts/ApiRouten.cs` | Endpunkte |
| `docs/api/openapi.json` | Vertrag |
| `frontend/src/api/dashboards.ts`, `src/mocks/fixtures/dashboards.ts`, `src/mocks/handlers/dashboards.ts` (neu), `src/pwa/cacheRegeln.ts` | Frontend-Minimum |

### Task 8: Verträge und Layout-Regeln

**Files:**

- Modify: `backend/src/Biber.Invoice.Contracts/Dto/Auswertung/DashboardBaukastenDtos.cs` (anhängen nach Z. 131)
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/KachelRegeln.cs` (Konstanten nach Z. 15,
  Mindestgrößen nach Z. 48, neue Methoden nach `Pruefen` Z. 194, `AlsJson` Z. 197-217, Record am Dateiende)
- Create: `backend/tests/Biber.Invoice.UnitTests/Auswertung/KachelLayoutRegelnTests.cs`
- Modify: `docs/api/kachel-regeln.json` (erzeugt)
- Modify: `frontend/src/features/dashboard/regeln.ts` (Z. 50-64)

**Interfaces:**

- Consumes: `AuswertungKachelDto`, `KachelRegeln.Pruefen`.
- Produces:
  - `enum KachelArt { Auswertung, Fertig }`
  - `enum FertigKachel { ZuPruefenListe, OffenUndUeberfaellig, Skonto, Preisaenderungen, Vorsteuer, AblageUndSicherung, DiVerbrauch }`
  - `record KachelLayoutDto(int X, int Y, int B, int H)`
  - `record KachelDto(Guid Id, string Titel, KachelArt Art, KachelLayoutDto Layout, AuswertungKachelDto? Auswertung, FertigKachel? Fertig)`
  - `record DashboardDefinitionDto(Guid Id, string Name, int Reihenfolge, bool IstMobil, int Version, KachelDto[] Kacheln, int UebersprungeneKacheln)`
  - `record DashboardSpeichernDto(string Name, bool IstMobil, int Version, KachelDto[] Kacheln)`
  - `record DashboardReihenfolgeDto(Guid[] Ids)`
  - `KachelRegeln.Spalten = 12`, `.MaxHoehe = 24`, `.MaxY = 999`, `.MaxKacheln = 40`, `.MaxTitelLaenge = 100`,
    `.MaxNameLaenge = 100`
  - `KachelRegeln.FertigMindestgroesse: KachelGroesse`, `KachelRegeln.Mindestgroesse(KachelDto): KachelGroesse`,
    `KachelRegeln.Ueberlappen(KachelLayoutDto, KachelLayoutDto): bool`
  - `KachelRegeln.PruefenKachel(KachelDto): Dictionary<string, string[]>` – Schlüssel relativ zur Kachel (`id`,
    `titel`, `art`, `auswertung`, `auswertung.<feld>`, `fertig`, `layout`)
  - `KachelRegeln.PruefenDashboard(DashboardSpeichernDto?): Dictionary<string, string[]>` – Schlüssel `""` (Body
    fehlt), `name`, `kacheln`, `kacheln[i]`, `kacheln[i].<feld>`
  - `record KachelGroesse(int B, int H)` (Infrastructure, nicht im Vertrag)
  - `kachel-regeln.json` und `kachelRegeln` um `layout` und `dashboard`

- [ ] **Step 1: Fehlschlagende Tests schreiben**

`backend/tests/Biber.Invoice.UnitTests/Auswertung/KachelLayoutRegelnTests.cs`:

```csharp
using System.Text.Json.Nodes;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Infrastructure.Module.Auswertung;
using A = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungAnzeige;
using G = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungGruppierung;

namespace Biber.Invoice.UnitTests.Auswertung;

public sealed class KachelLayoutRegelnTests
{
    private static KachelDto Zahl(int x, int y, int b = 2, int h = 2, string titel = "Kosten") =>
        new(Guid.NewGuid(), titel, KachelArt.Auswertung, new(x, y, b, h), new AuswertungKachelDto(), null);

    private static KachelDto Fertig(int x, int y, int b = 4, int h = 5) =>
        new(Guid.NewGuid(), "Skonto", KachelArt.Fertig, new(x, y, b, h), null, FertigKachel.Skonto);

    private static DashboardSpeichernDto Dashboard(params KachelDto[] kacheln) => new("Test", false, 1, kacheln);

    [Fact]
    public void Gueltige_Kacheln_und_Dashboards_haben_keine_Fehler()
    {
        KachelRegeln.PruefenKachel(Zahl(0, 0)).ShouldBeEmpty();
        KachelRegeln.PruefenKachel(Zahl(10, 22)).ShouldBeEmpty();
        KachelRegeln.PruefenKachel(Fertig(8, 0)).ShouldBeEmpty();
        KachelRegeln.PruefenDashboard(Dashboard(Zahl(0, 0), Zahl(2, 0), Fertig(8, 0))).ShouldBeEmpty();
    }

    [Theory]
    [InlineData(-1, 0, 2, 2)]
    [InlineData(0, -1, 2, 2)]
    [InlineData(0, 1000, 2, 2)]
    [InlineData(11, 0, 2, 2)]
    [InlineData(0, 0, 13, 2)]
    [InlineData(0, 0, 0, 2)]
    [InlineData(0, 0, 2, 0)]
    [InlineData(0, 0, 2, 25)]
    [InlineData(int.MaxValue, 0, 2, 2)]
    public void Layout_ausserhalb_des_Rasters(int x, int y, int b, int h) =>
        KachelRegeln.PruefenKachel(Zahl(x, y, b, h)).Keys.ShouldBe(["layout"]);

    [Theory]
    [InlineData(A.Zahl, G.Keine, 1, 2)]
    [InlineData(A.Balken, G.Monat, 3, 3)]
    [InlineData(A.Linie, G.Monat, 4, 2)]
    [InlineData(A.Ring, G.Kategorie, 2, 3)]
    [InlineData(A.Rangliste, G.Kategorie, 3, 2)]
    [InlineData(A.Tabelle, G.Keine, 2, 3)]
    public void Unter_der_Mindestgroesse_je_Anzeigeart(A anzeige, G gruppierung, int b, int h)
    {
        var kachel = Zahl(0, 0, b, h) with { Auswertung = new() { Anzeige = anzeige, Gruppierung = gruppierung } };

        var fehler = KachelRegeln.PruefenKachel(kachel);

        fehler.Keys.ShouldBe(["layout"]);
        fehler["layout"][0].ShouldStartWith("Mindestgröße");
    }

    [Fact]
    public void Mindestgroesse_der_Fertigkachel()
    {
        KachelRegeln.Mindestgroesse(Fertig(0, 0)).ShouldBe(new KachelGroesse(3, 3));
        KachelRegeln.Mindestgroesse(Zahl(0, 0)).ShouldBe(new KachelGroesse(2, 2));
        KachelRegeln.PruefenKachel(Fertig(0, 0, 2, 5)).Keys.ShouldBe(["layout"]);
    }

    [Fact]
    public void Art_und_Inhalt_muessen_zusammenpassen()
    {
        var zahl = Zahl(0, 0);
        var fertig = Fertig(0, 0);

        KachelRegeln.PruefenKachel(zahl with { Auswertung = null }).Keys.ShouldBe(["auswertung"]);
        KachelRegeln.PruefenKachel(zahl with { Fertig = FertigKachel.Skonto }).Keys.ShouldBe(["fertig"]);
        KachelRegeln.PruefenKachel(fertig with { Fertig = null }).Keys.ShouldBe(["fertig"]);
        KachelRegeln.PruefenKachel(fertig with { Fertig = (FertigKachel)99 }).Keys.ShouldBe(["fertig"]);
        KachelRegeln.PruefenKachel(fertig with { Auswertung = new() }).Keys.ShouldBe(["auswertung"]);
        KachelRegeln.PruefenKachel(zahl with { Art = (KachelArt)7 }).Keys.ShouldBe(["art"]);
    }

    [Fact]
    public void Titel_und_ID()
    {
        KachelRegeln.PruefenKachel(Zahl(0, 0, titel: " ")).Keys.ShouldBe(["titel"]);
        KachelRegeln.PruefenKachel(Zahl(0, 0, titel: new string('x', 101))).Keys.ShouldBe(["titel"]);
        KachelRegeln.PruefenKachel(Zahl(0, 0, titel: new string('x', 100))).ShouldBeEmpty();
        KachelRegeln.PruefenKachel(Zahl(0, 0) with { Titel = null! }).Keys.ShouldBe(["titel"]);
        KachelRegeln.PruefenKachel(Zahl(0, 0) with { Id = Guid.Empty }).Keys.ShouldBe(["id"]);
    }

    [Fact]
    public void Fehler_der_Auswertung_tragen_den_Pfad_der_Kachel()
    {
        var falsch = Zahl(2, 0) with { Auswertung = new() { Gruppierung = G.Monat } };

        KachelRegeln.PruefenDashboard(Dashboard(Zahl(0, 0), falsch)).Keys.ShouldBe(["kacheln[1].auswertung.anzeige"]);
    }

    [Fact]
    public void Ueberlappung_doppelte_IDs_und_Obergrenze()
    {
        var erste = Zahl(0, 0, 4, 2);
        var ueberlappend = Zahl(3, 1, titel: "Zweite");
        var doppelt = Zahl(6, 0) with { Id = erste.Id };

        var fehler = KachelRegeln.PruefenDashboard(Dashboard(erste, ueberlappend, doppelt));

        fehler.Keys.ShouldBe(["kacheln[1].layout", "kacheln[2].id"], ignoreOrder: true);
        fehler["kacheln[1].layout"].ShouldBe(["Die Kachel überlappt „Kosten“."]);

        var viele = Enumerable.Range(0, 41).Select(i => Zahl(0, i * 2)).ToArray();
        KachelRegeln.PruefenDashboard(Dashboard(viele)).Keys.ShouldBe(["kacheln"]);
        KachelRegeln.PruefenDashboard(Dashboard(viele[..40])).ShouldBeEmpty();
    }

    [Fact]
    public void Name_Kachelliste_und_ausdrueckliches_null()
    {
        KachelRegeln.PruefenDashboard(null).Keys.ShouldBe([""]);
        KachelRegeln.PruefenDashboard(Dashboard() with { Name = "  " }).Keys.ShouldBe(["name"]);
        KachelRegeln.PruefenDashboard(Dashboard() with { Name = new string('x', 101) }).Keys.ShouldBe(["name"]);
        KachelRegeln.PruefenDashboard(Dashboard() with { Name = null! }).Keys.ShouldBe(["name"]);
        KachelRegeln.PruefenDashboard(Dashboard() with { Kacheln = null! }).Keys.ShouldBe(["kacheln"]);
        KachelRegeln.PruefenDashboard(Dashboard(Zahl(0, 0), null!)).Keys.ShouldBe(["kacheln[1]"]);
        KachelRegeln.PruefenDashboard(Dashboard(Zahl(0, 0) with { Layout = null! })).Keys.ShouldBe(["kacheln[0].layout"]);
    }

    [Fact]
    public void Json_Abbild_enthaelt_Layout_und_Dashboard_Grenzen()
    {
        var json = JsonNode.Parse(KachelRegeln.AlsJson())!;

        json["layout"]!["spalten"]!.GetValue<int>().ShouldBe(12);
        json["layout"]!["mindestgroesse"]!["Balken"]!.ToJsonString().ShouldBe("""{"b":4,"h":3}""");
        json["layout"]!["fertigMindestgroesse"]!.ToJsonString().ShouldBe("""{"b":3,"h":3}""");
        json["dashboard"]!["maxKacheln"]!.GetValue<int>().ShouldBe(40);
    }
}
```

- [ ] **Step 2: Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~KachelLayoutRegelnTests"`
Expected: Build-Fehler CS0246 „Der Typ- oder Namespacename ‚KachelDto' wurde nicht gefunden" (ebenso `KachelArt`,
`FertigKachel`, `DashboardSpeichernDto`, `KachelGroesse`).

- [ ] **Step 3: Umsetzen**

`DashboardBaukastenDtos.cs` – am Dateiende anhängen:

```csharp
/// <summary>Art einer Kachel: Auswertung (Abfrage-Engine) oder Fertigkachel (bestehende Spezialkarte).</summary>
public enum KachelArt
{
    Auswertung,
    Fertig,
}

/// <summary>Die heutigen Spezialkarten als Fertigkacheln. Neue Werte nur anhängen.</summary>
public enum FertigKachel
{
    ZuPruefenListe,
    OffenUndUeberfaellig,
    Skonto,
    Preisaenderungen,
    Vorsteuer,
    AblageUndSicherung,
    DiVerbrauch,
}

/// <summary>Position und Größe im 12-Spalten-Raster: <see cref="B"/> Breite in Spalten, <see cref="H"/> Höhe in Zeilen.</summary>
public sealed record KachelLayoutDto(int X, int Y, int B, int H);

/// <summary>
/// Eine Kachel. Bei <see cref="KachelArt.Auswertung"/> ist <see cref="Auswertung"/> gesetzt, bei
/// <see cref="KachelArt.Fertig"/> ist es <see cref="Fertig"/>; das jeweils andere ist <c>null</c>.
/// </summary>
public sealed record KachelDto(
    Guid Id,
    string Titel,
    KachelArt Art,
    KachelLayoutDto Layout,
    AuswertungKachelDto? Auswertung,
    FertigKachel? Fertig);

/// <summary>
/// Ein Dashboard mit allen lesbaren Kacheln. <see cref="UebersprungeneKacheln"/> zählt gespeicherte Kacheln, die sich
/// nicht lesen ließen oder gegen die Regeln verstoßen; sie fehlen in <see cref="Kacheln"/>.
/// </summary>
public sealed record DashboardDefinitionDto(
    Guid Id,
    string Name,
    int Reihenfolge,
    bool IstMobil,
    int Version,
    KachelDto[] Kacheln,
    int UebersprungeneKacheln);

/// <summary>Body von POST und PUT. <see cref="Version"/> ist die geladene Version (PUT); beim Anlegen wird sie ignoriert.</summary>
public sealed record DashboardSpeichernDto(string Name, bool IstMobil, int Version, KachelDto[] Kacheln);

/// <summary>Neue Reihenfolge: jede Dashboard-ID genau einmal.</summary>
public sealed record DashboardReihenfolgeDto(Guid[] Ids);
```

`KachelRegeln.cs` – nach `MaxFilterIds` (Z. 15):

```csharp
public const int Spalten = 12;
public const int MaxHoehe = 24;
public const int MaxY = 999;
public const int MaxKacheln = 40;
public const int MaxTitelLaenge = 100;
public const int MaxNameLaenge = 100;
```

Nach dem Dictionary `Anzeigen` (Z. 48):

```csharp
/// <summary>Kleinste Breite und Höhe je Anzeigeart; darunter ist das Diagramm nicht lesbar.</summary>
private static readonly Dictionary<AuswertungAnzeige, KachelGroesse> Mindestgroessen = new()
{
    [AuswertungAnzeige.Zahl] = new(2, 2),
    [AuswertungAnzeige.Balken] = new(4, 3),
    [AuswertungAnzeige.Linie] = new(4, 3),
    [AuswertungAnzeige.Ring] = new(3, 3),
    [AuswertungAnzeige.Rangliste] = new(3, 3),
    [AuswertungAnzeige.Tabelle] = new(3, 3),
};

/// <summary>Mindestgröße jeder Fertigkachel.</summary>
public static KachelGroesse FertigMindestgroesse { get; } = new(3, 3);
```

Nach `Pruefen` (Z. 194):

```csharp
public static KachelGroesse Mindestgroesse(KachelDto kachel) =>
    kachel is { Art: KachelArt.Auswertung, Auswertung: { } auswertung }
    && Mindestgroessen.TryGetValue(auswertung.Anzeige, out var groesse)
        ? groesse
        : FertigMindestgroesse;

/// <summary>Zwei Rechtecke überlappen, wenn sie sich in beiden Achsen schneiden (Berühren ist erlaubt).</summary>
public static bool Ueberlappen(KachelLayoutDto a, KachelLayoutDto b) =>
    a.X < b.X + b.B && b.X < a.X + a.B && a.Y < b.Y + b.H && b.Y < a.Y + a.H;

/// <summary>
/// Prüft eine Kachel ohne ihre Nachbarn; leer = gültig. Schlüssel relativ zur Kachel: <c>id</c>, <c>titel</c>,
/// <c>art</c>, <c>auswertung</c>, <c>auswertung.&lt;feld&gt;</c> (aus <see cref="Pruefen"/>), <c>fertig</c>, <c>layout</c>.
/// </summary>
public static Dictionary<string, string[]> PruefenKachel(KachelDto kachel)
{
    var fehler = new Dictionary<string, string[]>();
    void Melden(string feld, string meldung) => fehler.TryAdd(feld, [meldung]);

    if (kachel.Id == Guid.Empty)
    {
        Melden("id", "Die Kachel braucht eine ID.");
    }

    // Ein ausdrückliches null im JSON landet auch in nicht-nullbaren Feldern.
    if (string.IsNullOrWhiteSpace(kachel.Titel))
    {
        Melden("titel", "Der Titel fehlt.");
    }
    else if (kachel.Titel.Length > MaxTitelLaenge)
    {
        Melden("titel", $"Der Titel darf höchstens {MaxTitelLaenge} Zeichen haben.");
    }

    if (!Enum.IsDefined(kachel.Art))
    {
        Melden("art", "Unbekannte Kachel-Art.");
        return fehler;
    }

    if (kachel.Art == KachelArt.Auswertung)
    {
        if (kachel.Auswertung is null)
        {
            Melden("auswertung", "Die Auswertung fehlt.");
        }
        else
        {
            foreach (var (feld, meldungen) in Pruefen(kachel.Auswertung))
            {
                fehler.TryAdd($"auswertung.{feld}", meldungen);
            }
        }

        if (kachel.Fertig is not null)
        {
            Melden("fertig", "Eine Auswertungs-Kachel hat keine Fertigkachel.");
        }
    }
    else
    {
        if (kachel.Fertig is not { } fertig || !Enum.IsDefined(fertig))
        {
            Melden("fertig", "Die Fertigkachel fehlt oder ist unbekannt.");
        }

        if (kachel.Auswertung is not null)
        {
            Melden("auswertung", "Eine Fertigkachel hat keine Auswertung.");
        }
    }

    // Mindestgröße nur prüfen, wenn die Anzeigeart feststeht.
    var inhaltFehlerhaft = fehler.Keys.Any(k => k.StartsWith("auswertung", StringComparison.Ordinal));
    if (kachel.Layout is not { } layout)
    {
        Melden("layout", "Position und Größe fehlen.");
    }
    else if (layout.X < 0 || layout.Y < 0 || layout.Y > MaxY || layout.B < 1 || layout.B > Spalten
             || layout.X > Spalten - layout.B || layout.H < 1 || layout.H > MaxHoehe)
    {
        // X > Spalten − B statt X + B > Spalten: kein Überlauf bei großen Werten.
        Melden("layout", $"Die Kachel liegt außerhalb des Rasters ({Spalten} Spalten, höchstens {MaxHoehe} Zeilen hoch).");
    }
    else if (!inhaltFehlerhaft && Mindestgroesse(kachel) is var mindest && (layout.B < mindest.B || layout.H < mindest.H))
    {
        var art = kachel.Art == KachelArt.Auswertung ? kachel.Auswertung!.Anzeige.ToString() : "Fertigkachel";
        Melden("layout", $"Mindestgröße für „{art}“ ist {mindest.B} × {mindest.H}.");
    }

    return fehler;
}

/// <summary>
/// Prüft ein ganzes Dashboard; leer = gültig. Schlüssel: <c>""</c> (Body fehlt), <c>name</c>, <c>kacheln</c>,
/// <c>kacheln[i]</c>, <c>kacheln[i].&lt;feld&gt;</c>. Überlappung meldet die spätere Kachel.
/// </summary>
public static Dictionary<string, string[]> PruefenDashboard(DashboardSpeichernDto? dashboard)
{
    var fehler = new Dictionary<string, string[]>();
    void Melden(string feld, string meldung) => fehler.TryAdd(feld, [meldung]);

    if (dashboard is null)
    {
        Melden("", "Die Dashboard-Definition fehlt.");
        return fehler;
    }

    if (string.IsNullOrWhiteSpace(dashboard.Name))
    {
        Melden("name", "Der Name fehlt.");
    }
    else if (dashboard.Name.Trim().Length > MaxNameLaenge)
    {
        Melden("name", $"Der Name darf höchstens {MaxNameLaenge} Zeichen haben.");
    }

    if (dashboard.Kacheln is null)
    {
        Melden("kacheln", "Die Kachel-Liste fehlt.");
        return fehler;
    }

    if (dashboard.Kacheln.Length > MaxKacheln)
    {
        Melden("kacheln", $"Ein Dashboard hat höchstens {MaxKacheln} Kacheln.");
        return fehler;
    }

    var ids = new HashSet<Guid>();
    var platziert = new List<KachelDto>();
    for (var i = 0; i < dashboard.Kacheln.Length; i++)
    {
        var kachel = dashboard.Kacheln[i];
        var praefix = $"kacheln[{i}]";
        if (kachel is null)
        {
            Melden(praefix, "Die Kachel fehlt.");
            continue;
        }

        var eigene = PruefenKachel(kachel);
        foreach (var (feld, meldungen) in eigene)
        {
            fehler.TryAdd($"{praefix}.{feld}", meldungen);
        }

        if (kachel.Id != Guid.Empty && !ids.Add(kachel.Id))
        {
            Melden($"{praefix}.id", "Die ID kommt im Dashboard mehrfach vor.");
        }

        if (eigene.ContainsKey("layout"))
        {
            continue;
        }

        var ueberlappt = platziert.FirstOrDefault(p => Ueberlappen(p.Layout, kachel.Layout));
        if (ueberlappt is null)
        {
            platziert.Add(kachel);
        }
        else
        {
            Melden($"{praefix}.layout", $"Die Kachel überlappt „{ueberlappt.Titel}“.");
        }
    }

    return fehler;
}
```

`AlsJson` – im anonymen Objekt nach `MaxFilterIds`:

```csharp
Layout = new
{
    Spalten,
    MaxHoehe,
    MaxY,
    Mindestgroesse = Mindestgroessen.ToDictionary(e => e.Key.ToString(), e => e.Value),
    FertigMindestgroesse,
},
Dashboard = new { MaxKacheln, MaxTitelLaenge, MaxNameLaenge },
```

Am Dateiende (nach der Klasse, gleicher Namensraum):

```csharp
/// <summary>Breite und Höhe in Rasterzellen.</summary>
public sealed record KachelGroesse(int B, int H);
```

- [ ] **Step 4: Tests laufen lassen – grün, Regel-Datei neu erzeugen**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~KachelLayoutRegelnTests|FullyQualifiedName~KachelRegelnTests"`
Expected: `KachelLayoutRegelnTests` grün; `KachelRegelnTests.Datei_kachel_regeln_json_entspricht_den_Regeln` rot
(`layout` und `dashboard` fehlen in der Datei).

Run (PowerShell): `$env:BIBER_OPENAPI_SCHREIBEN = '1'; dotnet test backend/tests/Biber.Invoice.UnitTests --filter KachelRegelnTests; Remove-Item Env:BIBER_OPENAPI_SCHREIBEN`
Expected: `docs/api/kachel-regeln.json` enthält am Ende `"layout": { "spalten": 12, … }` und
`"dashboard": { "maxKacheln": 40, "maxTitelLaenge": 100, "maxNameLaenge": 100 }`; ein zweiter Lauf ohne Variable ist
grün.

- [ ] **Step 5: Frontend-Spiegel – rot, dann grün**

Run (in `frontend/`): `npx vitest run src/features/dashboard/regeln.test.ts`
Expected: „sind deckungsgleich mit docs/api/kachel-regeln.json" scheitert (`layout`, `dashboard` fehlen).

`src/features/dashboard/regeln.ts` – im Objekt nach `maxFilterIds: 50,`:

```ts
  layout: {
    spalten: 12,
    maxHoehe: 24,
    maxY: 999,
    mindestgroesse: {
      Zahl: { b: 2, h: 2 },
      Balken: { b: 4, h: 3 },
      Linie: { b: 4, h: 3 },
      Ring: { b: 3, h: 3 },
      Rangliste: { b: 3, h: 3 },
      Tabelle: { b: 3, h: 3 },
    },
    fertigMindestgroesse: { b: 3, h: 3 },
  },
  dashboard: { maxKacheln: 40, maxTitelLaenge: 100, maxNameLaenge: 100 },
```

und im `satisfies`-Typ nach `maxFilterIds: number`:

```ts
  layout: {
    spalten: number
    maxHoehe: number
    maxY: number
    mindestgroesse: Record<AuswertungAnzeige, { b: number; h: number }>
    fertigMindestgroesse: { b: number; h: number }
  }
  dashboard: { maxKacheln: number; maxTitelLaenge: number; maxNameLaenge: number }
```

Run (in `frontend/`): `npx vitest run src/features/dashboard/regeln.test.ts` und `npm run typecheck`
Expected: grün.

- [ ] **Step 6: Board**

`nexus board step MCA-0113 1 --by claude`. Commit-Nachricht: „Dashboard-Baukasten: Kachel- und Dashboard-Verträge mit
Layout-Regeln".

### Task 9: Entität Dashboard und Migration

**Files:**

- Create: `backend/src/Biber.Invoice.Domain/Entitaeten/Dashboard.cs`
- Create: `backend/src/Biber.Invoice.Infrastructure/Persistenz/Konfiguration/DashboardKonfiguration.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Persistenz/BiberDbContext.cs` (nach Z. 40)
- Create (erzeugt): `backend/src/Biber.Invoice.Infrastructure/Persistenz/Migrationen/<Zeitstempel>_Dashboards.cs`,
  `…_Dashboards.Designer.cs`; Modify (erzeugt): `BiberDbContextModelSnapshot.cs`
- Test: `backend/tests/Biber.Invoice.IntegrationTests/Persistenz/SchemaTests.cs` (Usings Z. 1-7, Tests vor
  `Benachrichtigung` Z. 399, Helfer vor der letzten Klammer Z. 427)

**Interfaces:**

- Consumes: `SnakeCase.Anwenden`, `ApplyConfigurationsFromAssembly`.
- Produces:
  - `class Dashboard { Guid Id; string Name; int Reihenfolge; bool IstMobil; int Version; string Definition; DateTimeOffset GeaendertAm }`
  - `DashboardKonfiguration.NameIndex = "ix_dashboard_name"`, `DashboardKonfiguration.MobilIndex = "ix_dashboard_ist_mobil"`
  - `BiberDbContext.Dashboards`
  - Tabelle `dashboard`: `definition jsonb`, `name varchar(100)`, eindeutiger Index auf `name`, eindeutiger
    Partial-Index auf `ist_mobil` mit Filter `ist_mobil`; `version` ist Concurrency-Token.

- [ ] **Step 1: Fehlschlagende Schema-Tests schreiben**

In `SchemaTests.cs` die Usings `System.Text.Json.Nodes` und `Biber.Invoice.Infrastructure.Persistenz.Konfiguration`
ergänzen. Vor `private static Benachrichtigung Benachrichtigung(…)`:

```csharp
// Die Dashboard-Tests leeren die Datenbank: andere Testklassen hinterlassen „Überblick" und „Mobil".
[Fact]
public async Task Dashboard_Definition_ist_jsonb()
{
    await fabrik.ZuruecksetzenAsync();
    const string definition =
        """{"schema":1,"kacheln":[{"id":"d1000000-0000-4000-8000-000000000001","titel":"Kosten","art":"Fertig"}]}""";

    var gespeichert = await fabrik.SpeichernAsync(NeuesDashboard("Roundtrip", definition: definition));
    var geladen = await LadenAsync<Dashboard>(d => d.Id == gespeichert.Id);

    // jsonb normalisiert Leerzeichen und Schlüsselreihenfolge – verglichen wird der Inhalt.
    JsonNode.DeepEquals(JsonNode.Parse(geladen.Definition), JsonNode.Parse(definition)).ShouldBeTrue();
    (geladen.Name, geladen.Reihenfolge, geladen.IstMobil, geladen.Version, geladen.GeaendertAm)
        .ShouldBe(("Roundtrip", 0, false, 1, Jetzt));
}

[Fact]
public async Task Dashboard_Name_ist_eindeutig()
{
    await fabrik.ZuruecksetzenAsync();
    await fabrik.SpeichernAsync(NeuesDashboard("Doppelt"));

    var fehler = await Should.ThrowAsync<DbUpdateException>(() => fabrik.SpeichernAsync(NeuesDashboard("Doppelt")));

    var postgres = fehler.InnerException.ShouldBeOfType<PostgresException>();
    postgres.SqlState.ShouldBe(PostgresErrorCodes.UniqueViolation);
    postgres.ConstraintName.ShouldBe(DashboardKonfiguration.NameIndex);
}

[Fact]
public async Task Dashboard_nur_eines_ist_mobil()
{
    await fabrik.ZuruecksetzenAsync();
    await fabrik.SpeichernAsync(NeuesDashboard("Eins"));
    await fabrik.SpeichernAsync(NeuesDashboard("Zwei"));
    await fabrik.SpeichernAsync(NeuesDashboard("Unterwegs", mobil: true));

    var fehler = await Should.ThrowAsync<DbUpdateException>(
        () => fabrik.SpeichernAsync(NeuesDashboard("Auch unterwegs", mobil: true)));

    var postgres = fehler.InnerException.ShouldBeOfType<PostgresException>();
    postgres.SqlState.ShouldBe(PostgresErrorCodes.UniqueViolation);
    postgres.ConstraintName.ShouldBe(DashboardKonfiguration.MobilIndex);
}

[Fact]
public async Task Dashboard_Version_ist_Concurrency_Token()
{
    await fabrik.ZuruecksetzenAsync();
    var dashboard = await fabrik.SpeichernAsync(NeuesDashboard("Konkurrenz"));
    using var ersterScope = fabrik.ErzeugeScope();
    using var zweiterScope = fabrik.ErzeugeScope();
    var erster = ersterScope.ServiceProvider.GetRequiredService<BiberDbContext>();
    var zweiter = zweiterScope.ServiceProvider.GetRequiredService<BiberDbContext>();
    var a = await erster.Dashboards.SingleAsync(d => d.Id == dashboard.Id);
    var b = await zweiter.Dashboards.SingleAsync(d => d.Id == dashboard.Id);

    a.Name = "Erster";
    a.Version++;
    await erster.SaveChangesAsync();
    b.Name = "Zweiter";
    b.Version++;

    await Should.ThrowAsync<DbUpdateConcurrencyException>(() => zweiter.SaveChangesAsync());
}
```

Vor der letzten Klammer der Klasse:

```csharp
private static Dashboard NeuesDashboard(string name, bool mobil = false, string? definition = null) => new()
{
    Id = Guid.NewGuid(),
    Name = name,
    IstMobil = mobil,
    Version = 1,
    Definition = definition ?? """{"schema":1,"kacheln":[]}""",
    GeaendertAm = Jetzt,
};
```

- [ ] **Step 2: Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~SchemaTests.Dashboard_"`
Expected: Build-Fehler CS0246 „‚Dashboard' wurde nicht gefunden" (ebenso `DashboardKonfiguration`).

- [ ] **Step 3: Entität, Konfiguration und DbSet**

`backend/src/Biber.Invoice.Domain/Entitaeten/Dashboard.cs`:

```csharp
namespace Biber.Invoice.Domain.Entitaeten;

/// <summary>
/// Benanntes Dashboard. <see cref="Definition"/> ist jsonb <c>{ "schema": 1, "kacheln": [...] }</c>
/// (Form: <c>DashboardDefinition</c> in der Infrastruktur). <see cref="Version"/> ist das Concurrency-Token; wer
/// ändert, erhöht es.
/// </summary>
public class Dashboard
{
    public Guid Id { get; set; }

    public string Name { get; set; } = "";

    public int Reihenfolge { get; set; }

    /// <summary>Genau ein Dashboard ist mobil (Partial-Unique-Index); der Dienst hält das ein.</summary>
    public bool IstMobil { get; set; }

    public int Version { get; set; }

    public string Definition { get; set; } = """{"schema":1,"kacheln":[]}""";

    public DateTimeOffset GeaendertAm { get; set; }
}
```

`backend/src/Biber.Invoice.Infrastructure/Persistenz/Konfiguration/DashboardKonfiguration.cs`:

```csharp
using Biber.Invoice.Domain.Entitaeten;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Biber.Invoice.Infrastructure.Persistenz.Konfiguration;

public sealed class DashboardKonfiguration : IEntityTypeConfiguration<Dashboard>
{
    /// <summary>Indexnamen in Kleinbuchstaben, damit <c>SnakeCase</c> sie unverändert lässt.</summary>
    public const string NameIndex = "ix_dashboard_name";
    public const string MobilIndex = "ix_dashboard_ist_mobil";

    public void Configure(EntityTypeBuilder<Dashboard> builder)
    {
        builder.HasKey(d => d.Id);
        builder.Property(d => d.Name).HasMaxLength(100);
        builder.Property(d => d.Definition).HasColumnType("jsonb");
        builder.Property(d => d.Version).IsConcurrencyToken();
        builder.HasIndex(d => d.Name).IsUnique().HasDatabaseName(NameIndex);
        builder.HasIndex(d => d.IstMobil).IsUnique().HasFilter("ist_mobil").HasDatabaseName(MobilIndex);
    }
}
```

`BiberDbContext.cs` – nach `BankleitzahlenStaende` (Z. 40):

```csharp
public DbSet<Dashboard> Dashboards => Set<Dashboard>();
```

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~MigrationTests"`
Expected: `Modell_hat_keine_ausstehenden_Aenderungen` rot (das Modell hat eine Tabelle ohne Migration).

- [ ] **Step 4: Migration erzeugen**

Run (in `backend/`): `dotnet tool run dotnet-ef migrations add Dashboards --project src/Biber.Invoice.Infrastructure --startup-project src/Biber.Invoice.Api --output-dir Persistenz/Migrationen`
Der Befehl baut das Startup-Projekt. Läuft `Biber.Invoice.Api` in der IDE (gesperrtes `bin/Debug`), `--configuration
Release` anhängen.
Expected: neue Migration nach `20261201110849_SkontoTag`. `Up` legt die Tabelle `dashboard` an (`id uuid`,
`name character varying(100)`, `reihenfolge integer`, `ist_mobil boolean`, `version integer`, `definition jsonb`,
`geaendert_am timestamp with time zone`) und die Indizes `ix_dashboard_name` (eindeutig) und
`ix_dashboard_ist_mobil` (eindeutig, `filter: "ist_mobil"`). `Down` löscht die Tabelle. Steht etwas anderes darin
(z. B. Änderungen an fremden Tabellen), die Migration verwerfen
(`dotnet tool run dotnet-ef migrations remove …` mit denselben Projekt-Argumenten) und das Modell prüfen.

- [ ] **Step 5: Tests laufen lassen – grün**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~SchemaTests|FullyQualifiedName~MigrationTests"`
Expected: grün, einschließlich der vier `Dashboard_`-Tests und `Modell_hat_keine_ausstehenden_Aenderungen`.

Run: `dotnet format backend/Biber.Invoice.sln --verify-no-changes`
Expected: nur die 24 bekannten Befunde (siehe Task 6, Step 5). Meldet `dotnet format` zusätzlich die neue Migration,
nur deren Dateien formatieren: `dotnet format whitespace backend/Biber.Invoice.sln --include <die beiden neuen
Migrationsdateien>` und erneut prüfen.

- [ ] **Step 6: Board**

`nexus board step MCA-0113 2 --by claude`. Commit-Nachricht: „Dashboard-Baukasten: Tabelle dashboard mit jsonb-
Definition, Concurrency-Token und mobilem Partial-Index".

### Task 10: Standard-Dashboards und tolerantes Lesen

**Files:**

- Create: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/DashboardDefinition.cs`
- Create: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/StandardDashboards.cs`
- Create: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/DashboardsDienst.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/AuswertungModul.cs` (nach Z. 15)
- Test: `backend/tests/Biber.Invoice.UnitTests/Auswertung/DashboardDefinitionTests.cs`,
  `StandardDashboardsTests.cs` (neu)
- Test: `backend/tests/Biber.Invoice.IntegrationTests/Auswertung/DashboardsTests.cs` (neu)

**Interfaces:**

- Consumes: `KachelRegeln.PruefenKachel`, `BiberDbContext.Dashboards`, `DashboardKonfiguration`, `TimeProvider`.
- Produces:
  - `DashboardDefinition.Schema = 1`, `DashboardDefinition.Schreiben(IEnumerable<KachelDto>): string`,
    `DashboardDefinition.Lesen(string): (KachelDto[] Kacheln, int Uebersprungen)`
  - `StandardDashboards.Ueberblick = "Überblick"`, `.Mobil = "Mobil"`, `StandardDashboards.Erzeugen(DateTimeOffset): Dashboard[]`
  - `DashboardsDienst(BiberDbContext db, TimeProvider zeit)` (Task 11 ergänzt `IAuditSchreiber`), scoped registriert:
    `ListeAsync(CancellationToken): Task<DashboardDefinitionDto[]>`,
    `AuswertungKachelAsync(Guid dashboardId, Guid kachelId, CancellationToken): Task<AuswertungKachelDto?>`

- [ ] **Step 1: Fehlschlagende Unit-Tests schreiben**

`backend/tests/Biber.Invoice.UnitTests/Auswertung/DashboardDefinitionTests.cs`:

```csharp
using System.Text.Json.Nodes;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Infrastructure.Module.Auswertung;

namespace Biber.Invoice.UnitTests.Auswertung;

public sealed class DashboardDefinitionTests
{
    private static readonly KachelDto Kosten = new(
        new Guid("d1000000-0000-4000-8000-000000000001"), "Kosten", KachelArt.Auswertung, new(0, 0, 2, 2),
        new AuswertungKachelDto { VergleichVorjahr = true }, null);

    private static readonly KachelDto Skonto = new(
        new Guid("d1000000-0000-4000-8000-000000000002"), "Skonto", KachelArt.Fertig, new(2, 0, 4, 5), null,
        FertigKachel.Skonto);

    [Fact]
    public void Schreiben_und_Lesen_ergeben_dieselben_Kacheln()
    {
        var json = DashboardDefinition.Schreiben([Kosten, Skonto]);

        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(json);

        JsonNode.Parse(json)!["schema"]!.GetValue<int>().ShouldBe(1);
        json.ShouldContain("\"art\":\"Fertig\"");
        uebersprungen.ShouldBe(0);
        kacheln.Select(k => k.Titel).ShouldBe(["Kosten", "Skonto"]);
        // Records vergleichen Arrays (Filterlisten) per Referenz – deshalb über das JSON.
        DashboardDefinition.Schreiben(kacheln).ShouldBe(json);
    }

    [Fact]
    public void Kaputte_Kacheln_werden_uebersprungen_und_gezaehlt()
    {
        var objekt = JsonNode.Parse(DashboardDefinition.Schreiben([Kosten, Skonto]))!.AsObject();
        var liste = objekt["kacheln"]!.AsArray();
        liste.Add(JsonNode.Parse(
            """{"id":"d1000000-0000-4000-8000-000000000003","titel":"Unbekannt","art":"Unbekannt","layout":{"x":0,"y":5,"b":2,"h":2}}"""));
        liste.Add(JsonNode.Parse(
            """{"id":"d1000000-0000-4000-8000-000000000004","titel":"Ohne Filter","art":"Auswertung","layout":{"x":0,"y":5,"b":2,"h":2},"auswertung":{"filter":null}}"""));
        liste.Add(JsonNode.Parse(
            """{"id":"d1000000-0000-4000-8000-000000000005","titel":"Ohne Layout","art":"Fertig","fertig":"Skonto"}"""));
        liste.Add(JsonValue.Create(42));
        liste.Add(null);
        liste.Add(liste[0]!.DeepClone()); // doppelte ID: die erste gewinnt

        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(objekt.ToJsonString());

        uebersprungen.ShouldBe(6);
        kacheln.Select(k => k.Titel).ShouldBe(["Kosten", "Skonto"]);
    }

    [Fact]
    public void Unbekanntes_Schema_ueberspringt_alle_Kacheln()
    {
        var json = DashboardDefinition.Schreiben([Kosten, Skonto])
            .Replace("\"schema\":1", "\"schema\":2", StringComparison.Ordinal);

        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(json);

        kacheln.ShouldBeEmpty();
        uebersprungen.ShouldBe(2);
    }

    [Theory]
    [InlineData("{")]
    [InlineData("[]")]
    [InlineData("""{"schema":1}""")]
    [InlineData("""{"schema":1,"kacheln":{}}""")]
    public void Unlesbare_Definition_zaehlt_als_eine_kaputte_Kachel(string json)
    {
        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(json);

        kacheln.ShouldBeEmpty();
        uebersprungen.ShouldBe(1);
    }

    [Fact]
    public void Ueberlappung_wird_beim_Lesen_nicht_geprueft()
    {
        var darueber = Kosten with { Id = Guid.NewGuid(), Titel = "Darüber" };

        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(DashboardDefinition.Schreiben([Kosten, darueber]));

        (kacheln.Length, uebersprungen).ShouldBe((2, 0));
    }
}
```

`backend/tests/Biber.Invoice.UnitTests/Auswertung/StandardDashboardsTests.cs`:

```csharp
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Infrastructure.Module.Auswertung;

namespace Biber.Invoice.UnitTests.Auswertung;

public sealed class StandardDashboardsTests
{
    private static readonly DateTimeOffset Jetzt = new(2026, 12, 1, 8, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Ueberblick_und_Mobil_sind_gueltig_und_genau_eines_ist_mobil()
    {
        var dashboards = StandardDashboards.Erzeugen(Jetzt);

        dashboards.Select(d => (d.Name, d.Reihenfolge, d.IstMobil, d.Version)).ShouldBe(
            [(StandardDashboards.Ueberblick, 0, false, 1), (StandardDashboards.Mobil, 1, true, 1)]);
        foreach (var dashboard in dashboards)
        {
            var (kacheln, uebersprungen) = DashboardDefinition.Lesen(dashboard.Definition);
            uebersprungen.ShouldBe(0, dashboard.Name);
            KachelRegeln.PruefenDashboard(new DashboardSpeichernDto(dashboard.Name, dashboard.IstMobil, 1, kacheln))
                .ShouldBeEmpty(dashboard.Name);
            dashboard.GeaendertAm.ShouldBe(Jetzt);
        }
    }

    [Fact]
    public void Kachelzahlen_und_eindeutige_IDs()
    {
        var dashboards = StandardDashboards.Erzeugen(Jetzt);
        var kacheln = dashboards.Select(d => DashboardDefinition.Lesen(d.Definition).Kacheln).ToArray();

        kacheln[0].Count(k => k.Art == KachelArt.Auswertung).ShouldBe(8);
        kacheln[0].Count(k => k.Art == KachelArt.Fertig).ShouldBe(6);
        kacheln[1].Count(k => k.Art == KachelArt.Auswertung).ShouldBe(5);
        kacheln[1].Count(k => k.Art == KachelArt.Fertig).ShouldBe(1);
        kacheln.SelectMany(k => k).Select(k => k.Id).ShouldBeUnique();
        StandardDashboards.Erzeugen(Jetzt)[0].Id.ShouldNotBe(dashboards[0].Id);
    }
}
```

- [ ] **Step 2: Unit-Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~DashboardDefinitionTests|FullyQualifiedName~StandardDashboardsTests"`
Expected: Build-Fehler CS0103 „‚DashboardDefinition' ist im aktuellen Kontext nicht vorhanden" (ebenso
`StandardDashboards`).

- [ ] **Step 3: `DashboardDefinition` und `StandardDashboards` umsetzen**

`DashboardDefinition.cs`:

```csharp
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Biber.Invoice.Contracts.Dto.Auswertung;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>
/// Gespeicherte Form eines Dashboards: <c>{ "schema": 1, "kacheln": [...] }</c>. Gelesen wird tolerant und je Kachel:
/// was sich nicht lesen lässt, gegen <see cref="KachelRegeln.PruefenKachel"/> verstößt oder eine schon gelesene ID
/// trägt, wird übersprungen und gezählt. Überlappung prüft erst das Speichern; beim Lesen geht so nichts verloren.
/// </summary>
public static class DashboardDefinition
{
    public const int Schema = 1;

    private static readonly JsonSerializerOptions Optionen = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    public static string Schreiben(IEnumerable<KachelDto> kacheln) =>
        JsonSerializer.Serialize(new { Schema, Kacheln = kacheln.ToArray() }, Optionen);

    /// <summary>Unlesbares JSON oder fehlende Kachel-Liste zählt als eine kaputte Kachel; ein fremdes Schema überspringt alle.</summary>
    public static (KachelDto[] Kacheln, int Uebersprungen) Lesen(string json)
    {
        JsonNode? wurzel;
        try
        {
            wurzel = JsonNode.Parse(json);
        }
        catch (JsonException)
        {
            return ([], 1);
        }

        if (wurzel is not JsonObject objekt || objekt["kacheln"] is not JsonArray liste)
        {
            return ([], 1);
        }

        if (objekt["schema"] is not JsonValue schema || !schema.TryGetValue<int>(out var version) || version != Schema)
        {
            return ([], liste.Count);
        }

        var kacheln = new List<KachelDto>();
        var ids = new HashSet<Guid>();
        var uebersprungen = 0;
        foreach (var element in liste)
        {
            var kachel = Einzeln(element);
            if (kachel is null || KachelRegeln.PruefenKachel(kachel).Count > 0 || !ids.Add(kachel.Id))
            {
                uebersprungen++;
                continue;
            }

            kacheln.Add(kachel);
        }

        return ([.. kacheln], uebersprungen);
    }

    private static KachelDto? Einzeln(JsonNode? element)
    {
        try
        {
            return element?.Deserialize<KachelDto>(Optionen);
        }
        catch (JsonException)
        {
            // Unbekannter Enum-Name, falscher Typ, ungültige GUID …
            return null;
        }
    }
}
```

`StandardDashboards.cs` – die Auswertungs-Kacheln sind die Definitionen der Gleichwertigkeitstests aus Phase 1
(`AuswertungTests.Abfrage.cs`):

```csharp
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using A = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungAnzeige;
using G = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungGruppierung;
using K = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungKennzahl;
using Z = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungZeitraum;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>„Überblick" und „Mobil" – entstehen beim ersten Lesen, solange es kein Dashboard gibt.</summary>
public static class StandardDashboards
{
    public const string Ueberblick = "Überblick";
    public const string Mobil = "Mobil";

    private static readonly AuswertungFilterDto NurRechnungen = new() { Belegarten = [Belegart.Rechnung] };

    private static readonly AuswertungKachelDto KostenProMonat =
        new() { Gruppierung = G.Monat, Zeitraum = Z.Jahr, VergleichVorjahr = true, Anzeige = A.Balken };

    public static Dashboard[] Erzeugen(DateTimeOffset jetzt) =>
    [
        Neu(Ueberblick, 0, istMobil: false, jetzt,
        [
            Kachel("Kosten", 0, 0, 2, 2, new() { VergleichVorjahr = true }),
            Kachel("Kosten im Jahr", 2, 0, 2, 2, new() { Zeitraum = Z.JahrBisStichtag, VergleichVorjahr = true }),
            Kachel("Offen", 4, 0, 2, 2, Stand(BelegAnsicht.Offen)),
            Kachel("Überfällig", 6, 0, 2, 2, Stand(BelegAnsicht.Ueberfaellig)),
            Kachel("Inbox", 8, 0, 2, 2, Zaehler(BelegAnsicht.Inbox)),
            Kachel("Zu prüfen", 10, 0, 2, 2, Zaehler(BelegAnsicht.ZuPruefen)),
            Kachel("Gesamtkosten pro Monat", 0, 2, 8, 5, KostenProMonat with { Unterteilung = G.Kategorie }),
            Kachel("Top-Korrespondenten", 8, 2, 4, 5, new()
            {
                Gruppierung = G.Korrespondent,
                Zeitraum = Z.Jahr,
                Limit = 5,
                LeereGruppeAusblenden = true,
                Anzeige = A.Rangliste,
            }),
            Kachel("Zu prüfen", 0, 7, 4, 5, FertigKachel.ZuPruefenListe),
            Kachel("Offen und überfällig", 4, 7, 4, 5, FertigKachel.OffenUndUeberfaellig),
            Kachel("Skonto", 8, 7, 4, 5, FertigKachel.Skonto),
            Kachel("Ablage und Sicherung", 0, 12, 4, 5, FertigKachel.AblageUndSicherung),
            Kachel("Preisänderungen", 4, 12, 4, 5, FertigKachel.Preisaenderungen),
            Kachel("Vorsteuer", 8, 12, 4, 5, FertigKachel.Vorsteuer),
        ]),
        Neu(Mobil, 1, istMobil: true, jetzt,
        [
            Kachel("Inbox", 0, 0, 6, 2, Zaehler(BelegAnsicht.Inbox)),
            Kachel("Zu prüfen", 6, 0, 6, 2, Zaehler(BelegAnsicht.ZuPruefen)),
            Kachel("Offen", 0, 2, 6, 2, Stand(BelegAnsicht.Offen)),
            Kachel("Überfällig", 6, 2, 6, 2, Stand(BelegAnsicht.Ueberfaellig)),
            Kachel("Gesamtkosten pro Monat", 0, 4, 12, 5, KostenProMonat),
            Kachel("Zu prüfen", 0, 9, 12, 5, FertigKachel.ZuPruefenListe),
        ]),
    ];

    /// <summary>Offene bzw. überfällige Rechnungen: Brutto mit Anzahl als Nebenkennzahl, ohne Zeitgrenze.</summary>
    private static AuswertungKachelDto Stand(BelegAnsicht ansicht) => new()
    {
        Kennzahl = K.Brutto,
        Nebenkennzahl = K.Anzahl,
        Zeitraum = Z.Gesamt,
        Filter = NurRechnungen with { Ansicht = ansicht },
    };

    /// <summary>Zähler wie im festen Dashboard: beide Richtungen.</summary>
    private static AuswertungKachelDto Zaehler(BelegAnsicht ansicht) => new()
    {
        Kennzahl = K.Anzahl,
        Zeitraum = Z.Gesamt,
        Filter = new() { Richtung = null, Ansicht = ansicht },
    };

    private static KachelDto Kachel(string titel, int x, int y, int b, int h, AuswertungKachelDto auswertung) =>
        new(Guid.NewGuid(), titel, KachelArt.Auswertung, new(x, y, b, h), auswertung, null);

    private static KachelDto Kachel(string titel, int x, int y, int b, int h, FertigKachel fertig) =>
        new(Guid.NewGuid(), titel, KachelArt.Fertig, new(x, y, b, h), null, fertig);

    private static Dashboard Neu(string name, int reihenfolge, bool istMobil, DateTimeOffset jetzt, KachelDto[] kacheln) => new()
    {
        Id = Guid.NewGuid(),
        Name = name,
        Reihenfolge = reihenfolge,
        IstMobil = istMobil,
        Version = 1,
        Definition = DashboardDefinition.Schreiben(kacheln),
        GeaendertAm = jetzt,
    };
}
```

Run: `dotnet test backend/tests/Biber.Invoice.UnitTests --filter "FullyQualifiedName~DashboardDefinitionTests|FullyQualifiedName~StandardDashboardsTests"`
Expected: grün.

- [ ] **Step 4: Fehlschlagende Integrationstests schreiben**

`backend/tests/Biber.Invoice.IntegrationTests/Auswertung/DashboardsTests.cs` (Task 11 und 12 ergänzen die partielle
Klasse um `DashboardsTests.Schreiben.cs` und `DashboardsTests.Http.cs`):

```csharp
using System.Text.Json.Nodes;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Infrastructure.Module.Auswertung;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Auswertung;

/// <summary>Dashboards ohne Belegbestand: Anlegen der Standards, tolerantes Lesen, Schreiben, Endpunkte.</summary>
[Collection("Api")]
public sealed partial class DashboardsTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private static readonly DateTimeOffset Heute = new(2026, 12, 1, 9, 0, 0, TimeSpan.Zero);

    public async Task InitializeAsync()
    {
        fabrik.Zeit.Setze(Heute);
        await fabrik.ZuruecksetzenAsync();
    }

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Erstes_Lesen_legt_Ueberblick_und_Mobil_an()
    {
        var liste = await ListeAsync();

        liste.Select(d => (d.Name, d.Reihenfolge, d.IstMobil, d.Version, d.UebersprungeneKacheln)).ShouldBe(
            [(StandardDashboards.Ueberblick, 0, false, 1, 0), (StandardDashboards.Mobil, 1, true, 1, 0)]);
        liste[0].Kacheln.Length.ShouldBe(14);
        liste[1].Kacheln.Length.ShouldBe(6);

        var nochmal = await ListeAsync();

        nochmal.Select(d => d.Id).ShouldBe(liste.Select(d => d.Id));
        (await ZaehlenAsync()).ShouldBe(2);
    }

    [Fact]
    public async Task Gleichzeitige_erste_Aufrufe_legen_nichts_doppelt_an()
    {
        var aufrufe = Enumerable.Range(0, 8).Select(_ => Task.Run(ListeAsync));

        var ergebnisse = await Task.WhenAll(aufrufe);

        (await ZaehlenAsync()).ShouldBe(2);
        var ids = ergebnisse[0].Select(d => d.Id).ToArray();
        ids.Length.ShouldBe(2);
        foreach (var ergebnis in ergebnisse)
        {
            ergebnis.Select(d => d.Id).ShouldBe(ids);
        }
    }

    [Fact]
    public async Task Kaputte_Kacheln_werden_uebersprungen_und_gezaehlt()
    {
        var ueberblick = (await ListeAsync())[0];
        await DefinitionSetzenAsync(ueberblick.Id, KaputteDefinition(ueberblick));

        var gelesen = (await ListeAsync())[0];

        gelesen.UebersprungeneKacheln.ShouldBe(2);
        gelesen.Kacheln.Select(k => k.Id).ShouldBe(ueberblick.Kacheln.Select(k => k.Id));
    }

    [Fact]
    public async Task Auswertung_einer_Kachel_finden()
    {
        var ueberblick = (await ListeAsync())[0];
        var kosten = ueberblick.Kacheln.First(k => k.Titel == "Kosten");
        var skonto = ueberblick.Kacheln.Single(k => k.Fertig == FertigKachel.Skonto);

        var gefunden = await DienstAsync(d => d.AuswertungKachelAsync(ueberblick.Id, kosten.Id, CancellationToken.None));

        gefunden.ShouldNotBeNull().VergleichVorjahr.ShouldBeTrue();
        (await DienstAsync(d => d.AuswertungKachelAsync(ueberblick.Id, skonto.Id, CancellationToken.None))).ShouldBeNull();
        (await DienstAsync(d => d.AuswertungKachelAsync(ueberblick.Id, Guid.NewGuid(), CancellationToken.None))).ShouldBeNull();
        (await DienstAsync(d => d.AuswertungKachelAsync(Guid.NewGuid(), kosten.Id, CancellationToken.None))).ShouldBeNull();
    }

    private Task<DashboardDefinitionDto[]> ListeAsync() => DienstAsync(d => d.ListeAsync(CancellationToken.None));

    private async Task<T> DienstAsync<T>(Func<DashboardsDienst, Task<T>> aufruf)
    {
        using var scope = fabrik.ErzeugeScope();
        return await aufruf(scope.ServiceProvider.GetRequiredService<DashboardsDienst>());
    }

    private async Task<int> ZaehlenAsync()
    {
        using var scope = fabrik.ErzeugeScope();
        return await scope.ServiceProvider.GetRequiredService<BiberDbContext>().Dashboards.CountAsync();
    }

    /// <summary>Die lesbaren Kacheln plus eine mit unbekannter Art und eine ohne Layout.</summary>
    private static string KaputteDefinition(DashboardDefinitionDto dashboard)
    {
        var json = JsonNode.Parse(DashboardDefinition.Schreiben(dashboard.Kacheln))!;
        var kacheln = json["kacheln"]!.AsArray();
        kacheln.Add(JsonNode.Parse("""{"titel":"Kaputt","art":"Unbekannt"}"""));
        kacheln.Add(JsonNode.Parse(
            """{"id":"d1ffffff-0000-4000-8000-000000000001","titel":"Ohne Layout","art":"Fertig","fertig":"Skonto"}"""));
        return json.ToJsonString();
    }

    private async Task DefinitionSetzenAsync(Guid id, string definition)
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        var dashboard = await db.Dashboards.SingleAsync(d => d.Id == id);
        dashboard.Definition = definition;
        await db.SaveChangesAsync();
    }
}
```

- [ ] **Step 5: Integrationstests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~DashboardsTests"`
Expected: Build-Fehler CS0246 „‚DashboardsDienst' wurde nicht gefunden".

- [ ] **Step 6: Lesender Teil von `DashboardsDienst` und Registrierung**

`DashboardsDienst.cs` (der Konstruktor nimmt in dieser Task nur, was er benutzt – ein unbenutzter
Primärkonstruktor-Parameter ist CS9113 und damit ein Build-Fehler):

```csharp
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>Dashboards lesen und (ab Task 11) schreiben. Die Standards entstehen beim ersten Zugriff.</summary>
public sealed class DashboardsDienst(BiberDbContext db, TimeProvider zeit)
{
    /// <summary>Alle Dashboards nach Reihenfolge, dann Name; legt die Standards an, wenn es keines gibt.</summary>
    public async Task<DashboardDefinitionDto[]> ListeAsync(CancellationToken ct)
    {
        await StandardsSicherstellenAsync(ct);
        var dashboards = await db.Dashboards.AsNoTracking()
            .OrderBy(d => d.Reihenfolge).ThenBy(d => d.Name)
            .ToListAsync(ct);
        return [.. dashboards.Select(Abbilden)];
    }

    /// <summary>
    /// Die Auswertung einer gespeicherten Kachel; <c>null</c>, wenn Dashboard oder Kachel fehlen, die Kachel kaputt ist
    /// oder eine Fertigkachel ist. Legt keine Standards an.
    /// </summary>
    public async Task<AuswertungKachelDto?> AuswertungKachelAsync(Guid dashboardId, Guid kachelId, CancellationToken ct)
    {
        var definition = await db.Dashboards.AsNoTracking()
            .Where(d => d.Id == dashboardId)
            .Select(d => d.Definition)
            .SingleOrDefaultAsync(ct);
        return definition is null
            ? null
            : DashboardDefinition.Lesen(definition).Kacheln
                .FirstOrDefault(k => k.Id == kachelId && k.Art == KachelArt.Auswertung)?.Auswertung;
    }

    /// <summary>
    /// Legt „Überblick" und „Mobil" an, wenn die Tabelle leer ist. Gleichzeitige erste Aufrufe sichert der eindeutige
    /// Name (und der mobile Partial-Index): Wer verliert, wartet am Index auf das Commit des Gewinners, bekommt eine
    /// Unique-Verletzung und liest danach dessen Dashboards. Kein Audit – das ist keine Änderung eines Benutzers.
    /// </summary>
    private async Task StandardsSicherstellenAsync(CancellationToken ct)
    {
        if (await db.Dashboards.AnyAsync(ct))
        {
            return;
        }

        db.Dashboards.AddRange(StandardDashboards.Erzeugen(zeit.GetUtcNow()));
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException fehler) when (fehler.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Ein gleichzeitiger erster Aufruf war schneller; seine Dashboards gelten.
        }
        finally
        {
            db.ChangeTracker.Clear();
        }
    }

    private static DashboardDefinitionDto Abbilden(Dashboard dashboard)
    {
        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(dashboard.Definition);
        return new DashboardDefinitionDto(
            dashboard.Id, dashboard.Name, dashboard.Reihenfolge, dashboard.IstMobil, dashboard.Version, kacheln, uebersprungen);
    }
}
```

`AuswertungModul.cs` – nach `dienste.AddScoped<SystemStatusSammler>();`:

```csharp
dienste.AddScoped<DashboardsDienst>();
```

- [ ] **Step 7: Tests laufen lassen – grün**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~DashboardsTests"`
Expected: vier Tests grün, auch `Gleichzeitige_erste_Aufrufe_legen_nichts_doppelt_an` (mehrmals laufen lassen; ein
gelegentliches Rot heißt, dass ein Verlierer etwas anderes als `UniqueViolation` bekommt – dann die Ausnahme im
Testausgang ansehen, nicht den Test lockern).

- [ ] **Step 8: Board**

`nexus board step MCA-0113 3 --by claude`. Commit-Nachricht: „Dashboard-Baukasten: Standard-Dashboards beim ersten
Lesen, tolerantes Lesen der Kacheln".

### Task 11: Schreiben, Konflikte und Audit

**Files:**

- Create: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/DashboardAusgang.cs`
- Modify: `backend/src/Biber.Invoice.Infrastructure/Module/Auswertung/DashboardsDienst.cs`
- Test: `backend/tests/Biber.Invoice.IntegrationTests/Auswertung/DashboardsTests.Schreiben.cs` (neu)

**Interfaces:**

- Consumes: `IAuditSchreiber.Notieren`, `AuditInterceptor.Angelegt`/`Geaendert`/`Geloescht`,
  `KachelRegeln.PruefenDashboard`, `DashboardKonfiguration.NameIndex`.
- Produces:
  - `abstract record DashboardAusgang` mit `Erfolg(DashboardDefinitionDto? Dashboard)`,
    `Ungueltig(Dictionary<string, string[]> Fehler)`, `Konflikt(string Meldung)`, `NichtGefunden`
  - `DashboardsDienst(BiberDbContext db, IAuditSchreiber audit, TimeProvider zeit)`:
    `AnlegenAsync(DashboardSpeichernDto?, CancellationToken)`,
    `SpeichernAsync(Guid id, DashboardSpeichernDto?, CancellationToken)`,
    `LoeschenAsync(Guid id, int version, CancellationToken)`,
    `ReihenfolgeAsync(DashboardReihenfolgeDto?, CancellationToken)` – alle `Task<DashboardAusgang>`
  - Konstanten `AuditEntitaet = "Dashboard"`, `Umsortiert = "Umsortiert"`, `ReihenfolgeId = "reihenfolge"` und die
    Meldungen `NameVergeben`, `Veraltet`, `Letztes`, `Gleichzeitig`, `MobilPflicht`, `StammdatenFehlen`,
    `ReihenfolgeUnvollstaendig`, `IdsFehlen`

- [ ] **Step 1: Fehlschlagende Tests schreiben**

`DashboardsTests.Schreiben.cs`:

```csharp
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Infrastructure.Module.Audit;
using Biber.Invoice.Infrastructure.Module.Auswertung;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Auswertung;

public sealed partial class DashboardsTests
{
    [Fact]
    public async Task Anlegen_ohne_vorheriges_Lesen_haengt_hinter_die_Standards()
    {
        var ausgang = await DienstAsync(d => d.AnlegenAsync(Eingabe(" Kosten "), CancellationToken.None));

        var neu = ausgang.ShouldBeOfType<DashboardAusgang.Erfolg>().Dashboard.ShouldNotBeNull();
        (neu.Name, neu.Reihenfolge, neu.IstMobil, neu.Version, neu.Kacheln.Length).ShouldBe(("Kosten", 2, false, 1, 1));
        (await ListeAsync()).Select(d => d.Name)
            .ShouldBe([StandardDashboards.Ueberblick, StandardDashboards.Mobil, "Kosten"]);
    }

    [Fact]
    public async Task Anlegen_prueft_Regeln_Namen_und_Stammdaten()
    {
        await ListeAsync();
        var regeln = await DienstAsync(d => d.AnlegenAsync(
            Eingabe("Regeln", kacheln: [ZahlKachel() with { Layout = new(11, 0, 2, 2) }]), CancellationToken.None));
        var name = await DienstAsync(d => d.AnlegenAsync(Eingabe(StandardDashboards.Mobil), CancellationToken.None));
        var stammdaten = await DienstAsync(d => d.AnlegenAsync(
            Eingabe("Stammdaten", kacheln: [ZahlKachel(new() { KategorieIds = [Guid.NewGuid()] })]), CancellationToken.None));
        var ohne = await DienstAsync(d => d.AnlegenAsync(null, CancellationToken.None));

        regeln.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe(["kacheln[0].layout"]);
        name.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler["name"].ShouldBe([DashboardsDienst.NameVergeben]);
        stammdaten.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe(["kacheln[0].auswertung.filter"]);
        ohne.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe([""]);
        (await ZaehlenAsync()).ShouldBe(2);
    }

    [Fact]
    public async Task Speichern_erhoeht_die_Version_und_lehnt_alte_Versionen_ab()
    {
        var (ueberblick, _) = await StandardsAsync();
        var eingabe = new DashboardSpeichernDto("Neu benannt", false, ueberblick.Version, ueberblick.Kacheln);

        var erstes = await DienstAsync(d => d.SpeichernAsync(ueberblick.Id, eingabe, CancellationToken.None));
        var zweites = await DienstAsync(d => d.SpeichernAsync(ueberblick.Id, eingabe, CancellationToken.None));
        var fehlt = await DienstAsync(d => d.SpeichernAsync(Guid.NewGuid(), eingabe, CancellationToken.None));

        var gespeichert = erstes.ShouldBeOfType<DashboardAusgang.Erfolg>().Dashboard.ShouldNotBeNull();
        (gespeichert.Name, gespeichert.Version).ShouldBe(("Neu benannt", 2));
        zweites.ShouldBe(new DashboardAusgang.Konflikt(DashboardsDienst.Veraltet));
        fehlt.ShouldBeOfType<DashboardAusgang.NichtGefunden>();
    }

    [Fact]
    public async Task Mobil_wandert_und_laesst_sich_nicht_einfach_abwaehlen()
    {
        var (ueberblick, mobil) = await StandardsAsync();

        var setzen = await DienstAsync(d => d.SpeichernAsync(ueberblick.Id,
            new DashboardSpeichernDto(ueberblick.Name, true, ueberblick.Version, ueberblick.Kacheln), CancellationToken.None));

        setzen.ShouldBeOfType<DashboardAusgang.Erfolg>();
        // Der bisherige Halter bekommt eine neue Version: ein offener Editor darauf ist veraltet.
        (await ListeAsync()).Select(d => (d.Name, d.IstMobil, d.Version))
            .ShouldBe([(ueberblick.Name, true, 2), (mobil.Name, false, 2)]);

        var abwaehlen = await DienstAsync(d => d.SpeichernAsync(ueberblick.Id,
            new DashboardSpeichernDto(ueberblick.Name, false, 2, ueberblick.Kacheln), CancellationToken.None));
        var anlegen = await DienstAsync(d => d.AnlegenAsync(Eingabe("Unterwegs", istMobil: true), CancellationToken.None));

        abwaehlen.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe(["istMobil"]);
        anlegen.ShouldBeOfType<DashboardAusgang.Erfolg>();
        (await ListeAsync()).Where(d => d.IstMobil).Select(d => d.Name).ShouldBe(["Unterwegs"]);
    }

    [Fact]
    public async Task Loeschen_prueft_Version_und_letztes_Dashboard_und_gibt_Mobil_weiter()
    {
        var (ueberblick, mobil) = await StandardsAsync();

        var veraltet = await DienstAsync(d => d.LoeschenAsync(mobil.Id, mobil.Version + 1, CancellationToken.None));
        var geloescht = await DienstAsync(d => d.LoeschenAsync(mobil.Id, mobil.Version, CancellationToken.None));
        var rest = (await ListeAsync()).Single();
        var letztes = await DienstAsync(d => d.LoeschenAsync(rest.Id, rest.Version, CancellationToken.None));
        var fehlt = await DienstAsync(d => d.LoeschenAsync(Guid.NewGuid(), 1, CancellationToken.None));

        veraltet.ShouldBe(new DashboardAusgang.Konflikt(DashboardsDienst.Veraltet));
        geloescht.ShouldBe(new DashboardAusgang.Erfolg(null));
        (rest.Id, rest.IstMobil, rest.Version).ShouldBe((ueberblick.Id, true, 2));
        letztes.ShouldBe(new DashboardAusgang.Konflikt(DashboardsDienst.Letztes));
        fehlt.ShouldBeOfType<DashboardAusgang.NichtGefunden>();
    }

    [Fact]
    public async Task Mobil_geht_an_das_erste_verbleibende_Dashboard()
    {
        var (ueberblick, mobil) = await StandardsAsync();
        var aaa = (await DienstAsync(d => d.AnlegenAsync(Eingabe("Aaa"), CancellationToken.None)))
            .ShouldBeOfType<DashboardAusgang.Erfolg>().Dashboard.ShouldNotBeNull();
        await DienstAsync(d => d.ReihenfolgeAsync(new([aaa.Id, mobil.Id, ueberblick.Id]), CancellationToken.None));

        await DienstAsync(d => d.LoeschenAsync(mobil.Id, mobil.Version, CancellationToken.None));

        (await ListeAsync()).Select(d => (d.Name, d.IstMobil)).ShouldBe([("Aaa", true), (ueberblick.Name, false)]);
    }

    [Fact]
    public async Task Reihenfolge_setzen_und_unvollstaendige_Listen_ablehnen()
    {
        var (ueberblick, mobil) = await StandardsAsync();

        var umgedreht = await DienstAsync(d => d.ReihenfolgeAsync(new([mobil.Id, ueberblick.Id]), CancellationToken.None));
        var unvollstaendig = await DienstAsync(d => d.ReihenfolgeAsync(new([mobil.Id]), CancellationToken.None));
        var doppelt = await DienstAsync(d => d.ReihenfolgeAsync(new([mobil.Id, mobil.Id]), CancellationToken.None));
        var fremd = await DienstAsync(d => d.ReihenfolgeAsync(new([mobil.Id, Guid.NewGuid()]), CancellationToken.None));
        var ohne = await DienstAsync(d => d.ReihenfolgeAsync(null, CancellationToken.None));
        var ohneIds = await DienstAsync(d => d.ReihenfolgeAsync(new(null!), CancellationToken.None));

        umgedreht.ShouldBe(new DashboardAusgang.Erfolg(null));
        (await ListeAsync()).Select(d => (d.Name, d.Reihenfolge, d.Version))
            .ShouldBe([(mobil.Name, 0, 1), (ueberblick.Name, 1, 1)]);
        foreach (var ausgang in new[] { unvollstaendig, doppelt, fremd, ohne, ohneIds })
        {
            ausgang.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe(["ids"]);
        }
    }

    [Fact]
    public async Task Jede_Aenderung_schreibt_genau_einen_Audit_Eintrag()
    {
        var (ueberblick, mobil) = await StandardsAsync();
        var neu = (await DienstAsync(d => d.AnlegenAsync(Eingabe("Kosten"), CancellationToken.None)))
            .ShouldBeOfType<DashboardAusgang.Erfolg>().Dashboard.ShouldNotBeNull();
        await DienstAsync(d => d.SpeichernAsync(neu.Id, Eingabe("Kosten 2", version: neu.Version), CancellationToken.None));
        await DienstAsync(d => d.ReihenfolgeAsync(new([neu.Id, ueberblick.Id, mobil.Id]), CancellationToken.None));
        await DienstAsync(d => d.LoeschenAsync(neu.Id, neu.Version + 1, CancellationToken.None));

        // Das Anlegen der Standards ist keine Benutzeränderung und steht nicht im Protokoll.
        (await AuditAsync()).ShouldBe(
        [
            (AuditInterceptor.Angelegt, neu.Id.ToString(), "Kosten"),
            (AuditInterceptor.Geaendert, neu.Id.ToString(), "Kosten 2"),
            (DashboardsDienst.Umsortiert, DashboardsDienst.ReihenfolgeId, "Kosten 2, Überblick, Mobil"),
            (AuditInterceptor.Geloescht, neu.Id.ToString(), "Kosten 2"),
        ], ignoreOrder: true);
    }

    private static KachelDto ZahlKachel(AuswertungFilterDto? filter = null) =>
        new(Guid.NewGuid(), "Kosten", KachelArt.Auswertung, new(0, 0, 2, 2), new AuswertungKachelDto { Filter = filter ?? new() }, null);

    private static DashboardSpeichernDto Eingabe(string name, bool istMobil = false, int version = 1, KachelDto[]? kacheln = null) =>
        new(name, istMobil, version, kacheln ?? [ZahlKachel()]);

    private async Task<(DashboardDefinitionDto Ueberblick, DashboardDefinitionDto Mobil)> StandardsAsync()
    {
        var liste = await ListeAsync();
        return (liste[0], liste[1]);
    }

    private async Task<(string Aktion, string EntitaetId, string? NeuerWert)[]> AuditAsync()
    {
        using var scope = fabrik.ErzeugeScope();
        var eintraege = await scope.ServiceProvider.GetRequiredService<BiberDbContext>().AuditEintraege.AsNoTracking()
            .Where(a => a.Entitaet == DashboardsDienst.AuditEntitaet)
            .ToListAsync();
        return [.. eintraege.Select(a => (a.Aktion, a.EntitaetId, a.NeuerWert))];
    }
}
```

- [ ] **Step 2: Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~DashboardsTests"`
Expected: Build-Fehler CS1061 „‚DashboardsDienst' enthält keine Definition für ‚AnlegenAsync'" und CS0246
„‚DashboardAusgang' wurde nicht gefunden".

- [ ] **Step 3: `DashboardAusgang` anlegen**

`DashboardAusgang.cs`:

```csharp
using Biber.Invoice.Contracts.Dto.Auswertung;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>Ergebnis eines schreibenden Aufrufs von <see cref="DashboardsDienst"/>; der Endpunkt bildet es auf HTTP ab.</summary>
public abstract record DashboardAusgang
{
    private DashboardAusgang()
    {
    }

    /// <summary>200/201 mit dem Dashboard; <c>null</c> bei Löschen und Reihenfolge (204).</summary>
    public sealed record Erfolg(DashboardDefinitionDto? Dashboard) : DashboardAusgang;

    /// <summary>400 mit Feldfehlern.</summary>
    public sealed record Ungueltig(Dictionary<string, string[]> Fehler) : DashboardAusgang;

    /// <summary>409: veraltete Version, letztes Dashboard oder gleichzeitige Änderung.</summary>
    public sealed record Konflikt(string Meldung) : DashboardAusgang;

    /// <summary>404.</summary>
    public sealed record NichtGefunden : DashboardAusgang;
}
```

- [ ] **Step 4: Schreibende Methoden umsetzen**

`DashboardsDienst.cs` – Usings `System.Data`, `Biber.Invoice.Domain.Module`, `Biber.Invoice.Infrastructure.Module.Audit`
und `Biber.Invoice.Infrastructure.Persistenz.Konfiguration` ergänzen; Konstruktor und Klassenkopf:

```csharp
/// <summary>
/// Dashboards lesen und schreiben. Jede Änderung läuft in einer Serializable-Transaktion; Reihenfolge der Prüfungen:
/// Regeln (400) → vorhanden (404) → Version (409) → Mobil-Pflicht (400) → Name und Stammdaten in der DB (400).
/// </summary>
public sealed class DashboardsDienst(BiberDbContext db, IAuditSchreiber audit, TimeProvider zeit)
{
    public const string AuditEntitaet = "Dashboard";
    public const string Umsortiert = "Umsortiert";
    public const string ReihenfolgeId = "reihenfolge";

    public const string NameVergeben = "Ein Dashboard mit diesem Namen gibt es schon.";
    public const string Veraltet = "Das Dashboard wurde inzwischen geändert. Bitte neu laden.";
    public const string Letztes = "Das letzte Dashboard kann nicht gelöscht werden.";
    public const string Gleichzeitig = "Eine gleichzeitige Änderung kam dazwischen. Bitte neu laden.";
    public const string MobilPflicht = "Ein Dashboard muss mobil sein; markiere stattdessen ein anderes.";
    public const string StammdatenFehlen = "Der Filter nennt Kategorien, Korrespondenten oder Tags, die es nicht gibt.";
    public const string ReihenfolgeUnvollstaendig = "Die Liste muss jedes Dashboard genau einmal enthalten.";
    public const string IdsFehlen = "Die Liste der IDs fehlt.";
```

`ListeAsync`, `AuswertungKachelAsync`, `StandardsSicherstellenAsync` und `Abbilden` bleiben wie in Task 10. Neu:

```csharp
public async Task<DashboardAusgang> AnlegenAsync(DashboardSpeichernDto? eingabe, CancellationToken ct)
{
    var fehler = KachelRegeln.PruefenDashboard(eingabe);
    if (eingabe is null || fehler.Count > 0)
    {
        return new DashboardAusgang.Ungueltig(fehler);
    }

    await StandardsSicherstellenAsync(ct);
    return await SchreibenAsync(async () =>
    {
        if (await DatenbankPruefenAsync(Guid.Empty, eingabe, ct) is { } ungueltig)
        {
            return ungueltig;
        }

        if (eingabe.IstMobil)
        {
            await MobilAbgebenAsync(Guid.Empty, ct);
        }

        var dashboard = new Dashboard
        {
            Id = Guid.NewGuid(),
            Name = eingabe.Name.Trim(),
            Reihenfolge = (await db.Dashboards.MaxAsync(d => (int?)d.Reihenfolge, ct) ?? -1) + 1,
            IstMobil = eingabe.IstMobil,
            Version = 1,
            Definition = DashboardDefinition.Schreiben(eingabe.Kacheln),
            GeaendertAm = zeit.GetUtcNow(),
        };
        db.Dashboards.Add(dashboard);
        // Notizen nimmt das nächste SaveChanges mit – deshalb erst nach MobilAbgebenAsync notieren.
        audit.Notieren(AuditEntitaet, dashboard.Id.ToString(), null, AuditInterceptor.Angelegt, dashboard.Name);
        await db.SaveChangesAsync(ct);
        return new DashboardAusgang.Erfolg(Abbilden(dashboard));
    }, ct);
}

public async Task<DashboardAusgang> SpeichernAsync(Guid id, DashboardSpeichernDto? eingabe, CancellationToken ct)
{
    var fehler = KachelRegeln.PruefenDashboard(eingabe);
    if (eingabe is null || fehler.Count > 0)
    {
        return new DashboardAusgang.Ungueltig(fehler);
    }

    return await SchreibenAsync(async () =>
    {
        var dashboard = await db.Dashboards.SingleOrDefaultAsync(d => d.Id == id, ct);
        if (dashboard is null)
        {
            return new DashboardAusgang.NichtGefunden();
        }

        if (dashboard.Version != eingabe.Version)
        {
            return new DashboardAusgang.Konflikt(Veraltet);
        }

        if (dashboard.IstMobil && !eingabe.IstMobil)
        {
            return Feld("istMobil", MobilPflicht);
        }

        if (await DatenbankPruefenAsync(id, eingabe, ct) is { } ungueltig)
        {
            return ungueltig;
        }

        // Vor jeder Änderung am Ziel: MobilAbgebenAsync speichert sofort.
        if (eingabe.IstMobil && !dashboard.IstMobil)
        {
            await MobilAbgebenAsync(id, ct);
        }

        dashboard.Name = eingabe.Name.Trim();
        dashboard.IstMobil = eingabe.IstMobil;
        dashboard.Definition = DashboardDefinition.Schreiben(eingabe.Kacheln);
        dashboard.Version++;
        dashboard.GeaendertAm = zeit.GetUtcNow();
        audit.Notieren(AuditEntitaet, id.ToString(), null, AuditInterceptor.Geaendert, dashboard.Name);
        await db.SaveChangesAsync(ct);
        return new DashboardAusgang.Erfolg(Abbilden(dashboard));
    }, ct);
}

public Task<DashboardAusgang> LoeschenAsync(Guid id, int version, CancellationToken ct) =>
    SchreibenAsync(async () =>
    {
        var dashboard = await db.Dashboards.SingleOrDefaultAsync(d => d.Id == id, ct);
        if (dashboard is null)
        {
            return new DashboardAusgang.NichtGefunden();
        }

        if (dashboard.Version != version)
        {
            return new DashboardAusgang.Konflikt(Veraltet);
        }

        if (!await db.Dashboards.AnyAsync(d => d.Id != id, ct))
        {
            return new DashboardAusgang.Konflikt(Letztes);
        }

        // Remove statt ExecuteDelete: nur SaveChanges läuft durch den AuditInterceptor.
        db.Dashboards.Remove(dashboard);
        audit.Notieren(AuditEntitaet, id.ToString(), null, AuditInterceptor.Geloescht, dashboard.Name);
        await db.SaveChangesAsync(ct);

        if (dashboard.IstMobil)
        {
            var nachfolger = await db.Dashboards.OrderBy(d => d.Reihenfolge).ThenBy(d => d.Name).FirstAsync(ct);
            nachfolger.IstMobil = true;
            nachfolger.Version++;
            nachfolger.GeaendertAm = zeit.GetUtcNow();
            await db.SaveChangesAsync(ct);
        }

        return new DashboardAusgang.Erfolg(null);
    }, ct);

/// <summary>Setzt die Reihenfolge; <see cref="Dashboard.Version"/> bleibt (die Reihenfolge gehört nicht zum Entwurf).</summary>
public async Task<DashboardAusgang> ReihenfolgeAsync(DashboardReihenfolgeDto? eingabe, CancellationToken ct)
{
    if (eingabe?.Ids is not { } ids)
    {
        return Feld("ids", IdsFehlen);
    }

    await StandardsSicherstellenAsync(ct);
    return await SchreibenAsync(async () =>
    {
        var dashboards = await db.Dashboards.ToListAsync(ct);
        if (ids.Length != dashboards.Count
            || ids.Distinct().Count() != ids.Length
            || dashboards.Any(d => !ids.Contains(d.Id)))
        {
            return Feld("ids", ReihenfolgeUnvollstaendig);
        }

        var nachId = dashboards.ToDictionary(d => d.Id);
        for (var i = 0; i < ids.Length; i++)
        {
            nachId[ids[i]].Reihenfolge = i;
        }

        audit.Notieren(AuditEntitaet, ReihenfolgeId, null, Umsortiert, string.Join(", ", ids.Select(id => nachId[id].Name)));
        await db.SaveChangesAsync(ct);
        return new DashboardAusgang.Erfolg(null);
    }, ct);
}

/// <summary>
/// Führt <paramref name="schreiben"/> in einer Serializable-Transaktion aus und bestätigt sie nur bei Erfolg.
/// Konflikte aus der Datenbank werden zu einem <see cref="DashboardAusgang"/>.
/// </summary>
private async Task<DashboardAusgang> SchreibenAsync(Func<Task<DashboardAusgang>> schreiben, CancellationToken ct)
{
    try
    {
        await using var transaktion = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var ausgang = await schreiben();
        if (ausgang is DashboardAusgang.Erfolg)
        {
            await transaktion.CommitAsync(ct);
        }

        return ausgang;
    }
    catch (Exception fehler) when (Uebersetzen(fehler) is { } ausgang)
    {
        db.ChangeTracker.Clear();
        return ausgang;
    }
}

private static DashboardAusgang? Uebersetzen(Exception fehler) => fehler switch
{
    DbUpdateConcurrencyException => new DashboardAusgang.Konflikt(Veraltet),
    DbUpdateException { InnerException: PostgresException innen } => Uebersetzen(innen),

    // Ohne Retry-Strategie verpackt Npgsql transiente Fehler (40001) in eine InvalidOperationException.
    InvalidOperationException { InnerException: { } innen } => Uebersetzen(innen),
    PostgresException { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: DashboardKonfiguration.NameIndex }
        => Feld("name", NameVergeben),
    PostgresException { SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.SerializationFailure }
        => new DashboardAusgang.Konflikt(Gleichzeitig),
    _ => null,
};

/// <summary>
/// Nimmt dem bisherigen mobilen Dashboard die Markierung, erhöht seine Version und speichert sofort: Das UPDATE muss
/// vor dem INSERT/UPDATE des neuen Halters laufen, sonst verletzt es den Partial-Unique-Index.
/// </summary>
private async Task MobilAbgebenAsync(Guid ausser, CancellationToken ct)
{
    var bisher = await db.Dashboards.SingleOrDefaultAsync(d => d.IstMobil && d.Id != ausser, ct);
    if (bisher is null)
    {
        return;
    }

    bisher.IstMobil = false;
    bisher.Version++;
    bisher.GeaendertAm = zeit.GetUtcNow();
    await db.SaveChangesAsync(ct);
}

/// <summary>Name eindeutig (ohne das Dashboard selbst), Stammdaten der Filter vorhanden.</summary>
private async Task<DashboardAusgang.Ungueltig?> DatenbankPruefenAsync(Guid id, DashboardSpeichernDto eingabe, CancellationToken ct)
{
    var name = eingabe.Name.Trim();
    if (await db.Dashboards.AnyAsync(d => d.Name == name && d.Id != id, ct))
    {
        return Feld("name", NameVergeben);
    }

    var fehler = await StammdatenPruefenAsync(eingabe.Kacheln, ct);
    return fehler.Count > 0 ? new DashboardAusgang.Ungueltig(fehler) : null;
}

private async Task<Dictionary<string, string[]>> StammdatenPruefenAsync(KachelDto[] kacheln, CancellationToken ct)
{
    var filter = kacheln
        .Select((kachel, index) => (Index: index, Filter: kachel.Auswertung?.Filter))
        .Where(f => f.Filter is not null)
        .Select(f => (f.Index, Filter: f.Filter!))
        .ToList();
    var kategorien = await VorhandeneAsync(db.Kategorien.Select(k => k.Id), filter.SelectMany(f => f.Filter.KategorieIds), ct);
    var korrespondenten = await VorhandeneAsync(db.Korrespondenten.Select(k => k.Id), filter.SelectMany(f => f.Filter.KorrespondentIds), ct);
    var tags = await VorhandeneAsync(db.Tags.Select(t => t.Id), filter.SelectMany(f => f.Filter.TagIds), ct);

    var fehler = new Dictionary<string, string[]>();
    foreach (var (index, f) in filter)
    {
        if (f.KategorieIds.Any(i => !kategorien.Contains(i))
            || f.KorrespondentIds.Any(i => !korrespondenten.Contains(i))
            || f.TagIds.Any(i => !tags.Contains(i)))
        {
            fehler[$"kacheln[{index}].auswertung.filter"] = [StammdatenFehlen];
        }
    }

    return fehler;
}

private static async Task<HashSet<Guid>> VorhandeneAsync(IQueryable<Guid> alle, IEnumerable<Guid> gesucht, CancellationToken ct)
{
    var liste = gesucht.Distinct().ToList();
    return liste.Count == 0 ? [] : [.. await alle.Where(id => liste.Contains(id)).ToListAsync(ct)];
}

private static DashboardAusgang.Ungueltig Feld(string feld, string meldung) =>
    new(new Dictionary<string, string[]> { [feld] = [meldung] });
```

- [ ] **Step 5: Tests laufen lassen – grün**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~DashboardsTests"`
Expected: alle Tests der Klasse grün (Task 10 und 11).

- [ ] **Step 6: Board**

`nexus board step MCA-0113 4 --by claude`. Commit-Nachricht: „Dashboard-Baukasten: Anlegen, Speichern, Löschen und
Reihenfolge mit Versionsprüfung und Audit".

### Task 12: Endpunkte und Vertrag

**Files:**

- Modify: `backend/src/Biber.Invoice.Contracts/ApiRouten.cs` (neue Klasse nach `Auswertung`, Z. 151-156)
- Create: `backend/src/Biber.Invoice.Api/Module/Auswertung/DashboardEndpunkte.cs`
- Modify: `backend/tests/Biber.Invoice.UnitTests/Vertrag/ApiEndpunkte.cs` (Fehler-Arrays nach Z. 73, Einträge nach
  dem Abfrage-Eintrag Z. 191-195)
- Modify: `docs/api/openapi.json` (erzeugt)
- Test: `backend/tests/Biber.Invoice.IntegrationTests/Auswertung/DashboardsTests.Http.cs` (neu)
- Test: `backend/tests/Biber.Invoice.IntegrationTests/Auswertung/AuswertungTests.Dashboards.cs` (neu)

**Interfaces:**

- Consumes: `DashboardsDienst`, `DashboardAusgang`, `IAuswertungsAbfrage.AbfragenAsync`.
- Produces:
  - `ApiRouten.Dashboards.Liste = "/api/dashboards"`, `.Einzeln = "/api/dashboards/{id}"`,
    `.Reihenfolge = "/api/dashboards/reihenfolge"`, `.KachelDaten = "/api/dashboards/{id}/kacheln/{kachelId}/daten"`
  - `GET Liste` (Lesen) → `DashboardDefinitionDto[]`, operationId `getDashboardsListe`
  - `POST Liste` (Admin), Body `DashboardSpeichernDto` → 201 + `Location` + `DashboardDefinitionDto`, 400, 409;
    `postDashboardsListe`
  - `PUT Reihenfolge` (Admin), Body `DashboardReihenfolgeDto` → 204, 400 (`ids`), 409; `putDashboardsReihenfolge`
  - `PUT Einzeln` (Admin), Body `DashboardSpeichernDto` → 200 + `DashboardDefinitionDto`, 400, 404, 409;
    `putDashboardsEinzeln`
  - `DELETE Einzeln?version=` (Admin) → 204, 400 (`version`), 404, 409; `deleteDashboardsEinzeln`
  - `GET KachelDaten?zeitraum&jahr` (Lesen) → `AuswertungErgebnisDto`, 400 (`zeitraum`, `jahr`), 404;
    `getDashboardsKachelDaten`

- [ ] **Step 1: Fehlschlagende Tests schreiben**

`DashboardsTests.Http.cs`:

```csharp
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.Auswertung;
using Biber.Invoice.IntegrationTests.Infrastruktur;

namespace Biber.Invoice.IntegrationTests.Auswertung;

public sealed partial class DashboardsTests
{
    [Theory]
    [InlineData(Rolle.Benutzer)]
    [InlineData(Rolle.NurLesen)]
    public async Task Ohne_Admin_nur_lesen(Rolle rolle)
    {
        var client = fabrik.ErzeugeClient(rolle);
        var liste = (await client.GetJsonAsync<DashboardDefinitionDto[]>(ApiRouten.Dashboards.Liste))!;
        var ueberblick = liste[0];
        var eingabe = new DashboardSpeichernDto("Anders", false, ueberblick.Version, ueberblick.Kacheln);
        var kachel = ueberblick.Kacheln.First(k => k.Art == KachelArt.Auswertung);

        HttpResponseMessage[] schreibend =
        [
            await client.PostJsonAsync(ApiRouten.Dashboards.Liste, eingabe),
            await client.PutJsonAsync(Pfad(ueberblick.Id), eingabe),
            await client.DeleteAsync($"{Pfad(ueberblick.Id)}?version={ueberblick.Version}"),
            await client.PutJsonAsync(ApiRouten.Dashboards.Reihenfolge, new DashboardReihenfolgeDto([.. liste.Select(d => d.Id)])),
        ];

        schreibend.Select(a => a.StatusCode).ShouldAllBe(s => s == HttpStatusCode.Forbidden);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, kachel.Id))).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Admin_legt_an_speichert_und_loescht()
    {
        var client = fabrik.ErzeugeClient();
        var kachel = new KachelDto(Guid.NewGuid(), "Kosten", KachelArt.Auswertung, new(0, 0, 2, 2), new AuswertungKachelDto(), null);

        var angelegt = await client.PostJsonAsync(ApiRouten.Dashboards.Liste, new DashboardSpeichernDto("Kosten", false, 0, [kachel]));
        angelegt.StatusCode.ShouldBe(HttpStatusCode.Created);
        var neu = (await angelegt.Content.LesenAsync<DashboardDefinitionDto>())!;
        angelegt.Headers.Location!.OriginalString.ShouldBe(Pfad(neu.Id));

        var gespeichert = await client.PutJsonAsync(Pfad(neu.Id), new DashboardSpeichernDto("Kosten neu", false, neu.Version, [kachel]));
        var veraltet = await client.PutJsonAsync(Pfad(neu.Id), new DashboardSpeichernDto("Kosten alt", false, neu.Version, [kachel]));
        var fehlt = await client.PutJsonAsync(Pfad(Guid.NewGuid()), new DashboardSpeichernDto("Weg", false, 1, [kachel]));

        gespeichert.StatusCode.ShouldBe(HttpStatusCode.OK);
        veraltet.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await DetailAsync(veraltet)).ShouldBe(DashboardsDienst.Veraltet);
        fehlt.StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await client.DeleteAsync($"{Pfad(neu.Id)}?version={neu.Version}")).StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await client.DeleteAsync(Pfad(neu.Id))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.DeleteAsync($"{Pfad(neu.Id)}?version={neu.Version + 1}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Letztes_Dashboard_loeschen_ergibt_409()
    {
        var client = fabrik.ErzeugeClient();
        var (ueberblick, mobil) = await StandardsAsync();
        (await client.DeleteAsync($"{Pfad(mobil.Id)}?version={mobil.Version}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var antwort = await client.DeleteAsync($"{Pfad(ueberblick.Id)}?version=2");

        antwort.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await DetailAsync(antwort)).ShouldBe(DashboardsDienst.Letztes);
    }

    [Theory]
    [InlineData("null", "")]
    [InlineData("""{"name":"X","istMobil":false,"version":1,"kacheln":null}""", "kacheln")]
    [InlineData("""{"name":null,"istMobil":false,"version":1,"kacheln":[]}""", "name")]
    [InlineData("""{"name":"X","istMobil":false,"version":1,"kacheln":[{"id":"d1000000-0000-4000-8000-000000000001","titel":"K","art":"Auswertung","layout":null,"auswertung":{}}]}""", "kacheln[0].layout")]
    [InlineData("""{"name":"X","istMobil":false,"version":1,"kacheln":[{"id":"d1000000-0000-4000-8000-000000000001","titel":"K","art":"Auswertung","layout":{"x":0,"y":0,"b":2,"h":2},"auswertung":{"filter":null}}]}""", "kacheln[0].auswertung.filter")]
    public async Task Ausdrueckliches_null_ergibt_400(string json, string feld)
    {
        var antwort = await fabrik.ErzeugeClient().PostAsync(
            ApiRouten.Dashboards.Liste, new StringContent(json, Encoding.UTF8, "application/json"));

        antwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await FehlerSchluesselAsync(antwort)).ShouldBe([feld]);
    }

    [Fact]
    public async Task Reihenfolge_ohne_ids_ergibt_400()
    {
        var antwort = await fabrik.ErzeugeClient().PutAsync(
            ApiRouten.Dashboards.Reihenfolge, new StringContent("""{"ids":null}""", Encoding.UTF8, "application/json"));

        antwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await FehlerSchluesselAsync(antwort)).ShouldBe(["ids"]);
    }

    [Fact]
    public async Task Kaputte_Kachel_liefert_200_mit_Zaehler()
    {
        var ueberblick = (await ListeAsync())[0];
        await DefinitionSetzenAsync(ueberblick.Id, KaputteDefinition(ueberblick));

        var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).GetAsync(ApiRouten.Dashboards.Liste);

        antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await antwort.Content.LesenAsync<DashboardDefinitionDto[]>())![0].UebersprungeneKacheln.ShouldBe(2);
    }

    [Fact]
    public async Task Kacheldaten_404_und_400()
    {
        var client = fabrik.ErzeugeClient(Rolle.NurLesen);
        var ueberblick = (await ListeAsync())[0];
        var kosten = ueberblick.Kacheln.First(k => k.Titel == "Kosten");
        var skonto = ueberblick.Kacheln.Single(k => k.Fertig == FertigKachel.Skonto);

        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, skonto.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(KachelDatenPfad(Guid.NewGuid(), kosten.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, kosten.Id, "zeitraum=Woche"))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, kosten.Id, "zeitraum=1"))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, kosten.Id, "jahr=1800"))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, kosten.Id, "zeitraum=quartal&jahr=2026"))).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Ohne_Anmeldung_401()
    {
        var client = fabrik.ErzeugeAnonymenClient();

        (await client.GetAsync(ApiRouten.Dashboards.Liste)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await client.PostJsonAsync(ApiRouten.Dashboards.Liste, new DashboardSpeichernDto("X", false, 0, [])))
            .StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    private static string Pfad(Guid id) =>
        ApiRouten.Dashboards.Einzeln.Replace("{id}", id.ToString(), StringComparison.Ordinal);

    private static string KachelDatenPfad(Guid id, Guid kachelId, string? abfrage = null) =>
        ApiRouten.Dashboards.KachelDaten
            .Replace("{id}", id.ToString(), StringComparison.Ordinal)
            .Replace("{kachelId}", kachelId.ToString(), StringComparison.Ordinal)
        + (abfrage is null ? "" : $"?{abfrage}");

    // Über JsonNode statt Rohtext: ASP.NET maskiert Umlaute im JSON (ä).
    private static async Task<string?> DetailAsync(HttpResponseMessage antwort) =>
        JsonNode.Parse(await antwort.Content.ReadAsStringAsync())!["detail"]?.GetValue<string>();

    private static async Task<string[]> FehlerSchluesselAsync(HttpResponseMessage antwort) =>
        [.. JsonNode.Parse(await antwort.Content.ReadAsStringAsync())!["errors"]!.AsObject().Select(e => e.Key)];
}
```

`backend/tests/Biber.Invoice.IntegrationTests/Auswertung/AuswertungTests.Dashboards.cs` – gegen den Bestand aus
`AuswertungTests` („heute" 23.11.2026):

```csharp
using System.Text.Json;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.IntegrationTests.Infrastruktur;

namespace Biber.Invoice.IntegrationTests.Auswertung;

/// <summary>Die Kacheldaten der Standard-Dashboards sind dieselben wie die der Abfrage mit derselben Definition.</summary>
public sealed partial class AuswertungTests
{
    [Theory]
    [InlineData(DashboardZeitraum.Monat)]
    [InlineData(DashboardZeitraum.Quartal)]
    [InlineData(DashboardZeitraum.Jahr)]
    public async Task Kacheldaten_der_Standard_Dashboards_entsprechen_der_Abfrage(DashboardZeitraum zeitraum)
    {
        var client = fabrik.ErzeugeClient(Rolle.NurLesen);
        var dashboards = (await client.GetJsonAsync<DashboardDefinitionDto[]>(ApiRouten.Dashboards.Liste))!;
        var kacheln = dashboards
            .SelectMany(d => d.Kacheln.Where(k => k.Art == KachelArt.Auswertung).Select(k => (Dashboard: d, Kachel: k)))
            .ToList();

        kacheln.Count.ShouldBe(13);
        foreach (var (dashboard, kachel) in kacheln)
        {
            var ueberKachel = await client.GetJsonAsync<AuswertungErgebnisDto>(
                KachelDaten(dashboard.Id, kachel.Id, $"zeitraum={zeitraum}&jahr=2026"));
            var abfrage = await client.PostJsonAsync(
                ApiRouten.Auswertung.Abfrage,
                new AuswertungAbfrageDto { Kachel = kachel.Auswertung!, Zeitraum = zeitraum, Jahr = 2026 });
            var direkt = await abfrage.Content.LesenAsync<AuswertungErgebnisDto>();

            // Records vergleichen Arrays per Referenz – deshalb Feld für Feld über das serialisierte JSON.
            JsonSerializer.Serialize(ueberKachel).ShouldBe(
                JsonSerializer.Serialize(direkt), $"{dashboard.Name} / {kachel.Titel} ({zeitraum})");
        }
    }

    [Fact]
    public async Task Kosten_Kachel_im_Quartal()
    {
        var client = fabrik.ErzeugeClient(Rolle.NurLesen);
        var ueberblick = (await client.GetJsonAsync<DashboardDefinitionDto[]>(ApiRouten.Dashboards.Liste))![0];
        var kosten = ueberblick.Kacheln.First(k => k.Titel == "Kosten");

        var ergebnis = (await client.GetJsonAsync<AuswertungErgebnisDto>(
            KachelDaten(ueberblick.Id, kosten.Id, "zeitraum=Quartal&jahr=2026")))!;

        ergebnis.Summe.ShouldBe(720.00m);
        ergebnis.Zeitraum.Vergleichsbezeichnung.ShouldBe("Q4 2025");
    }

    private static string KachelDaten(Guid id, Guid kachelId, string abfrage) =>
        ApiRouten.Dashboards.KachelDaten
            .Replace("{id}", id.ToString(), StringComparison.Ordinal)
            .Replace("{kachelId}", kachelId.ToString(), StringComparison.Ordinal)
        + $"?{abfrage}";
}
```

- [ ] **Step 2: Tests laufen lassen – rot**

Run: `dotnet test backend/tests/Biber.Invoice.IntegrationTests --filter "FullyQualifiedName~DashboardsTests|FullyQualifiedName~AuswertungTests.Kacheldaten|FullyQualifiedName~AuswertungTests.Kosten_Kachel"`
Expected: Build-Fehler CS0117 „‚ApiRouten' enthält keine Definition für ‚Dashboards'".

- [ ] **Step 3: Routen und Endpunkte umsetzen**

`ApiRouten.cs` – nach der Klasse `Auswertung`:

```csharp
public static class Dashboards
{
    /// <summary>GET (Lesen), POST (Admin)</summary>
    public const string Liste = "/api/dashboards";
    /// <summary>PUT, DELETE (Admin)</summary>
    public const string Einzeln = "/api/dashboards/{id}";
    /// <summary>PUT: Reihenfolge aller Dashboards (Admin). Das feste Segment gewinnt gegen <c>{id}</c>.</summary>
    public const string Reihenfolge = "/api/dashboards/reihenfolge";
    /// <summary>GET: Ergebnis einer Auswertungs-Kachel (Lesen)</summary>
    public const string KachelDaten = "/api/dashboards/{id}/kacheln/{kachelId}/daten";
}
```

`backend/src/Biber.Invoice.Api/Module/Auswertung/DashboardEndpunkte.cs` (wird wie alle `IEndpunktModul` von
`ModulScan` gefunden):

```csharp
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Domain.Module;
using Biber.Invoice.Infrastructure.Module.Auswertung;

namespace Biber.Invoice.Api.Module.Auswertung;

/// <summary><c>/api/dashboards</c>: Lesen für alle Angemeldeten, Ändern nur für Admins.</summary>
public sealed class DashboardEndpunkte : IEndpunktModul
{
    public void Zuordnen(IEndpointRouteBuilder app)
    {
        app.MapGet(ApiRouten.Dashboards.Liste, ListeAsync).RequireAuthorization(Richtlinien.Lesen);
        app.MapPost(ApiRouten.Dashboards.Liste, AnlegenAsync).RequireAuthorization(Richtlinien.Admin);
        app.MapPut(ApiRouten.Dashboards.Reihenfolge, ReihenfolgeAsync).RequireAuthorization(Richtlinien.Admin);
        app.MapPut(ApiRouten.Dashboards.Einzeln, SpeichernAsync).RequireAuthorization(Richtlinien.Admin);
        app.MapDelete(ApiRouten.Dashboards.Einzeln, LoeschenAsync).RequireAuthorization(Richtlinien.Admin);
        app.MapGet(ApiRouten.Dashboards.KachelDaten, KachelDatenAsync).RequireAuthorization(Richtlinien.Lesen);
    }

    private static async Task<IResult> ListeAsync(DashboardsDienst dienst, CancellationToken ct) =>
        TypedResults.Ok(await dienst.ListeAsync(ct));

    // Bodies nullbar: ein JSON-null soll als 400 aus den Regeln kommen, nicht als Bindungsfehler.
    private static async Task<IResult> AnlegenAsync(DashboardSpeichernDto? dashboard, DashboardsDienst dienst, CancellationToken ct) =>
        Antwort(await dienst.AnlegenAsync(dashboard, ct), neu => TypedResults.Created(Pfad(neu!.Id), neu));

    private static async Task<IResult> SpeichernAsync(
        Guid id, DashboardSpeichernDto? dashboard, DashboardsDienst dienst, CancellationToken ct) =>
        Antwort(await dienst.SpeichernAsync(id, dashboard, ct), gespeichert => TypedResults.Ok(gespeichert));

    private static async Task<IResult> LoeschenAsync(Guid id, DashboardsDienst dienst, CancellationToken ct, int? version = null)
    {
        if (version is not { } erwartet)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["version"] = ["Die Version fehlt."] });
        }

        return Antwort(await dienst.LoeschenAsync(id, erwartet, ct), _ => TypedResults.NoContent());
    }

    private static async Task<IResult> ReihenfolgeAsync(
        DashboardReihenfolgeDto? reihenfolge, DashboardsDienst dienst, CancellationToken ct) =>
        Antwort(await dienst.ReihenfolgeAsync(reihenfolge, ct), _ => TypedResults.NoContent());

    /// <summary>Wie <c>POST /api/auswertung/abfrage</c> mit der gespeicherten Kachel. Fehlerschlüssel <c>zeitraum</c>, <c>jahr</c>.</summary>
    private static async Task<IResult> KachelDatenAsync(
        Guid id,
        Guid kachelId,
        DashboardsDienst dienst,
        IAuswertungsAbfrage abfrage,
        CancellationToken ct,
        string? zeitraum = null,
        int? jahr = null)
    {
        var fehler = new Dictionary<string, string[]>();
        // Namensvergleich statt Enum.TryParse: TryParse nähme auch Zahlen wie "1".
        var name = zeitraum is null
            ? nameof(DashboardZeitraum.Monat)
            : Enum.GetNames<DashboardZeitraum>().FirstOrDefault(n => string.Equals(n, zeitraum, StringComparison.OrdinalIgnoreCase));
        if (name is null)
        {
            fehler["zeitraum"] = [$"Erlaubt sind {string.Join(", ", Enum.GetNames<DashboardZeitraum>())}."];
        }

        if (jahr is < 1900 or > 9998)
        {
            fehler["jahr"] = ["Das Jahr liegt außerhalb des gültigen Bereichs."];
        }

        if (fehler.Count > 0)
        {
            return TypedResults.ValidationProblem(fehler);
        }

        var kachel = await dienst.AuswertungKachelAsync(id, kachelId, ct);
        if (kachel is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Kachel nicht gefunden");
        }

        return TypedResults.Ok(await abfrage.AbfragenAsync(
            new AuswertungAbfrageDto { Kachel = kachel, Zeitraum = Enum.Parse<DashboardZeitraum>(name!), Jahr = jahr }, ct));
    }

    private static IResult Antwort(DashboardAusgang ausgang, Func<DashboardDefinitionDto?, IResult> erfolg) => ausgang switch
    {
        DashboardAusgang.Erfolg e => erfolg(e.Dashboard),
        DashboardAusgang.Ungueltig u => TypedResults.ValidationProblem(u.Fehler),
        DashboardAusgang.Konflikt k => TypedResults.Problem(statusCode: StatusCodes.Status409Conflict, title: "Konflikt", detail: k.Meldung),
        DashboardAusgang.NichtGefunden => TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Dashboard nicht gefunden"),
        _ => throw new ArgumentOutOfRangeException(nameof(ausgang)),
    };

    private static string Pfad(Guid id) => ApiRouten.Dashboards.Einzeln.Replace("{id}", id.ToString(), StringComparison.Ordinal);
}
```

`ApiEndpunkte.cs` – nach `ArtikelVergeben` (Z. 73):

```csharp
private static readonly Fehlerantwort[] DashboardGleichzeitig = [new(409, "Gleichzeitige Änderung; bitte neu laden")];

private static readonly Fehlerantwort[] DashboardVeraltet = [new(409, "Version veraltet oder gleichzeitige Änderung")];

private static readonly Fehlerantwort[] DashboardLoeschen =
    [new(409, "Version veraltet, letztes Dashboard oder gleichzeitige Änderung")];
```

Nach dem Eintrag `Post(AuswertungRouten.Abfrage, …)` (Z. 191-195), vor `SystemInfo.Status`; der Alias
`AuswertungRouten` bleibt unverändert stehen:

```csharp
Get(Dashboards.Liste, R.Lesen, "Dashboards mit Kacheln (legt beim ersten Aufruf die Standards an)") with
{
    Antwort = typeof(DashboardDefinitionDto[]),
},
Post(Dashboards.Liste, R.Admin, "Dashboard anlegen") with
{
    Body = typeof(DashboardSpeichernDto),
    Antwort = typeof(DashboardDefinitionDto),
    Status = 201,
    Fehler = DashboardGleichzeitig,
},
Put(Dashboards.Reihenfolge, R.Admin, "Reihenfolge der Dashboards setzen") with
{
    Body = typeof(DashboardReihenfolgeDto),
    Status = 204,
    Fehler = DashboardGleichzeitig,
},
Put(Dashboards.Einzeln, R.Admin, "Dashboard speichern") with
{
    Body = typeof(DashboardSpeichernDto),
    Antwort = typeof(DashboardDefinitionDto),
    Fehler = DashboardVeraltet,
},
Delete(Dashboards.Einzeln, R.Admin, "Dashboard löschen") with
{
    Query = [new("version", typeof(int), Pflicht: true)],
    Fehler = DashboardLoeschen,
},
Get(Dashboards.KachelDaten, R.Lesen, "Ergebnis einer Auswertungs-Kachel") with
{
    Query = [new("zeitraum", typeof(string), "Monat", ["Monat", "Quartal", "Jahr"]), Jahr],
    Antwort = typeof(AuswertungErgebnisDto),
},
```

- [ ] **Step 4: Vertrag neu erzeugen**

Run (PowerShell): `$env:BIBER_OPENAPI_SCHREIBEN = '1'; dotnet test backend/tests/Biber.Invoice.UnitTests --filter OpenApiVertragTests; Remove-Item Env:BIBER_OPENAPI_SCHREIBEN`
Expected: `docs/api/openapi.json` enthält die vier Pfade mit den sechs operationIds, die Enums `KachelArt` und
`FertigKachel` und die Records `KachelLayoutDto`, `KachelDto`, `DashboardDefinitionDto`, `DashboardSpeichernDto`,
`DashboardReihenfolgeDto`; ein zweiter Lauf ohne Variable ist grün (das rote Fenster seit Task 8 schließt sich).
Kennt `OpenApiErzeuger` eine Kombination nicht (PUT mit 204 ohne Antwort, DELETE mit Pflicht-Query, nullbarer Enum
als Parameter eines positionalen Records), den Erzeuger nach dem Muster der vorhandenen Fälle erweitern
(`Post(…) with { Status = 204 }`, `new("q", typeof(string), Pflicht: true)`, `AuswertungKachelDto.Nebenkennzahl`).

- [ ] **Step 5: Alle Backend-Tests und Format – grün**

Run: `dotnet build backend/Biber.Invoice.sln -warnaserror`
Run: `dotnet test backend/Biber.Invoice.sln`
Run: `dotnet format backend/Biber.Invoice.sln --verify-no-changes`
Expected: Build und Tests grün, darunter `DashboardsTests`, `AuswertungTests.Kacheldaten_der_Standard_Dashboards_…`
(3 Fälle × 13 Kacheln), `OpenApiVertragTests`, `KachelRegelnTests`, `MigrationTests`. `dotnet format`: kein Befund über
die 24 bekannten hinaus (siehe Task 6, Step 5).

- [ ] **Step 6: Board**

`nexus board step MCA-0113 5 --by claude`. Commit-Nachricht: „Dashboard-Baukasten: Endpunkte /api/dashboards und
Kacheldaten".

### Task 13: Frontend-Minimum

**Files:**

- Modify: `frontend/src/api/schema.d.ts` (erzeugt), `frontend/src/api/typen.ts` (alphabetisch, `Abfrage`-Aliase ab Z. 201)
- Create: `frontend/src/api/dashboards.ts`, `frontend/src/api/dashboards.test.ts`
- Modify: `frontend/src/api/abdeckung.test.ts` (Import Z. 13, `module` Z. 26-47, `zuordnung` nach Z. 137)
- Modify: `frontend/src/mocks/fixtures/ids.ts` (nach Z. 68)
- Create: `frontend/src/mocks/fixtures/dashboards.ts`, `frontend/src/mocks/handlers/dashboards.ts`
- Modify: `frontend/src/mocks/db.ts` (Import Z. 37, `MockZustand` Z. 79, `erzeuge()` Z. 126),
  `frontend/src/mocks/handlers.ts` (Import Z. 4-8, Eintrag nach Z. 31)
- Modify: `frontend/src/pwa/cacheRegeln.ts` (Z. 17-32), `frontend/src/pwa/cacheRegeln.test.ts` (nach Z. 37)

**Interfaces:**

- Consumes: `docs/api/openapi.json`; `auswertung()` aus `mocks/handlers/auswertung.ts`; `dashboardKeys` aus `api/dashboard.ts`.
- Produces:
  - Typen: `DashboardDefinition`, `DashboardReihenfolge`, `DashboardSpeichern`, `DashboardZeitraum`, `FertigKachel`,
    `Kachel`, `KachelArt`, `KachelLayout`, `KachelDatenAbfrage`
  - `dashboardsKeys = { alle, liste() }`, `kachelDatenKeys.kachel(schluessel)`, Typ `KachelDatenSchluessel`
  - `useDashboards()`, `useDashboardAnlegen()`, `useDashboardSpeichern()` (`{ id, dashboard }`),
    `useDashboardLoeschen()` (`{ id, version }`), `useDashboardReihenfolge()` (`ids: string[]`),
    `useKachelDaten(schluessel, { aktiv? })`
  - `dashboardIds` (Präfix `d0`), `kachelIds` (Präfix `d1`), `db.dashboards`, `dashboardsRouten`
  - `istListe` deckt `/api/dashboards` und `/api/dashboards/{id}/kacheln/{kachelId}/daten` ab

- [ ] **Step 1: Schema erzeugen und Typen ergänzen**

Run (in `frontend/`): `npm run gen:api`

`typen.ts` – alphabetisch einsortieren (`DashboardZeitraum` nur, wenn der Alias noch fehlt):

```ts
export type DashboardDefinition = S['DashboardDefinitionDto']
export type DashboardReihenfolge = S['DashboardReihenfolgeDto']
export type DashboardSpeichern = S['DashboardSpeichernDto']
export type DashboardZeitraum = S['DashboardZeitraum']
export type FertigKachel = S['FertigKachel']
export type Kachel = S['KachelDto']
export type KachelArt = S['KachelArt']
export type KachelLayout = S['KachelLayoutDto']
```

bei den `Abfrage`-Aliasen:

```ts
export type KachelDatenAbfrage = Abfrage<'getDashboardsKachelDaten'>
```

- [ ] **Step 2: Fehlschlagende Tests schreiben**

`src/api/dashboards.test.ts`:

```ts
import { act, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { dashboardIds, kachelIds } from '@/mocks/fixtures/ids'
import {
  useDashboardAnlegen,
  useDashboardLoeschen,
  useDashboardReihenfolge,
  useDashboardSpeichern,
  useDashboards,
  useKachelDaten,
} from './dashboards'
import { erwarteDaten, renderMitQuery } from './testHilfe'
import type { DashboardSpeichern } from './typen'

const leer: DashboardSpeichern = { name: 'Neu', istMobil: false, version: 0, kacheln: [] }

describe('Dashboard-Hooks', () => {
  it('useDashboards liefert Überblick und Mobil, genau eines mobil', async () => {
    const { result } = renderMitQuery(() => useDashboards())
    const liste = await erwarteDaten(() => result.current)
    expect(liste.map((d) => d.name)).toEqual(['Überblick', 'Mobil'])
    expect(liste.filter((d) => d.istMobil)).toHaveLength(1)
  })

  it('useDashboardAnlegen hängt an und erneuert die Liste', async () => {
    const { result } = renderMitQuery(() => ({ liste: useDashboards(), anlegen: useDashboardAnlegen() }))
    await erwarteDaten(() => result.current.liste)
    const neu = await act(() => result.current.anlegen.mutateAsync(leer))
    expect(neu.reihenfolge).toBe(2)
    await waitFor(() => expect(result.current.liste.data).toHaveLength(3))
  })

  it('useDashboardSpeichern meldet 409 bei veralteter Version', async () => {
    const { result } = renderMitQuery(() => useDashboardSpeichern())
    const fehler = await act(() =>
      result.current
        .mutateAsync({ id: dashboardIds.ueberblick, dashboard: { ...leer, name: 'Überblick', version: 99 } })
        .catch((e: unknown) => e),
    )
    expect(fehler).toMatchObject({ status: 409 })
  })

  it('useDashboardLoeschen gibt Mobil weiter und verweigert das letzte Dashboard', async () => {
    const { result } = renderMitQuery(() => useDashboardLoeschen())
    await act(() => result.current.mutateAsync({ id: dashboardIds.mobil, version: 1 }))
    // „Überblick“ ist jetzt mobil und hat Version 2.
    const fehler = await act(() =>
      result.current.mutateAsync({ id: dashboardIds.ueberblick, version: 2 }).catch((e: unknown) => e),
    )
    expect(fehler).toMatchObject({ status: 409 })
  })

  it('useDashboardReihenfolge sortiert um und verlangt alle IDs', async () => {
    const { result } = renderMitQuery(() => ({ liste: useDashboards(), reihenfolge: useDashboardReihenfolge() }))
    await erwarteDaten(() => result.current.liste)
    await act(() => result.current.reihenfolge.mutateAsync([dashboardIds.mobil, dashboardIds.ueberblick]))
    await waitFor(() => expect(result.current.liste.data?.map((d) => d.name)).toEqual(['Mobil', 'Überblick']))
    const fehler = await act(() =>
      result.current.reihenfolge.mutateAsync([dashboardIds.mobil]).catch((e: unknown) => e),
    )
    expect(fehler).toMatchObject({ status: 400 })
  })

  it('useKachelDaten rechnet eine Auswertungs-Kachel', async () => {
    const { result } = renderMitQuery(() =>
      useKachelDaten({
        dashboardId: dashboardIds.ueberblick,
        kachelId: kachelIds.kosten,
        version: 1,
        zeitraum: 'Monat',
        jahr: 2026,
      }),
    )
    const ergebnis = await erwarteDaten(() => result.current)
    expect(ergebnis.zeilen[0].schluessel).toBe('gesamt')
  })

  it('useKachelDaten meldet 404 für eine Fertigkachel', async () => {
    const { result } = renderMitQuery(() =>
      useKachelDaten({ dashboardId: dashboardIds.ueberblick, kachelId: kachelIds.skonto, version: 1 }),
    )
    await waitFor(() => expect(result.current.error).toMatchObject({ status: 404 }))
  })
})
```

In `src/pwa/cacheRegeln.test.ts` nach dem letzten `it`:

```ts
  it('holt Dashboards und Kacheldaten zuerst vom Netz (offline der letzte Stand)', () => {
    expect(istListe('/api/dashboards')).toBe(true)
    expect(istListe('/api/dashboards/d-1/kacheln/k-1/daten')).toBe(true)
    expect(istListe('/api/dashboards/d-1')).toBe(false)
    expect(wirdZwischengespeichert('GET', '/api/dashboards/d-1/kacheln/k-1/daten')).toBe(true)
    expect(wirdZwischengespeichert('PUT', '/api/dashboards/reihenfolge')).toBe(false)
  })
```

- [ ] **Step 3: Tests laufen lassen – rot**

Run (in `frontend/`): `npx vitest run src/api/dashboards.test.ts src/pwa/cacheRegeln.test.ts src/api/abdeckung.test.ts src/mocks/abdeckung.test.ts`
Expected: `./dashboards` und `@/mocks/fixtures/ids`-Exporte fehlen; der neue Cache-Fall scheitert; beide
Abdeckungstests nennen die sechs neuen Operationen.

- [ ] **Step 4: Umsetzen**

`src/api/dashboards.ts`:

```ts
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, daten, erledigt } from './client'
import { dashboardKeys } from './dashboard'
import type { DashboardSpeichern, KachelDatenAbfrage } from './typen'

export const dashboardsKeys = {
  alle: ['dashboards'] as const,
  liste: () => ['dashboards', 'liste'] as const,
}

/** Eine Kachel eines Dashboards; `version` gehört zum Schlüssel, damit nach dem Speichern neu gerechnet wird. */
export type KachelDatenSchluessel = { dashboardId: string; kachelId: string; version: number } & KachelDatenAbfrage

export const kachelDatenKeys = {
  /** Unter `dashboard`: Belegänderungen invalidieren `dashboardKeys.alle` und erneuern so auch die Kacheln. */
  kachel: ({ dashboardId, kachelId, version, zeitraum, jahr }: KachelDatenSchluessel) =>
    [...dashboardKeys.alle, 'kachel', dashboardId, kachelId, version, zeitraum ?? 'Monat', jahr ?? null] as const,
}

/** GET /api/dashboards – alle Dashboards mit Kacheln; der erste Aufruf legt „Überblick“ und „Mobil“ an. */
export function useDashboards() {
  return useQuery({
    queryKey: dashboardsKeys.liste(),
    queryFn: ({ signal }) => daten(api.GET('/api/dashboards', { signal })),
  })
}

/** POST /api/dashboards (Admin). */
export function useDashboardAnlegen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (dashboard: DashboardSpeichern) => daten(api.POST('/api/dashboards', { body: dashboard })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dashboardsKeys.alle }),
  })
}

/** PUT /api/dashboards/{id} (Admin); 409 = die geladene Version ist veraltet. */
export function useDashboardSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, dashboard }: { id: string; dashboard: DashboardSpeichern }) =>
      daten(api.PUT('/api/dashboards/{id}', { params: { path: { id } }, body: dashboard })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dashboardsKeys.alle }),
  })
}

/** DELETE /api/dashboards/{id}?version= (Admin); 409 = veraltet oder letztes Dashboard. */
export function useDashboardLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      erledigt(api.DELETE('/api/dashboards/{id}', { params: { path: { id }, query: { version } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dashboardsKeys.alle }),
  })
}

/** PUT /api/dashboards/reihenfolge (Admin) – jede ID genau einmal. */
export function useDashboardReihenfolge() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (ids: string[]) => erledigt(api.PUT('/api/dashboards/reihenfolge', { body: { ids } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dashboardsKeys.alle }),
  })
}

/** GET /api/dashboards/{id}/kacheln/{kachelId}/daten – Ergebnis einer Auswertungs-Kachel (404 bei Fertigkacheln). */
export function useKachelDaten(schluessel: KachelDatenSchluessel, { aktiv = true }: { aktiv?: boolean } = {}) {
  const { dashboardId, kachelId, zeitraum, jahr } = schluessel
  return useQuery({
    queryKey: kachelDatenKeys.kachel(schluessel),
    queryFn: ({ signal }) =>
      daten(
        api.GET('/api/dashboards/{id}/kacheln/{kachelId}/daten', {
          params: { path: { id: dashboardId, kachelId }, query: { zeitraum, jahr } },
          signal,
        }),
      ),
    enabled: aktiv,
    placeholderData: keepPreviousData,
  })
}
```

`abdeckung.test.ts`: `import * as dashboards from './dashboards'`, Eintrag `dashboards` in `module` (alphabetisch nach
`dashboard`) und in `zuordnung` nach `postAuswertungAbfrage`:

```ts
  getDashboardsListe: 'dashboards.useDashboards',
  postDashboardsListe: 'dashboards.useDashboardAnlegen',
  putDashboardsEinzeln: 'dashboards.useDashboardSpeichern',
  deleteDashboardsEinzeln: 'dashboards.useDashboardLoeschen',
  putDashboardsReihenfolge: 'dashboards.useDashboardReihenfolge',
  getDashboardsKachelDaten: 'dashboards.useKachelDaten',
```

`src/mocks/fixtures/ids.ts` – nach `benutzerIds`:

```ts
/** Standard-Dashboards und ihre Kacheln (Spiegel von `StandardDashboards` im Backend). */
export const dashboardIds = reihe('d0', ['ueberblick', 'mobil'] as const)

export const kachelIds = reihe('d1', [
  'kosten',
  'kostenJahr',
  'offen',
  'ueberfaellig',
  'inbox',
  'zuPruefen',
  'kostenProMonat',
  'topKorrespondenten',
  'zuPruefenListe',
  'offenUndUeberfaellig',
  'skonto',
  'ablage',
  'preisaenderungen',
  'vorsteuer',
  'mobilInbox',
  'mobilZuPruefen',
  'mobilOffen',
  'mobilUeberfaellig',
  'mobilKosten',
  'mobilZuPruefenListe',
] as const)
```

`src/mocks/fixtures/dashboards.ts`:

```ts
import type { AuswertungKachel, DashboardDefinition, FertigKachel, Kachel } from '@/api/typen'
import { dashboardIds, kachelIds as k } from './ids'

const basis: AuswertungKachel = {
  kennzahl: 'Brutto',
  nebenkennzahl: null,
  gruppierung: 'Keine',
  unterteilung: null,
  zeitraum: 'Dashboard',
  vergleichVorjahr: false,
  limit: null,
  leereGruppeAusblenden: false,
  filter: { richtung: 'Eingang', belegarten: [], ansicht: 'Alle', zahlstatus: null, kategorieIds: [], korrespondentIds: [], tagIds: [] },
  anzeige: 'Zahl',
}

type Lage = [x: number, y: number, b: number, h: number]

function auswertung(id: string, titel: string, [x, y, b, h]: Lage, teil: Partial<AuswertungKachel>): Kachel {
  return { id, titel, art: 'Auswertung', layout: { x, y, b, h }, auswertung: { ...basis, ...teil }, fertig: null }
}

function fertig(id: string, titel: string, [x, y, b, h]: Lage, art: FertigKachel): Kachel {
  return { id, titel, art: 'Fertig', layout: { x, y, b, h }, auswertung: null, fertig: art }
}

const stand = (ansicht: 'Offen' | 'Ueberfaellig'): Partial<AuswertungKachel> => ({
  nebenkennzahl: 'Anzahl',
  zeitraum: 'Gesamt',
  filter: { ...basis.filter, belegarten: ['Rechnung'], ansicht },
})

const zaehler = (ansicht: 'Inbox' | 'ZuPruefen'): Partial<AuswertungKachel> => ({
  kennzahl: 'Anzahl',
  zeitraum: 'Gesamt',
  filter: { ...basis.filter, richtung: null, ansicht },
})

const kostenProMonat: Partial<AuswertungKachel> = {
  gruppierung: 'Monat',
  zeitraum: 'Jahr',
  vergleichVorjahr: true,
  anzeige: 'Balken',
}

/** Spiegel von `StandardDashboards` (Titel, Lage, Definitionen) mit festen IDs. */
export const dashboards: DashboardDefinition[] = [
  {
    id: dashboardIds.ueberblick,
    name: 'Überblick',
    reihenfolge: 0,
    istMobil: false,
    version: 1,
    uebersprungeneKacheln: 0,
    kacheln: [
      auswertung(k.kosten, 'Kosten', [0, 0, 2, 2], { vergleichVorjahr: true }),
      auswertung(k.kostenJahr, 'Kosten im Jahr', [2, 0, 2, 2], { zeitraum: 'JahrBisStichtag', vergleichVorjahr: true }),
      auswertung(k.offen, 'Offen', [4, 0, 2, 2], stand('Offen')),
      auswertung(k.ueberfaellig, 'Überfällig', [6, 0, 2, 2], stand('Ueberfaellig')),
      auswertung(k.inbox, 'Inbox', [8, 0, 2, 2], zaehler('Inbox')),
      auswertung(k.zuPruefen, 'Zu prüfen', [10, 0, 2, 2], zaehler('ZuPruefen')),
      auswertung(k.kostenProMonat, 'Gesamtkosten pro Monat', [0, 2, 8, 5], { ...kostenProMonat, unterteilung: 'Kategorie' }),
      auswertung(k.topKorrespondenten, 'Top-Korrespondenten', [8, 2, 4, 5], {
        gruppierung: 'Korrespondent',
        zeitraum: 'Jahr',
        limit: 5,
        leereGruppeAusblenden: true,
        anzeige: 'Rangliste',
      }),
      fertig(k.zuPruefenListe, 'Zu prüfen', [0, 7, 4, 5], 'ZuPruefenListe'),
      fertig(k.offenUndUeberfaellig, 'Offen und überfällig', [4, 7, 4, 5], 'OffenUndUeberfaellig'),
      fertig(k.skonto, 'Skonto', [8, 7, 4, 5], 'Skonto'),
      fertig(k.ablage, 'Ablage und Sicherung', [0, 12, 4, 5], 'AblageUndSicherung'),
      fertig(k.preisaenderungen, 'Preisänderungen', [4, 12, 4, 5], 'Preisaenderungen'),
      fertig(k.vorsteuer, 'Vorsteuer', [8, 12, 4, 5], 'Vorsteuer'),
    ],
  },
  {
    id: dashboardIds.mobil,
    name: 'Mobil',
    reihenfolge: 1,
    istMobil: true,
    version: 1,
    uebersprungeneKacheln: 0,
    kacheln: [
      auswertung(k.mobilInbox, 'Inbox', [0, 0, 6, 2], zaehler('Inbox')),
      auswertung(k.mobilZuPruefen, 'Zu prüfen', [6, 0, 6, 2], zaehler('ZuPruefen')),
      auswertung(k.mobilOffen, 'Offen', [0, 2, 6, 2], stand('Offen')),
      auswertung(k.mobilUeberfaellig, 'Überfällig', [6, 2, 6, 2], stand('Ueberfaellig')),
      auswertung(k.mobilKosten, 'Gesamtkosten pro Monat', [0, 4, 12, 5], kostenProMonat),
      fertig(k.mobilZuPruefenListe, 'Zu prüfen', [0, 9, 12, 5], 'ZuPruefenListe'),
    ],
  },
]
```

`src/mocks/db.ts`: `import { dashboards } from './fixtures/dashboards'`, Typ-Import `DashboardDefinition`, in
`MockZustand` nach `dashboard: Dashboard` das Feld `dashboards: DashboardDefinition[]`, in `erzeuge()` nach
`dashboard,` der Eintrag `dashboards,`.

`src/mocks/handlers/dashboards.ts`:

```ts
import { HttpResponse } from 'msw'
import type { DashboardDefinition, DashboardReihenfolge, DashboardSpeichern, DashboardZeitraum } from '@/api/typen'
import { db, neueId } from '../db'
import { auswertung } from './auswertung'
import { abfrage, jsonKoerper, keinInhalt, nichtGefunden, problem, route, ungueltig, zahl, type Route } from './gemeinsam'

const konflikt = (detail: string) => problem(409, 'Konflikt', undefined, { detail })
const veraltet = () => konflikt('Das Dashboard wurde inzwischen geändert. Bitte neu laden.')
const nameVergeben = () => ungueltig('name', 'Ein Dashboard mit diesem Namen gibt es schon.')

const sortiert = () =>
  [...db.dashboards].sort((a, b) => a.reihenfolge - b.reihenfolge || a.name.localeCompare(b.name, 'de'))

const nameBelegt = (name: string, ausser?: string) => db.dashboards.some((d) => d.name === name.trim() && d.id !== ausser)

/** Wie `MobilAbgebenAsync`: der bisherige Halter verliert die Markierung und bekommt eine neue Version. */
function mobilAbgeben(ausser?: string) {
  for (const d of db.dashboards) {
    if (d.istMobil && d.id !== ausser) {
      d.istMobil = false
      d.version += 1
    }
  }
}

export const dashboardsRouten: Route[] = [
  route('get', '/api/dashboards', 'Lesen', () => HttpResponse.json(sortiert())),
  route('post', '/api/dashboards', 'Admin', async ({ request }) => {
    const eingabe = await jsonKoerper<DashboardSpeichern>(request)
    if (!eingabe.name.trim()) return ungueltig('name', 'Der Name fehlt.')
    if (nameBelegt(eingabe.name)) return nameVergeben()
    if (eingabe.istMobil) mobilAbgeben()
    const neu: DashboardDefinition = {
      id: neueId(),
      name: eingabe.name.trim(),
      reihenfolge: Math.max(-1, ...db.dashboards.map((d) => d.reihenfolge)) + 1,
      istMobil: eingabe.istMobil,
      version: 1,
      kacheln: eingabe.kacheln,
      uebersprungeneKacheln: 0,
    }
    db.dashboards.push(neu)
    return HttpResponse.json(neu, { status: 201, headers: { Location: `/api/dashboards/${neu.id}` } })
  }),
  // Vor `{id}`: MSW nimmt den ersten passenden Handler.
  route('put', '/api/dashboards/reihenfolge', 'Admin', async ({ request }) => {
    const { ids } = await jsonKoerper<DashboardReihenfolge>(request)
    const vollstaendig =
      ids.length === db.dashboards.length &&
      new Set(ids).size === ids.length &&
      db.dashboards.every((d) => ids.includes(d.id))
    if (!vollstaendig) return ungueltig('ids', 'Die Liste muss jedes Dashboard genau einmal enthalten.')
    for (const d of db.dashboards) d.reihenfolge = ids.indexOf(d.id)
    return keinInhalt()
  }),
  route('put', '/api/dashboards/{id}', 'Admin', async ({ request, params }) => {
    const dashboard = db.dashboards.find((d) => d.id === params.id)
    if (!dashboard) return nichtGefunden('Dashboard')
    const eingabe = await jsonKoerper<DashboardSpeichern>(request)
    if (eingabe.version !== dashboard.version) return veraltet()
    if (dashboard.istMobil && !eingabe.istMobil)
      return ungueltig('istMobil', 'Ein Dashboard muss mobil sein; markiere stattdessen ein anderes.')
    if (nameBelegt(eingabe.name, dashboard.id)) return nameVergeben()
    if (eingabe.istMobil) mobilAbgeben(dashboard.id)
    Object.assign(dashboard, {
      name: eingabe.name.trim(),
      istMobil: eingabe.istMobil,
      kacheln: eingabe.kacheln,
      version: dashboard.version + 1,
    })
    return HttpResponse.json(dashboard)
  }),
  route('delete', '/api/dashboards/{id}', 'Admin', ({ request, params }) => {
    const dashboard = db.dashboards.find((d) => d.id === params.id)
    if (!dashboard) return nichtGefunden('Dashboard')
    const version = zahl(abfrage(request), 'version')
    if (version === undefined) return ungueltig('version', 'Die Version fehlt.')
    if (version !== dashboard.version) return veraltet()
    if (db.dashboards.length === 1) return konflikt('Das letzte Dashboard kann nicht gelöscht werden.')
    db.dashboards = db.dashboards.filter((d) => d.id !== dashboard.id)
    const [nachfolger] = sortiert()
    if (dashboard.istMobil && nachfolger) {
      nachfolger.istMobil = true
      nachfolger.version += 1
    }
    return keinInhalt()
  }),
  route('get', '/api/dashboards/{id}/kacheln/{kachelId}/daten', 'Lesen', ({ request, params }) => {
    const kachel = db.dashboards.find((d) => d.id === params.id)?.kacheln.find((x) => x.id === params.kachelId)
    if (!kachel?.auswertung) return nichtGefunden('Kachel')
    const parameter = abfrage(request)
    const zeitraum = (parameter.get('zeitraum') ?? 'Monat') as DashboardZeitraum
    return HttpResponse.json(auswertung({ kachel: kachel.auswertung, zeitraum, jahr: zahl(parameter, 'jahr') ?? null }))
  }),
]
```

`src/mocks/handlers.ts`: `import { dashboardsRouten } from './handlers/dashboards'` und `...dashboardsRouten,` nach
`...auswertungRouten,`.

`src/pwa/cacheRegeln.ts` – `'/api/dashboards'` in das Set `listen` aufnehmen und `istListe` erweitern (so bleibt
`sw.ts` unverändert):

```ts
const kachelDaten = /^\/api\/dashboards\/[^/]+\/kacheln\/[^/]+\/daten$/

/**
 * Listen und Kacheldaten → NetworkFirst. Nicht StaleWhileRevalidate: das Neuladen nach einer Änderung bekam sonst den
 * alten Stand aus dem Cache, und die Änderung erschien erst nach einem weiteren Laden der Seite.
 */
export function istListe(pfad: string): boolean {
  return listen.has(pfad) || kachelDaten.test(pfad)
}
```

- [ ] **Step 5: Alles im Frontend – grün**

Run (in `frontend/`): `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`
Expected: alles grün, einschließlich `schema.test.ts`, beider `abdeckung.test.ts` (das rote Fenster seit Task 12
schließt sich), `dashboards.test.ts`, `cacheRegeln.test.ts` und `regeln.test.ts`.

- [ ] **Step 6: Board und Abschluss der Phase**

`nexus board step MCA-0113 6 --by claude`, Nachweis als Kommentar (Testläufe mit Zahlen), dann
`nexus board move MCA-0113 erledigt --acceptance "Erster GET legt Überblick und Mobil an (auch bei gleichzeitigen Aufrufen genau zwei, genau eines mobil); Schreiben nur für Admin; 409 bei alter Version und beim letzten Dashboard; Mobil wandert; Reihenfolge mit 400 bei unvollständiger Liste; kaputte Kacheln übersprungen und gezählt; Kacheldaten gleich POST /api/auswertung/abfrage; je Änderung ein Audit-Eintrag; Migration, Vertrag, Hooks, MSW-Handler und Cache-Regel vorhanden" --by claude`.
Commit-Nachricht: „Dashboard-Baukasten: Frontend-Anbindung der Dashboards (Hooks, Mock, Cache)".

## Phase 3 – Lesende Darstellung (MCA-0114, Gliederung)

1. Tokens `--color-diagramm-1…8` (hell/dunkel), `texte.ts`, `links.ts` (Kachel/Zeile → Suchparameter der
   Belegliste). Bekannte Lücke: Die Zeile „Offen" einer Zahlstatus-Gruppierung meint „offen, nicht überfällig"; der
   Listenfilter `zahlstatus=Offen` zeigt auch überfällige. Der Link trägt deshalb einen Hinweis oder die Liste
   bekommt einen passenden Filter – Entscheidung in dieser Phase.
2. Sechs Renderer (`ZahlAnzeige`, `BalkenAnzeige`, `LinieAnzeige`, `RingAnzeige`, `RanglisteAnzeige`,
   `TabelleAnzeige`) mit gemeinsamer `SrTabelle`; mehr als acht Teile fasst der Renderer zu „Weitere" zusammen.
3. `KachelHuelle`, `AuswertungKachel`, `FertigKachel` (bestehende Karten, neu `DiVerbrauchKarte`), `Raster`
   (CSS-Grid, 12 Spalten).
4. `DashboardSeite` mit Reitern und Suchparameter `dashboard=<id>`; `MobilDashboard`; `routes/_app/index.tsx`.
5. Alte feste Komponenten und `MobilUebersicht` löschen; Seiten- und e2e-Tests umschreiben.

## Phase 4 – Editor (MCA-0115)

**Ziel:** Admins bearbeiten ein Dashboard am Desktop direkt auf der Seite: Kacheln ziehen, in der Größe ändern,
hinzufügen, konfigurieren (mit Vorschau), löschen; Dashboards anlegen, umbenennen, löschen, als mobil markieren und
umsortieren. Nur Frontend; das Backend aus Phase 2 bleibt unverändert.

**Probe (Task 20, erledigt am 02.12.2026):** `react-grid-layout` 2.3.0 (fest gepinnt, `--save-exact`; 2.4.0 war am Tag
der Probe erst einen Tag alt) rendert unter React 19.3 und jsdom ohne `console.error`. Ziehen per Maus-Events liefert
`onDragStop` mit neuem `x` – in jsdom nur mit nachgebildetem `offsetParent`, weil jsdom kein Layout kennt.
`moveElement` und `verticalCompactor.compact` aus `react-grid-layout/core` laufen ohne React. Folge: Raster im
Bearbeitungsmodus mit `react-grid-layout`, das echte Ziehen prüft der e2e-Test im Browser.

### Vorgaben Phase 4

- Board-Schritt einer Task: `nexus board step MCA-0115 <n> --by claude` (Task 20 → 1, 21 → 2, 22 → 3, 23 → 4,
  24 → 5, 25 → 6).
- **Verdichtung:** Im Bearbeitungsmodus gilt die vertikale Verdichtung von `react-grid-layout` (Kacheln rutschen nach
  oben, Ziehen schiebt andere weg). So ist jedes Ergebnis gültig für `KachelRegeln` (keine Überlappung). Der Entwurf
  startet mit dem einmal verdichteten Layout der Basis; „geändert“ heißt: ungleich dieser verdichteten Basis.
- **Maße:** 12 Spalten, Zeilenhöhe 56 px, Abstand 16 px, kein Innenabstand – wie das lesende Raster. Mindestgröße je
  Kachel aus `kachelRegeln.layout` (`mindestgroesse[anzeige]` bzw. `fertigMindestgroesse`), `maxH` 24.
- **Lazy:** `react-grid-layout` und sein CSS werden nur über `editor/Editor.tsx` importiert; `DashboardSeite` lädt
  `Editor` per `lazy()`. Kein statischer Import aus `editor/` oder von `react-grid-layout` außerhalb von `editor/`
  und `raster/RasterBearbeiten.tsx`/`raster/layoutBearbeiten.ts` (die nur der Editor importiert).
- **Kein Bearbeiten unter 1024 px:** Die Route zeigt dort `MobilDashboard`; es gibt dort keinen Knopf.
- **Regeln** kommen nur aus `features/dashboard/regeln.ts` (`pruefeKachel`, `erlaubteGruppierungen`,
  `unterteilungErlaubt`, `limitErlaubt`, `vorjahrErlaubt`, `kachelRegeln`). Keine zweite Kopie.
- Icons nur über `components/Icon.tsx` (Material-Ligaturen). Deutsche Bezeichner und Texte. Vorhandene Bausteine
  nutzen: `components/ui/{dialog,alert-dialog,switch,select,input,label,checkbox}`, `components/shell/Seitenpanel`,
  `components/auswahl/{KategorieAuswahl,KorrespondentAuswahl,TagAuswahl}`, `components/toast` (`useToast`, Toast mit
  `aktion`), `useRolle().istAdmin`, `api/client` (`istApiFehler`).
- Der Mock (`src/mocks/handlers/dashboards.ts`) kann schon anlegen, speichern (409 bei alter Version), löschen und
  umsortieren; er prüft die Kacheln selbst nicht.

### Dateien Phase 4

| Datei | Aufgabe |
| --- | --- |
| `editor/entwurf.ts` (+ Test) | Typ `Entwurf`, Reducer, `istGeaendert`, `alsSpeichern`, `entwurfFehler` |
| `editor/useDashboardEntwurf.ts` | `useReducer` um den Reducer; Basis eingefroren, bis `zuruecksetzen` |
| `editor/kachelForm.ts` (+ Test) | `kachelAnpassen`: eine Feldänderung samt Folgekorrekturen; Optionslisten mit Sperrgrund |
| `editor/katalog.ts` (+ Test) | Vorlagen für Auswertungen und alle Fertigkacheln, `neueKachel(vorlage, kacheln)` |
| `raster/layoutBearbeiten.ts` (+ Test) | reine Layout-Helfer über `react-grid-layout/core` |
| `raster/RasterBearbeiten.tsx` | `ReactGridLayout` mit Griff, Auswahl, Vorschau je Kachel |
| `editor/KachelVorschau.tsx` | Kachel aus dem Entwurf: Fertigkachel unverändert, Auswertung über `useAuswertungVorschau` |
| `editor/KachelPanel.tsx` (+ Test) | Seitenpanel: Felder der Kachel, Position und Größe, Löschen |
| `editor/KatalogDialog.tsx` | Dialog „Kachel hinzufügen“ |
| `editor/EditorLeiste.tsx` | Name, Mobil, Reihenfolge, Hinzufügen, Verwerfen, Speichern, Löschen |
| `editor/Editor.tsx` (+ Test) | setzt alles zusammen; Speichern, 409, Blocker; `export default` für `lazy()` |
| `kachel/AuswertungKachel.tsx` | Darstellung nach `AuswertungInhalt` herausziehen (für Anzeige und Vorschau) |
| `DashboardSeite.tsx` (+ Test) | Knopf „Bearbeiten“ (Admin), „Neues Dashboard“, Bearbeitungsmodus |
| `e2e/dashboard-editor.spec.ts` | ganzer Ablauf mit Maus und nur mit Tastatur |

### Task 21: Entwurf und Layout-Helfer (Board-Schritt 2)

`raster/layoutBearbeiten.ts` – alle Funktionen rein, Eingaben bleiben unverändert, Ergebnis immer verdichtet:

```ts
export function verdichten(kacheln: readonly Kachel[]): Kachel[]
export function layoutUebernehmen(kacheln: readonly Kachel[], layout: Layout): Kachel[] // aus onDragStop/onResizeStop
export function mindestgroesse(kachel: Kachel): { b: number; h: number }
export function bewegen(kacheln: readonly Kachel[], id: string, dx: number, dy: number): Kachel[]
export function groesseAendern(kacheln: readonly Kachel[], id: string, db: number, dh: number): Kachel[]
export function platzieren(kacheln: readonly Kachel[], id: string, layout: KachelLayout): Kachel[] // Felder im Panel
export function unten(kacheln: readonly Kachel[]): number // erste freie Zeile
```

Grenzen: `0 ≤ x`, `x + b ≤ 12`, `mindestgroesse ≤ b`, `mindestgroesse.h ≤ h ≤ 24`, `y ≥ 0`. `bewegen` nutzt
`moveElement(…, true, false, 'vertical', 12)` und danach `verticalCompactor.compact`; ein Schritt gegen die Grenze
gibt dieselbe Anordnung zurück (gleiche Werte). `groesseAendern` setzt `b`/`h`, schiebt Kollisionen nach unten
(`moveElement` der Kachel auf ihre eigene Position bzw. Verdichtung über `verticalCompactor`) und verdichtet.

`editor/entwurf.ts`:

```ts
export type Entwurf = { basis: DashboardDefinition; name: string; istMobil: boolean; kacheln: Kachel[] }
export type EntwurfAktion =
  | { art: 'name'; name: string }
  | { art: 'mobil'; istMobil: boolean }
  | { art: 'kachelHinzu'; kachel: Kachel }
  | { art: 'kachelAendern'; id: string; kachel: Kachel } // Titel, Auswertung; Layout wird auf die Mindestgröße gehoben
  | { art: 'kachelLoeschen'; id: string }
  | { art: 'kacheln'; kacheln: Kachel[] } // Ergebnis eines Layout-Helfers
  | { art: 'zuruecksetzen'; basis: DashboardDefinition }
export function entwurfAus(basis: DashboardDefinition): Entwurf // Kacheln einmal verdichtet
export function entwurfReducer(entwurf: Entwurf, aktion: EntwurfAktion): Entwurf
export function istGeaendert(entwurf: Entwurf): boolean // gegen entwurfAus(entwurf.basis), Vergleich über JSON
export function alsSpeichern(entwurf: Entwurf): DashboardSpeichern // name getrimmt, version der Basis
export function entwurfFehler(entwurf: Entwurf): string[] // Name leer/zu lang, > 40 Kacheln, Titel leer/zu lang, pruefeKachel
```

Tests: jede Aktion; `istGeaendert` ist nach `entwurfAus` falsch und nach Hin-und-zurück-Bewegen wieder falsch;
eine Basis mit Lücken gilt nach dem Verdichten nicht als geändert; `kachelAendern` hebt eine zu kleine Kachel auf die
Mindestgröße der neuen Anzeigeart; Layout-Helfer: Grenzen, Überlappung nie (Eigenschaftstest über die Standard-
Dashboards aus `mocks/fixtures/dashboards.ts`: nach jeder Operation keine zwei Kacheln überlappend, alle in 12 Spalten).

### Task 22: Raster im Bearbeitungsmodus und Einstieg (Board-Schritt 3)

- `AuswertungKachel` teilen: `AuswertungInhalt({ titel, definition, abfrage })` enthält die bisherige Statuslogik und
  Darstellung; `AuswertungKachel` ruft `useKachelDaten` und reicht weiter. Verhalten der Anzeige bleibt gleich
  (bestehende Tests grün, unverändert).
- `KachelVorschau({ kachel, zeitraum, jahr, heute })`: Fertigkachel → `FertigKachel`. Auswertung: hat `pruefeKachel`
  Fehler, zeigt die Hülle den ersten Fehlertext statt einer Anfrage; sonst `useAuswertungVorschau` mit der um 300 ms
  entprellten Definition (`{ kachel, zeitraum, jahr }`) und `AuswertungInhalt`.
- `RasterBearbeiten({ kacheln, gewaehlt, onWahl, onKacheln, umgebung })`: `useContainerWidth`, `ReactGridLayout` mit
  `gridConfig { cols: 12, rowHeight: 56, margin: [16, 16], containerPadding: [0, 0] }`,
  `dragConfig { handle: '[data-griff]' }`, `resizeConfig { handles: ['se'] }`, Layout aus den Kacheln mit `minW`,
  `minH`, `maxH`. `onDragStop`/`onResizeStop` → `onKacheln(layoutUebernehmen(…))` (nicht `onLayoutChange`, damit das
  erste Rendern den Entwurf nicht ändert). Je Kachel: Rahmen mit Griff (`data-griff`, Icon `drag_indicator`,
  `aria-hidden`), ein Knopf „Kachel ‹Titel› bearbeiten“ (`aria-pressed` = gewählt) über der ganzen Kachel, der Inhalt
  darunter `inert` (Links in der Vorschau navigieren nicht) und mit `overflow: hidden`. Die gewählte Kachel hat einen
  sichtbaren Rahmen (nicht nur Farbe: 2 px Kontur). DOM-Reihenfolge = Lesereihenfolge.
- `Editor.tsx` (default export): hält `useDashboardEntwurf(dashboard)`, zeigt `EditorLeiste` (hier zunächst nur
  „Verwerfen“ und „Speichern“), `RasterBearbeiten` und – ab Task 23 – das Panel. `onFertig()` beendet den Modus.
- `DashboardSeite`: Zustand `bearbeiten` (lokal, nicht in der URL). Knopf „Bearbeiten“ (Icon `edit`) im Seitenkopf nur
  bei `istAdmin` und geladenem Dashboard. Im Modus: Reiter gesperrt (`disabled`, mit `title` „Erst speichern oder
  verwerfen“), statt `Raster` der per `lazy()` geladene `Editor` in `Suspense` (Fallback: das lesende `Raster`).
  Zeitraum-Umschalter und Jahreswahl bleiben; der Umschalter erscheint im Modus immer (eine neue Kachel kann den
  Zeitraum `Dashboard` nutzen).
- Speichern: `useDashboardSpeichern`; Erfolg → Toast „Dashboard gespeichert“, Modus beenden. 409 → Fehler-Toast
  „Inzwischen von jemand anderem geändert.“ mit Aktion „Neu laden“ (lädt `useDashboards` neu und setzt den Entwurf
  auf den neuen Stand zurück; der Modus bleibt). 400 → Text aus dem Problem (`istApiFehler`) in der Leiste
  (`role="alert"`). Der Knopf „Speichern“ ist ohne Änderung oder mit `entwurfFehler` gesperrt; die Fehler stehen
  als Liste in der Leiste.
- Verwerfen: mit Änderungen fragt ein `AlertDialog` nach, sonst endet der Modus sofort.

Tests (`Editor.test.tsx`, `DashboardSeite.test.tsx`): kein Knopf für Benutzer und NurLesen; Bearbeiten zeigt das
Raster mit Griffen; Speichern schickt `PUT` mit Version und beendet den Modus; 409 zeigt den Toast, „Neu laden“ setzt
zurück; Verwerfen stellt den Stand wieder her. Nach `npm run build`: eigener Chunk mit `react-grid-layout`, der
Einstiegs-Chunk enthält es nicht (per `grep` über `dist/assets` belegen).

### Task 23: Panel mit Vorschau (Board-Schritt 4)

`editor/kachelForm.ts`:

```ts
export function kachelAnpassen(kachel: AuswertungKachel, aenderung: Partial<AuswertungKachel>): AuswertungKachel
export function anzeigeOptionen(kachel: AuswertungKachel): { wert: AuswertungAnzeige; grund?: string }[]
export function unterteilungOptionen(kachel: AuswertungKachel): { wert: AuswertungGruppierung; grund?: string }[]
```

`kachelAnpassen` übernimmt die Änderung und korrigiert in dieser Reihenfolge: passt die Anzeige nicht mehr zur
Gruppierung (oder Ring zu `DurchschnittBrutto`) → `Zahl` bei `Keine`, sonst `Balken`; Unterteilung weg, wenn
`unterteilungErlaubt` falsch ist oder sie der Gruppierung gleicht; Limit weg, wenn `limitErlaubt` falsch;
`vergleichVorjahr` aus, wenn `vorjahrErlaubt` falsch; Nebenkennzahl weg, wenn sie der Kennzahl gleicht. Ergebnis:
`pruefeKachel` meldet für jede einzelne Feldänderung an einer gültigen Kachel nichts (Test über alle Werte aller
Auswahlfelder). `anzeigeOptionen` nennt für gesperrte Anzeigearten den Grund (z. B. „Nur ohne Gruppierung“, „Nur bei
Monat, Quartal oder Jahr“, „Nicht mit Durchschnitt“).

`KachelPanel({ kachel, kacheln, onAendern, onKacheln, onLoeschen, onSchliessen })` im `Seitenpanel` (nicht modal):

- Titel (Pflicht, höchstens 100 Zeichen).
- Nur Auswertung: Kennzahl, Nebenkennzahl („Keine“ möglich), Gruppierung, Unterteilung, Zeitraum, Vergleich
  Vorjahr, Limit (1–50, leer = alle), Leere Gruppe ausblenden, Anzeigeart als Optionsgruppe (gesperrte Optionen
  `aria-disabled` mit sichtbarem Grund), Filter: Richtung (Eingang/Ausgang/Beide), Belegarten, Ansicht, Zahlstatus,
  Kategorien, Korrespondenten, Tags (vorhandene Auswahl-Komponenten; höchstens 50 je Liste).
- Position und Größe: Zahlenfelder Spalte, Zeile, Breite, Höhe (1-basiert angezeigt) und Knöpfe „Nach links“,
  „Nach rechts“, „Nach oben“, „Nach unten“, „Schmaler“, „Breiter“, „Niedriger“, „Höher“. Jede Änderung über die
  Helfer aus Task 21; das Ergebnis wird in einer `aria-live="polite"`-Zeile angesagt („Spalte 5, Zeile 1, Breite 4,
  Höhe 3“). Knöpfe an der Grenze sind gesperrt.
- „Kachel löschen“ (ohne Rückfrage; „Verwerfen“ stellt wieder her). Der Fokus geht danach auf „Kachel hinzufügen“.
- Wird eine Kachel gewählt, geht der Fokus ins Panel (Titel-Feld); Schließen gibt ihn an den Knopf der Kachel zurück.
- Pfeiltasten auf dem fokussierten Kachel-Knopf im Raster verschieben die Kachel, mit `Shift` ändern sie die Größe
  (gleiche Helfer, gleiche Ansage).

Tests (`kachelForm.test.ts`, `KachelPanel.test.tsx`): Folgekorrekturen; gesperrte Anzeigearten mit Grund; nur per
Tastatur Titel ändern, Gruppierung wählen, verschieben und Größe ändern (Ansage geprüft); Fertigkachel zeigt nur
Titel, Position/Größe und Löschen.

### Task 24: Leiste, Katalog, Dashboards verwalten (Board-Schritt 5)

- `katalog.ts`: Vorlagen `{ id, titel, beschreibung, icon, erzeugen(): Pick<Kachel, 'titel' | 'art' | 'auswertung' | 'fertig'>, groesse }`
  – Auswertungen: „Kennzahl“ (Zahl, Brutto, Zeitraum Dashboard), „Verlauf pro Monat“ (Balken, Monat, Jahr),
  „Verlauf als Linie“, „Verteilung“ (Ring, Kategorie), „Rangliste“ (Korrespondent, Limit 5), „Tabelle“ (Kategorie);
  dazu alle sieben Fertigkacheln mit den Titeln aus `StandardDashboards`. `neueKachel(vorlage, kacheln)` vergibt
  `crypto.randomUUID()` und setzt die Kachel in die erste freie Zeile (`unten`). Test: jede Auswertungs-Vorlage
  besteht `pruefeKachel`, jede Größe ≥ Mindestgröße, `satisfies Record<FertigKachel, …>` deckt alle Fertigkacheln ab.
- `KatalogDialog`: `Dialog` mit zwei Abschnitten („Auswertungen“, „Fertige Kacheln“); Wahl fügt hinzu, schließt den
  Dialog und wählt die neue Kachel (Panel offen). Bei 40 Kacheln ist „Kachel hinzufügen“ gesperrt und nennt den Grund.
- `EditorLeiste`: Name (Feld, Fehler darunter), Schalter „Auf dem Handy anzeigen“ (ist das Dashboard schon mobil:
  gesperrt mit Hinweis „Markiere stattdessen ein anderes Dashboard“ – der Server lehnt das Abwählen ab), „Kachel
  hinzufügen“, „Nach links“/„Nach rechts“ für die Reihenfolge der Reiter (sofort `useDashboardReihenfolge`, nur ohne
  ungespeicherte Änderungen aktiv), „Dashboard löschen“ (`AlertDialog`; beim letzten Dashboard gesperrt mit Grund;
  danach erstes Dashboard wählen, Modus beenden), „Verwerfen“, „Speichern“. Hinweis bei
  `basis.uebersprungeneKacheln > 0`: „Beim Speichern gehen ‹n› nicht lesbare Kacheln verloren.“
- „Neues Dashboard“ (Knopf mit Icon `add` neben den Reitern, nur Admin, nicht im Modus): Dialog mit Name →
  `useDashboardAnlegen` (`istMobil: false`, `version: 0`, `kacheln: []`) → neues Dashboard wählen und den Modus
  starten. Namensfehler des Servers (schon vergeben) am Feld.
- Verlassen: `useBlocker` (`shouldBlockFn` bei `istGeaendert`, `enableBeforeUnload`, `withResolver`) mit `AlertDialog`
  „Ungespeicherte Änderungen verwerfen?“.
- Neue Serverdaten ersetzen den Entwurf nicht: Die Basis wird nur beim Start, nach „Neu laden“ und nach dem Speichern
  gesetzt.

Tests: Katalog fügt hinzu und wählt; Löschen des letzten Dashboards gesperrt; Mobil-Schalter; Anlegen; Blocker.

### Task 25: e2e und Prüfung (Board-Schritt 6)

`e2e/dashboard-editor.spec.ts` (nur Projekt `desktop`):

1. Bearbeiten → „Kachel hinzufügen“ → „Rangliste“ → im Panel Titel und Gruppierung ändern, die Vorschau zeigt Zeilen
   → Kachel am Griff ziehen (`page.mouse`), an der Ecke größer ziehen → Speichern → neu laden: Titel und
   `data-kachel`-Position (Bounding-Box) wie vor dem Neuladen.
2. Derselbe Ablauf nur mit Tastatur (Tab, Enter, Pfeiltasten, Knöpfe im Panel).
3. Zweite Sitzung ändert das Dashboard (direkter `fetch` auf den Mock) → Speichern zeigt den Toast mit „Neu laden“.
4. Als NurLesen gibt es keinen Knopf „Bearbeiten“.
5. Verlassen mit ungespeicherten Änderungen fragt nach.

Danach: `npm run lint`, `typecheck`, `test`, `build`, `e2e` (dashboard, dashboard-editor, mobil); im Browser gegen den
Mock: Ablauf aus der Abnahme mit Maus und Tastatur, Dunkelmodus, 1024 und 1440 px, kein horizontaler Überlauf.

### Abweichungen bei der Umsetzung von Phase 4

- **Senkrecht verschieben:** Durch die Verdichtung ändert ein Schritt um eine Zeile meist nichts. `bewegen` vergrößert
  den senkrechten Schritt, bis sich die Anordnung ändert (die Kachel tauscht mit ihrer Nachbarin).
- **Kollisionen bei Größenänderung:** `moveElement` kehrt bei unveränderter Position sofort zurück. Überlappende
  Kacheln werden deshalb einzeln unter die geänderte Kachel geschoben (`getAllCollisions`), danach wird verdichtet.
- **Griff:** Lasche mittig auf der Oberkante statt oben rechts – dort verdeckte er Zusatztext und Pfeil-Link der Kachel.
- **Panel:** `Seitenpanel` hat die neue Option `schmal` (400 px statt 40 % des Fensters); mit der Standardbreite blieben
  dem Raster bei 1440 px nur 560 px. Oben im Panel steht zusätzlich eine eigene Vorschau der gewählten Kachel
  (`PanelVorschau`, höchstens 320 px hoch, bleibt beim Scrollen stehen), weil das Raster neben dem Panel schmal ist.
- **Höhe im Editor und in der Anzeige:** Das lesende Raster ließ Zeilen zunächst mit dem Inhalt wachsen, der Editor
  zeigte die gespeicherte Höhe. Behoben mit MCA-0118 (siehe „Nachtrag: Feste Kachelhöhen“): Beide zeigen jetzt die
  gespeicherte Höhe. Abgeschnittener Inhalt bekommt im Editor unten einen Verlauf.
- **Filter im Panel:** Kategorien und Korrespondenten über die vorhandene Einzelauswahl als „hinzufügen“ mit Chips
  zum Entfernen; Tags als Mehrfachauswahl.
- **Reiter-Knöpfe** heißen „Reiter nach links/rechts“, damit sie nicht mit „Nach links/rechts“ im Panel kollidieren.
- **e2e gegen den Mock:** kein `page.reload()` (die Mock-Datenbank lebt nur im Speicher); geprüft werden der
  `PUT`-Körper und der Stand nach Verlassen und Zurückkehren. Das echte Neuladen prüft
  `e2e-system/tests/13-dashboard-editor.spec.ts` gegen das Backend – dort werden auch alle Vorlagen des Katalogs
  gespeichert, weil der Mock Kacheln nicht prüft. NurLesen ohne Knopf „Bearbeiten“ deckt nur Vitest ab (der Mock kennt
  im Browser nur die Rolle Admin).
- **Nicht umgesetzt:** Vorschau und Rasterinhalt sind im Bearbeitungsmodus `inert` – Screenreader erreichen die
  Vorschaudaten dort nicht. Wird das Fenster beim Bearbeiten schmaler als 1024 px, erscheint das Mobil-Dashboard und der
  Entwurf geht ohne Nachfrage verloren.

### Nachtrag: Feste Kachelhöhen (MCA-0118)

Vom Nutzer am 02.12.2026 entschieden: Das lesende Raster zeigt Kacheln in der gespeicherten Höhe, wie in der Spec.

- **Raster:** Im 12er-Raster (Raster-Container ab 900 px) sind die Zeilen fest 56 px hoch. Das kompakte 6er-Raster
  und das Mobil-Dashboard wachsen weiter mit dem Inhalt, weil die Kacheln dort eine andere Breite haben als beim
  Einrichten.
- **Scrollen:** `DashboardKarte` legt den Inhalt in einen eigenen Bereich unter der Überschrift. Ist er höher als sein
  Platz, scrollt er dort; `useScrollbereich` gibt ihm dann einen Tab-Stopp und die Rolle `group` mit der Überschrift
  als Name. Passt der Inhalt, gibt es keinen zusätzlichen Tab-Stopp.
- **Standard-Dashboards:** Mit den bisherigen Höhen hätte der Inhalt mehrerer Kacheln gescrollt (gemessen bei 1190 bis
  1920 px). Neu in „Überblick“: Kennzahlen Höhe 3 (vorher 2; „Kosten im Jahr“ bricht bis 1440 px in Titel und
  Vergleich um), Diagramm und Rangliste 6 (vorher 5), die beiden Reihen mit Fertigkacheln 7 (vorher 5). In „Mobil“
  hat die Liste „Zu prüfen“ Höhe 7. Ab 1366 px scrollt damit im „Überblick“ mit den Beispieldaten nichts; bei 1280 px
  scrollt „Offen und überfällig“, bei 1190 px zusätzlich „Zu prüfen“. **Schon gespeicherte Dashboards behalten ihre
  Höhen** – es gibt keine Migration; sie lassen sich im Editor anpassen.
- **`bewegen`, `groesseAendern`, `platzieren`:** Mit dem neuen Layout zeigte sich ein Fehler: „Nach unten“ ließ eine
  Kennzahl stehen und vertauschte stattdessen Diagramm und Liste. Ursache war `moveElement` der Bibliothek, das
  Kacheln auch nach oben tauscht. Die Helfer schieben jetzt selbst (`platzMachen`: was überlappt, rutscht nach unten,
  danach wird verdichtet), und `bewegen` nimmt nur ein Ergebnis an, bei dem die Kachel selbst in der gewünschten
  Richtung angekommen ist. Das Ziehen mit der Maus läuft weiter über die Bibliothek.

## Phase 5 – Aufräumen (MCA-0116)

1. `docs/design/README.md` ergänzen.
2. Optional: die ersetzten Felder aus `DashboardDto` entfernen (`Kosten`, `KostenJahr`, `Inbox`, `ZuPruefen`,
   `KostenProMonat`, `TopKorrespondenten`), wenn keine Fertigkachel und kein MCP-Tool sie mehr braucht.

### Umsetzung von Phase 5

- **Doku:** `docs/design/README.md` hat den Abschnitt „Dashboard-Baukasten“, `docs/plan.md` beschreibt das Dashboard
  in der Seitentabelle als Baukasten, die Spec trägt den Status „umgesetzt“.
- **Altlasten im Frontend:** keine. Die festen Komponenten (`Kennzahlen`, `KostenProMonat`, `TopKorrespondenten`,
  `MobilUebersicht`) sind seit Phase 3 gelöscht; eine Suche im Repo findet außerhalb dieses Plans keinen Verweis mehr.
- **`DashboardDto` bleibt unverändert.** Die Fertigkacheln lesen `ZuPruefen`, `ZuPruefenListe`, `Offen`,
  `Ueberfaellig`, `WirdEingezogen`, `OffeneBelege`, `Skonto`, `Preisaenderungen`, `Vorsteuer` und `DiVerbrauch`.
  Ohne Abnehmer in der Oberfläche sind `Kosten`, `KostenJahr`, `Inbox`, `KostenProMonat` und `TopKorrespondenten`.
  Sie bleiben vorerst, weil die Gleichwertigkeitstests (`AuswertungTests.Abfrage.cs`) und der System-Test
  `e2e-system/tests/12-dashboard.spec.ts` sie als Vergleichswert für die Abfrage-Engine nutzen. Wer sie entfernt,
  stellt diese Tests vorher auf feste Erwartungswerte um und schreibt OpenAPI, `gen:api` und die MSW-Fixtures neu.

## Abweichungen vom freigegebenen Gesamtplan

- **Offen/Überfällig ohne Rechnungsdatum:** Das feste Dashboard zählt bei „Offen" nur Belege mit Rechnungsdatum
  (`KostenBelege`). Die Engine verlangt beim Zeitraum „Gesamt" kein Rechnungsdatum und zeigt damit dieselbe Menge
  wie die Belegliste. Im Testbestand sind beide Zahlen gleich.
- **Top-Korrespondenten:** Die Kachel trägt zusätzlich die Zeile „Sonstige" (Regel „Limit ⇒ Rest als Sonstige").
- **Unterteilung:** zusätzlich zur Spec gilt: nicht bei Gruppierung `Keine` oder `Tag`, und nur die Dimensionen
  Kategorie, Oberkategorie, Korrespondent, Zahlstatus, Belegart (keine Zeitachse als Unterteilung).
- **Vergleichsmonat:** Der Vorjahresmonat wird als ganzer Monat gebildet (Februar im Schaltjahr bis zum 29.); das
  feste Dashboard verschiebt das Monatsende um ein Jahr und verliert dabei den 29. Februar.
- **Entprellen der Vorschau** wandert vom Hook in den Editor (Phase 4); der Hook aus Phase 1 fragt sofort.
- **Ausdrückliches `null` im Request:** `{"kachel": null}`, `{"kachel": {"filter": null}}` und eine Filterliste mit
  `null` überschreiben die Vorgabewerte der Records. Der Endpunkt antwortet darauf mit 400 (`kachel` bzw.
  `kachel.filter`); die Prüfung des Filters steht in `KachelRegeln.Pruefen` und gilt damit ab Phase 2 auch für
  gespeicherte Definitionen.

### Entscheidungen Phase 2 (MCA-0113)

- **Standards beim ersten Lesen statt HasData-Seed:** Die Definitionen bleiben Code (`StandardDashboards`), damit sie
  neue GUIDs bekommen und Phase 5 sie ohne Migration ändern kann. Die Begründung der Spec („der Reset leert die
  Tabelle") trägt nicht mehr: `ZuruecksetzenAsync` stellt den HasData-Seed wieder her. Gleichzeitige erste Aufrufe
  sichert der eindeutige Name statt eines Advisory-Locks; der Verlierer fängt die Unique-Verletzung
  (`DashboardsDienst.StandardsSicherstellenAsync`). Das Anlegen der Standards steht nicht im Audit.
- **Fertigkachel als Enum** `FertigKachel` (wie im Gesamtplan) statt des Unterobjekts der Spec: Fertigkacheln haben
  heute keine Einstellungen; ein Objekt kommt erst, wenn eine welche braucht. `DiVerbrauch` ist wählbar, steht aber in
  keinem Standard-Dashboard.
- **DELETE trägt `?version=`** (Pflicht, sonst 400 `version`): sonst könnte ein veralteter Editor ein inzwischen
  geändertes Dashboard löschen (`DashboardEndpunkte.LoeschenAsync`).
- **Serializable-Transaktion je Schreibvorgang;** `40001` und `23505` (außer auf `ix_dashboard_name`) werden zu 409
  „Gleichzeitig", `23505` auf dem Namensindex zu 400 `name` (`DashboardsDienst.Uebersetzen`).
- **Mobil wechseln:** `MobilAbgebenAsync` speichert sofort und erhöht die Version des bisherigen Halters – ein offener
  Editor darauf ist danach veraltet. Mobil abwählen ohne neuen Halter ergibt 400 `istMobil`; beim Löschen des mobilen
  Dashboards wird das erste verbleibende (Reihenfolge, Name) mobil.
- **Reihenfolge erhöht keine Version:** Sie gehört nicht zum Entwurf eines Dashboards; ein offener Editor bleibt gültig.
- **Prüfreihenfolge:** Regeln (400) vor vorhanden (404) vor Version (409); `DashboardSpeichernDto` dient auch dem POST
  (die Version wird dort ignoriert).
- **Tolerantes Lesen:** je Kachel; übersprungen wird, was sich nicht deserialisieren lässt, gegen
  `KachelRegeln.PruefenKachel` verstößt oder eine schon gelesene ID trägt. Überlappung prüft nur das Speichern. Fremdes
  Schema → alle Kacheln übersprungen; unlesbares JSON → Zähler 1 (`DashboardDefinition.Lesen`).
- **Layout-Grenzen:** 12 Spalten, Höhe 1–24, `y` ≤ 999, höchstens 40 Kacheln, Titel und Name ≤ 100 Zeichen (Name
  getrimmt, eindeutig mit Groß-/Kleinschreibung). Mindestgrößen: Zahl 2 × 2, Balken und Linie 4 × 3, Ring, Rangliste,
  Tabelle und Fertigkachel 3 × 3 (`KachelRegeln.Mindestgroessen`).
- **Kacheldaten:** 404 auch für Fertigkacheln und kaputte Kacheln; der Endpunkt legt keine Standards an. Der
  Query-Key enthält die Version des Dashboards, damit nach dem Speichern neu gerechnet wird; Cache-Regel NetworkFirst
  wie bei den Listen (`pwa/cacheRegeln.ts`).
- **Dateinamen:** `api/dashboards.ts` und `mocks/*/dashboards.ts` (Plural) stehen neben dem bestehenden
  `dashboard.ts` des festen Dashboards, das Phase 5 entfernt.
- **Nicht in Phase 2:** persönliche Dashboards, Rechte je Dashboard, Layouts je Breakpoint, Batch-Endpunkt für
  Kacheldaten, sichtbare Oberfläche.

### Abweichungen bei der Umsetzung von Phase 2

- **Standards unter Advisory-Sperre:** `DashboardsDienst.StandardsSicherstellenAsync` läuft in einer Transaktion mit
  `pg_advisory_xact_lock` und prüft danach erneut. Der Code aus Task 10 (nur Unique-Verletzung abfangen) endete bei
  gleichzeitigen ersten Aufrufen in einem Deadlock (40P01): EF fügt die beiden Zeilen in der Reihenfolge der
  zufälligen GUIDs ein, gegenläufige Reihenfolgen verklemmen sich auf den eindeutigen Indizes. Die Absicherung über
  die Unique-Verletzung bleibt.
- **`StandardDashboards`:** drei Aufrufe mit `new AuswertungKachelDto { … }` statt `new() { … }` (sonst mehrdeutig
  zwischen den Überladungen für Auswertung und Fertigkachel).
- **Migration:** dateiweiter Namespace und bereinigte Leerzeichen wie bei den älteren Migrationen; inhaltlich
  unverändert.
- **MSW-Handler `mocks/handlers/dashboards.ts`:** prüft wie das Backend in der Reihenfolge 400 → 404 → 409 (Name und
  Anzahl der Kacheln aus `kachelRegeln.dashboard`, fehlende `version` beim Löschen, fehlende `ids`, `zeitraum` und
  `jahr` der Kacheldaten); der Plan-Code hätte bei `null` im Körper 500 geliefert. Die Kombinationsregeln einzelner
  Kacheln prüft der Mock nicht.

### Entscheidungen und Abweichungen Phase 3 (MCA-0114)

- **DI-Verbrauch im „Überblick“:** Abweichend von Phase 2 („in keinem Standard-Dashboard“) steht die Fertigkachel
  `DiVerbrauch` jetzt bei (0, 17, 4, 3) im Standard-Dashboard „Überblick“, weil die Abnahme von Phase 3 sie dort
  verlangt. Bestehende, schon gespeicherte Standard-Dashboards bekommen sie nicht nachträglich.
- **Zahlstatus „Offen“ ohne Drill-down:** Der Listenfilter `zahlstatus=Offen` zeigt auch Überfälliges; die Gruppe
  „Offen“ einer Zahlstatus-Kachel ist deshalb nicht verlinkt. „Sonstige“, „Weitere“ und „Ohne …“ ebenfalls nicht.
- **Raster:** 12 Spalten als CSS-Grid, Zeilen `minmax(56px, auto)`, damit Kacheln mit dem Inhalt wachsen statt
  abzuschneiden. Unter 1024 px einspaltig in Lesereihenfolge (y, dann x).
- **Fertigkarten:** `ZuPruefenKarte`, `OffenKarte`, `SkontoKarte`, `SystemKarte`, `PreisaenderungenKarte` und
  `VorsteuerKarte` bekommen eine optionale Prop `titel` (Vorgabe: der bisherige Titel), damit der Kacheltitel gilt.
  `DashboardKarte` hat statt `className` die Prop `kompakt`.
- **Vorsteuer ohne Daten:** `vorsteuer: null` (Kleinunternehmer) zeigt den Leerzustand der Kachel statt einer leeren
  Karte.
- **Balken:** Das Vorjahr steht nur im Tooltip und in der Screenreader-Tabelle, nicht als eigener Balken. Die
  Summenbeschriftung über den Balken entfällt mobil, weil sie sich dort überlappt.
- **Unterteilungen:** höchstens 8 Reihen; die 7 größten bleiben, der Rest wird zu „Weitere“. Farben aus
  `--color-diagramm-1…8` (hell und dunkel).
- **Mock:** Zahl-Kacheln ohne Gruppierung liefern im MSW-Handler dieselben Werte wie das feste Dashboard, damit der
  Vergleich in Unit- und e2e-Tests eindeutig ist.
- **System-e2e:** `12-dashboard.spec.ts` vergleicht die Zahl-Kacheln des „Überblicks“ mit `/api/dashboard`;
  `07-stammdaten` und `11-mobil` lesen die neuen Kacheln.

### Nachbesserungen Phase 3 (MCA-0117)

- **Kompaktes Raster:** Ist der Raster-Container schmaler als 900 px (Container-Query, nicht Fensterbreite, weil die
  Seitenleiste einklappbar ist), gilt ein 6er-Raster mit automatischer Platzierung in Lesereihenfolge. Breite aus der
  gespeicherten Breite `b`: `b ≤ 3` → 2 von 6, `b 4–6` → 3 von 6, `b ≥ 7` → 6 von 6; Höhe weiter `span h`
  (`raster/layout.ts`, `kompaktSpalten`). Ab 900 px unverändert das 12er-Raster mit festen Plätzen. Beide Plätze gehen
  als CSS-Variablen an die Kachel, die Container-Query wählt.
- **Zahl-Kacheln:** Schriftgröße fließend zur Kachelbreite (`clamp(15px, 15.5cqi, 1.5rem)`); „999.999,99 €“ passt von
  1024 bis 1440 px ganz. `truncate` bleibt als letzte Sicherung mit dem vollen Wert im `title`. Namen der Rangliste
  brechen um (höchstens zwei Zeilen) statt gekürzt zu werden.
- **Screenreader-Tabellen** liegen in einer `sr-only`-Box; eine Tabelle selbst ignoriert `width: 1px` und verbreiterte
  sonst den Bildlaufbereich.
- **Links in die Belegliste:** Zeitachsen-Zeilen verlinken den Schnitt aus Abschnitt und Kachel-Zeitraum.
  `sonstige`, `ohne`, `gesamt` und `weitere` werden nie verlinkt, auch nicht bei Gruppierung `Keine`, Zahlstatus oder
  Belegart. Tag-Zeilen ergänzen die Tags des Kachel-Filters (UND). Gruppierung `Kategorie`: Kategorien mit
  Unterkategorien (aus `useKategorien`, gecacht) bleiben ohne Link, bis die Stammdaten da sind auch alle anderen;
  Gruppierung `Oberkategorie` mit Kategorie-Filter der Kachel ohne Link. Klicks ohne gültigen Zeilenindex tun nichts;
  Balken werden einzeln angeklickt (der Balken kennt seinen Index, auch bei einem Tipp ohne Überfahren), die Hand
  erscheint nur über verlinkten Balken bzw. Segmenten.
- **Zustände:** Hinweise der Engine auch im Leerzustand; Zeitachse ohne Belege zeigt den Leertext; unbekannte
  Anzeigeart und Renderfehler (Fehlergrenze je Kachel) betreffen nur die eine Kachel.
- **Ring:** negative Werte → Hinweis und Tabelle; mehr als 8 Zeilen → die 7 größten und „Weitere“ (gleiche
  Hilfsfunktion wie die Unterteilungen). Mehrfachzuordnung zeigt statt der Summe einen Hinweis.
- **Zeitraum-Umschalter** nur bei einer Auswertungs-Kachel mit Zeitraum `Dashboard`. Fertigkacheln fragen
  `/api/dashboard` mit festem Zeitraum `Jahr` ab (der Zeitraum wirkt dort nur auf die Kosten-Kennzahl, die keine
  Fertigkarte zeigt): eine Anfrage für alle, keine neue beim Umschalten.
- **Mock:** löst den Zeitraum wie `AuswertungsZeit.Aufloesen` auf (Grenzen, Bezeichnung, Stichtag = heute);
  „Kosten“ liefert bei `zeitraum=Jahr` den Jahreswert der Fixture. Die Werte bleiben die des festen Dashboards.
- **Bekannte Einschränkungen:** Betrags-Kacheln verlinken auf eine Obermenge, sobald Fremdwährungs- oder Fehler-Belege
  (ohne Brutto) existieren, weil die Belegliste nicht nach Währung filtert. Linien-Diagramme werten den Klick über
  den Tooltip-Zustand aus; ein Tipp ohne vorheriges Überfahren kann dort ohne Wirkung bleiben. Kein Tastatur-Drill-down
  je Balken (die Tabelle bzw. „Belege ansehen“ sind der Tastaturweg).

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

    [Theory]
    [InlineData(null, null, "2026-11-23")]
    [InlineData(2025, null, "2025-12-31")]
    [InlineData(2025, "2026-10-31", "2026-10-31")]
    [InlineData(null, "2026-11-30", "2026-11-23")]
    [InlineData(null, "2027-03-31", "2026-11-23")]
    public void Stichtag_mit_Bezugszeitpunkt(int? jahr, string? bezug, string erwartet) =>
        AuswertungsZeit.Stichtag(jahr, Datum(bezug), Heute).ShouldBe(DateOnly.Parse(erwartet));

    [Theory]
    [InlineData(AuswertungZeitraum.Monat, "2025-12-01", "2026-11-01", false)]
    [InlineData(AuswertungZeitraum.Quartal, "2025-12-01", "2026-11-01", false)]
    [InlineData(AuswertungZeitraum.Letzte12Monate, "2025-12-01", "2026-11-01", false)]
    [InlineData(AuswertungZeitraum.JahrBisStichtag, "2026-01-01", "2026-11-01", true)]
    [InlineData(AuswertungZeitraum.Jahr, "2026-01-01", "2026-11-01", true)]
    [InlineData(AuswertungZeitraum.Vorjahr, "2025-01-01", "2025-12-01", true)]
    public void Verlaufsmonate(AuswertungZeitraum zeitraum, string erster, string letzter, bool aufgelaufen) =>
        AuswertungsZeit.VerlaufMonate(zeitraum, AuswertungsZeit.Aufloesen(zeitraum, DashboardZeitraum.Monat, Heute), Heute)
            .ShouldBe((DateOnly.Parse(erster), DateOnly.Parse(letzter), aufgelaufen));

    [Fact]
    public void Verlauf_fehlt_ohne_Zeitbezug_und_endet_im_vergangenen_Jahr_im_Dezember()
    {
        var gesamt = AuswertungsZeit.Aufloesen(AuswertungZeitraum.Gesamt, DashboardZeitraum.Monat, Heute);
        var stichtag2025 = new DateOnly(2025, 12, 31);

        AuswertungsZeit.VerlaufMonate(AuswertungZeitraum.Gesamt, gesamt, Heute).ShouldBeNull();
        AuswertungsZeit.VerlaufMonate(
                AuswertungZeitraum.Quartal, AuswertungsZeit.Aufloesen(AuswertungZeitraum.Quartal, DashboardZeitraum.Monat, stichtag2025), stichtag2025)
            .ShouldBe((new DateOnly(2025, 1, 1), new DateOnly(2025, 12, 1), false));
        AuswertungsZeit.Wirksam(AuswertungZeitraum.Dashboard, DashboardZeitraum.Jahr).ShouldBe(AuswertungZeitraum.Jahr);
        AuswertungsZeit.Wirksam(AuswertungZeitraum.Vorjahr, DashboardZeitraum.Monat).ShouldBe(AuswertungZeitraum.Vorjahr);
    }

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

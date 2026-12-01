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

    /// <summary>Ein ausdrückliches <c>null</c> im JSON überschreibt die Vorgabewerte der Records.</summary>
    [Fact]
    public void Fehlender_Filter_und_fehlende_Listen()
    {
        Fehler(new AuswertungKachelDto { Filter = null! }).ShouldBe(["filter"]);
        Fehler(new AuswertungKachelDto { Filter = new() { Belegarten = null! } }).ShouldBe(["filter"]);
        Fehler(new AuswertungKachelDto { Filter = new() { TagIds = null! } }).ShouldBe(["filter"]);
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

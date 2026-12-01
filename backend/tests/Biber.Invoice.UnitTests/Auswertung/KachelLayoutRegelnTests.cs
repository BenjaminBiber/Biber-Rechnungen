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

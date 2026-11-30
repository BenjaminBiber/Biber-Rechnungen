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

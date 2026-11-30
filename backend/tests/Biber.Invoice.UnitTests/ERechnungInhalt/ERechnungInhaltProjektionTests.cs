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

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

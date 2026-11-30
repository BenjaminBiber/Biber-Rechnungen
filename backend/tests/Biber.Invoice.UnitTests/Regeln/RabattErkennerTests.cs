using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Regeln;

namespace Biber.Invoice.UnitTests.Regeln;

public sealed class RabattErkennerTests
{
    /// <summary>Summenblock der Lichtkontor-Rechnung LK-RE-26-1529, wie Document Intelligence ihn als Volltext liefert.</summary>
    private const string Lichtkontor =
        "Summe Positionen netto\n9.708,20 €\nabzgl. Mengenrabatt Warenwert 3 %\n-288,70 €\nNettobetrag\n9.419,50 €\n"
        + "zzgl. 19 % USt.\n1.789,71 €\nRechnungsbetrag\n11.209,21 €";

    [Fact]
    public void Rabattzeile_mit_dem_Betrag_in_der_naechsten_Zeile()
    {
        RabattErkenner.AusText(Lichtkontor, 288.70m)
            .ShouldBe(new AbZuschlag(IstZuschlag: false, 288.70m, Prozent: 3m, Grund: "Mengenrabatt Warenwert"));
    }

    [Theory]
    [InlineData("Sonderrabatt 5 % 12,50 €", "Sonderrabatt", 5.0)]
    [InlineData("abzüglich Treuenachlass: -12,50 EUR", "Treuenachlass", null)]
    [InlineData("Projekt-Rabatt 12,50", "Projekt-Rabatt", null)]
    public void Rabattzeile_mit_dem_Betrag_in_derselben_Zeile(string zeile, string grund, double? prozent)
    {
        RabattErkenner.AusText($"Zwischensumme 262,50 €\n{zeile}\nNetto 250,00 €", 12.50m)
            .ShouldBe(new AbZuschlag(IstZuschlag: false, 12.50m, Prozent: (decimal?)prozent, Grund: grund));
    }

    [Fact]
    public void Bei_einer_Rundungsdifferenz_zaehlt_der_Betrag_vom_Beleg()
    {
        RabattErkenner.AusText(Lichtkontor, 288.71m).ShouldNotBeNull().Betrag.ShouldBe(288.70m);
    }

    [Theory]
    [InlineData("abzgl. Mengenrabatt 3 %\n-300,00 €")]
    [InlineData("Versandkosten\n-288,70 €")]
    [InlineData("abzgl. 3 % Skonto\n-288,70 €")]
    [InlineData("Ihr Händlerrabatt ist in den Positionen bereits abgezogen.\nPorto -288,70 €")]
    [InlineData("")]
    public void Ohne_Rabattzeile_mit_diesem_Betrag_kein_Rabatt(string text)
    {
        RabattErkenner.AusText(text, 288.70m).ShouldBeNull();
    }
}

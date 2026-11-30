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

using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.Pruefungen.Regeln;

namespace Biber.Invoice.UnitTests.Regeln.Pruefungen;

public sealed class BefundKurztextTests
{
    [Theory]
    [InlineData(PruefungArt.Konfidenz, "Konfidenz 0,74 liegt unter der Schwelle 0,80", "Erkennung unsicher")]
    [InlineData(PruefungArt.Dublette, "Dublettenverdacht zu HP-2026-311", "Mögliche Dublette")]
    [InlineData(PruefungArt.NeuerKorrespondent, "Neuer Korrespondent", "Neuer Korrespondent")]
    [InlineData(PruefungArt.Paragraph14, "Leistungsdatum fehlt", "Leistungsdatum fehlt")]
    [InlineData(PruefungArt.Paragraph14, "Rechnungsnummer und Leistungsdatum fehlen", "2 Angaben fehlen")]
    [InlineData(PruefungArt.Pflichtfelder, "Korrespondent, Datum und Rechnungsnummer fehlen", "3 Angaben fehlen")]
    [InlineData(PruefungArt.Paragraph14, "Aufschlüsselung nach Steuersätzen fehlt", "Angabe fehlt")]
    [InlineData(PruefungArt.Kosit, "KoSIT: [BR-DE-15] Das Element „Buyer reference“ (BT-10) muss übermittelt werden.", "Käuferreferenz fehlt")]
    [InlineData(PruefungArt.Kosit, "KoSIT: E-Rechnung ungültig", "E-Rechnung ungültig")]
    [InlineData(PruefungArt.Datum, "01.12.2027 liegt in der Zukunft", "Datum in der Zukunft")]
    [InlineData(PruefungArt.Datum, "01.01.2010 ist älter als 10 Jahre", "Datum sehr alt")]
    [InlineData(PruefungArt.Bankverbindung, "Abweichende IBAN DE02 – bisher bekannt: DE89", "Neue Bankverbindung")]
    [InlineData(PruefungArt.Bankverbindung, "IBAN DE00 hat keine gültige Prüfziffer (vermutlich falsch gelesen)", "IBAN fehlerhaft")]
    [InlineData(PruefungArt.Positionssumme, "Positionen 98,00 € statt Netto 100,00 €", "Positionen ≠ Summe")]
    [InlineData(PruefungArt.NettoSteuerBrutto, "Netto + USt 118,00 € statt Brutto 119,00 €", "Beträge passen nicht")]
    [InlineData(PruefungArt.UstIdNr, "USt-IdNr. DE1 ist laut VIES nicht gültig", "USt-IdNr. ungültig")]
    public void Kurztext_je_Pruefung(PruefungArt pruefung, string detail, string erwartet) =>
        BefundKurztext.Aus(pruefung, detail).ShouldBe(erwartet);

    [Fact]
    public void Jede_Pruefung_hat_einen_eigenen_Kurztext() =>
        Enum.GetValues<PruefungArt>()
            .Select(art => BefundKurztext.Aus(art, ""))
            .ShouldNotContain("Prüfung fehlgeschlagen");
}

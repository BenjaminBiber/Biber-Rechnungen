using System.Globalization;
using System.Text.RegularExpressions;
using Biber.Invoice.Domain.Entitaeten;

namespace Biber.Invoice.Domain.Regeln;

/// <summary>
/// Prüft, ob ein PDF dieselbe Rechnung zeigt wie eine ausgelesene E-Rechnung: Rechnungsnummer, Brutto, Netto und der
/// Betrag jeder Position müssen im Text des PDFs stehen. Im Zweifel <c>false</c> – dann bleiben es zwei Belege.
/// </summary>
public static class FassungsVergleich
{
    private static readonly TimeSpan Zeitlimit = TimeSpan.FromSeconds(1);

    public static bool Gleich(Beleg eRechnung, string? pdfText)
    {
        if (string.IsNullOrWhiteSpace(pdfText)
            || eRechnung.Brutto is not { } brutto
            || eRechnung.Netto is not { } netto
            || eRechnung.Positionen.Count == 0
            || eRechnung.Positionen.Any(p => p.Gesamt is null)
            || !EnthaeltNummer(pdfText, eRechnung.Rechnungsnummer)
            || Anzahl(pdfText, brutto) == 0
            || Anzahl(pdfText, netto) == 0)
        {
            return false;
        }

        // Gleich hohe Positionen müssen auch so oft vorkommen. Rechnungen an Verbraucher nennen Positionen oft brutto.
        return AlleBetraege(eRechnung.Positionen.Select(p => p.Gesamt!.Value), pdfText)
            || AlleBetraege(eRechnung.Positionen.Select(p => p.Gesamt!.Value * (1 + ((p.Steuersatz ?? 0) / 100))), pdfText);
    }

    private static bool AlleBetraege(IEnumerable<decimal> betraege, string text) =>
        betraege
            .Select(Gerundet)
            .Where(b => b != 0) // kostenlose Positionen stehen oft ohne Betrag auf dem PDF
            .GroupBy(b => b)
            .All(g => Anzahl(text, g.Key) >= g.Count());

    /// <summary>Die Nummer als eigenes Wort; Leerzeichen, Bindestriche, Punkte und Schrägstriche dürfen abweichen.</summary>
    private static bool EnthaeltNummer(string text, string? nummer)
    {
        var zeichen = (nummer ?? "").Where(char.IsLetterOrDigit).Select(c => Regex.Escape(c.ToString())).ToList();
        return zeichen.Count > 0 && Regex.IsMatch(
            text,
            $@"(?<![\p{{L}}\d]){string.Join(@"[^\p{L}\d]{0,3}", zeichen)}(?![\p{{L}}\d])",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,
            Zeitlimit);
    }

    /// <summary>Wie oft der Betrag (ohne Vorzeichen) im Text steht, z. B. „1.234,50“, „1 234,50“, „1234.50“ oder „1,234.50“.</summary>
    private static int Anzahl(string text, decimal betrag)
    {
        var teile = Gerundet(betrag).ToString("#,##0.00", CultureInfo.InvariantCulture).Split('.');
        var ganz = teile[0].Replace(",", @"[.,'’\s]?", StringComparison.Ordinal);
        return Regex.Count(text, $@"(?<!\d)(?<!\d[.,'’]){ganz}[.,]{teile[1]}(?![.,]?\d)", RegexOptions.CultureInvariant, Zeitlimit);
    }

    private static decimal Gerundet(decimal betrag) => Math.Round(Math.Abs(betrag), 2, MidpointRounding.AwayFromZero);
}

using System.Globalization;
using System.Text.RegularExpressions;
using Biber.Invoice.Domain.Entitaeten;

namespace Biber.Invoice.Domain.Regeln;

/// <summary>
/// Findet einen Rabatt auf den ganzen Beleg im Text, wenn sein Betrag schon feststeht (z. B. Summe der Positionen − Netto):
/// eine Zeile mit „Rabatt“ oder „Nachlass“ und diesem Betrag am Zeilenende oder allein in der nächsten Zeile
/// („abzgl. Mengenrabatt Warenwert 3 %“ / „-288,70 €“). Skonto-Zeilen zählen nicht; Skonto mindert nicht das Netto.
/// </summary>
public static partial class RabattErkenner
{
    /// <summary>Rundungsspielraum zwischen erwartetem Betrag und dem Betrag auf dem Beleg.</summary>
    public const decimal Toleranz = 0.02m;

    private static readonly CultureInfo Deutsch = CultureInfo.GetCultureInfo("de-DE");

    /// <summary>
    /// Rabatt über <paramref name="betrag"/> mit dem Betrag, wie er auf dem Beleg steht; Grund ist die Zeile ohne
    /// „abzgl.“, Prozentsatz und Betrag. <c>null</c>, wenn keine Rabattzeile diesen Betrag nennt.
    /// </summary>
    public static AbZuschlag? AusText(string? text, decimal betrag)
    {
        var zeilen = (text ?? "").Split('\n', StringSplitOptions.TrimEntries);
        for (var i = 0; i < zeilen.Length; i++)
        {
            var zeile = zeilen[i];
            if (!RabattWort().IsMatch(zeile) || SkontoWort().IsMatch(zeile))
            {
                continue;
            }

            var amEnde = BetragAmEnde().Match(zeile);
            var bezeichnung = amEnde.Success ? zeile[..amEnde.Index] : zeile;
            var gefunden = amEnde.Success ? amEnde : i + 1 < zeilen.Length ? BetragAllein().Match(zeilen[i + 1]) : Match.Empty;
            if (!gefunden.Success
                || Betrag(gefunden.Groups["betrag"].Value) is not { } aufBeleg
                || Math.Abs(aufBeleg - betrag) > Toleranz)
            {
                continue;
            }

            var prozent = ProzentMuster().Match(bezeichnung);
            var grund = Leerraum().Replace(Vorwort().Replace(ProzentMuster().Replace(bezeichnung, " "), ""), " ").Trim(' ', ':', '-');
            return new AbZuschlag(
                IstZuschlag: false,
                aufBeleg,
                Prozent: prozent.Success ? Betrag(prozent.Groups["wert"].Value) : null,
                Grund: grund.Length > 0 ? grund : null);
        }

        return null;
    }

    /// <summary>Deutscher Betrag wie „288,70“ oder „1.234,56“.</summary>
    private static decimal? Betrag(string text) =>
        decimal.TryParse(text.Replace(" ", "", StringComparison.Ordinal).Replace(".", "", StringComparison.Ordinal), NumberStyles.AllowDecimalPoint, Deutsch, out var wert)
            ? wert
            : null;

    [GeneratedRegex(@"rabatt|nachlass", RegexOptions.IgnoreCase)]
    private static partial Regex RabattWort();

    [GeneratedRegex(@"skonto", RegexOptions.IgnoreCase)]
    private static partial Regex SkontoWort();

    /// <summary>Betrag am Zeilenende, mit oder ohne Minus und Währung: „-12,50 €“, „12,50 EUR“, „1.234,56“.</summary>
    [GeneratedRegex(@"(?<=\s|^)[-−–]?\s?(?<betrag>\d{1,3}(?:[. ]?\d{3})*,\d{2})(?:\s?(?:€|EUR))?\s?-?$", RegexOptions.IgnoreCase)]
    private static partial Regex BetragAmEnde();

    /// <summary>Eine Zeile, die nur einen Betrag enthält („-288,70 €“).</summary>
    [GeneratedRegex(@"^[-−–]?\s?(?<betrag>\d{1,3}(?:[. ]?\d{3})*,\d{2})(?:\s?(?:€|EUR))?\s?-?$", RegexOptions.IgnoreCase)]
    private static partial Regex BetragAllein();

    [GeneratedRegex(@"(?<!\d)(?<wert>\d{1,2}(?:,\d{1,2})?)\s?(?:%|prozent)", RegexOptions.IgnoreCase)]
    private static partial Regex ProzentMuster();

    /// <summary>„abzgl.“, „abzüglich“ oder „./.“ vor der Bezeichnung.</summary>
    [GeneratedRegex(@"^\s*(?:abzgl\.?|abzüglich|\./\.)\s*", RegexOptions.IgnoreCase)]
    private static partial Regex Vorwort();

    [GeneratedRegex(@"\s{2,}")]
    private static partial Regex Leerraum();
}

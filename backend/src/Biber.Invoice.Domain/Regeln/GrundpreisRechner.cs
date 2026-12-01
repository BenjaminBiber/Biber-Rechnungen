using System.Globalization;
using System.Text.RegularExpressions;

namespace Biber.Invoice.Domain.Regeln;

/// <summary>Grundpreis einer Position, z. B. 13,98 je „kg“.</summary>
public sealed record Grundpreis(decimal Preis, string Einheit);

/// <summary>Berechnet den Grundpreis einer Position aus Einheit, Text oder dem Umrechnungsfaktor zum Stammartikel.</summary>
public static partial class GrundpreisRechner
{
    private const string Stueck = "Stück";

    /// <summary>Basiseinheit und Faktor zur Basiseinheit je erkannter Einheit (Kurzzeichen und UN/ECE-Codes).</summary>
    private static readonly Dictionary<string, (string Basis, decimal Faktor)> Masse = new(StringComparer.OrdinalIgnoreCase)
    {
        ["kg"] = ("kg", 1m),
        ["kgm"] = ("kg", 1m),
        ["g"] = ("kg", 0.001m),
        ["grm"] = ("kg", 0.001m),
        ["l"] = ("l", 1m),
        ["ltr"] = ("l", 1m),
        ["ml"] = ("l", 0.001m),
        ["mlt"] = ("l", 0.001m),
        ["cl"] = ("l", 0.01m),
        ["m"] = ("m", 1m),
        ["mtr"] = ("m", 1m),
        ["cm"] = ("m", 0.01m),
        ["cmt"] = ("m", 0.01m),
        ["mm"] = ("m", 0.001m),
        ["mmt"] = ("m", 0.001m),
        ["kilogramm"] = ("kg", 1m),
        ["gramm"] = ("kg", 0.001m),
        ["liter"] = ("l", 1m),
        ["meter"] = ("m", 1m),
        ["lfm"] = ("m", 1m),
        ["lfdm"] = ("m", 1m),
        ["lfd m"] = ("m", 1m),
        ["lfd. m"] = ("m", 1m),
    };

    /// <summary>Zähleinheiten; ein Punkt am Ende wird vor dem Nachschlagen entfernt („Stk.“ → „stk“).</summary>
    private static readonly HashSet<string> StueckEinheiten = new(StringComparer.OrdinalIgnoreCase)
    {
        "stück", "stueck", "stü", "st", "stk", "stck", "c62", "h87", "pcs", "pc", "pce", "piece", "pieces", "ea",
    };

    /// <summary>
    /// Mit <paramref name="umrechnungFaktor"/>: <c>Einzelpreis / Faktor × Grundpreismenge</c> je Basiseinheit des Stammartikels.
    /// Sonst aus Maßeinheit der Position oder Größenangabe im Text („500 g“, „6 × 1,5 l“) je kg, l oder m;
    /// Stück-Einheiten ergeben den Einzelpreis je Stück. Ohne Einzelpreis oder erkennbare Größe <c>null</c>.
    /// </summary>
    public static Grundpreis? Berechnen(
        string text,
        decimal? menge,
        string? einheit,
        decimal? einzelpreis,
        decimal? umrechnungFaktor = null,
        decimal grundpreisMenge = 1,
        string? basiseinheit = null)
    {
        if (einzelpreis is null || menge is <= 0)
        {
            return null;
        }

        if (umrechnungFaktor is > 0 && grundpreisMenge > 0 && !string.IsNullOrWhiteSpace(basiseinheit))
        {
            return new Grundpreis(
                StammartikelRechner.Grundpreis(einzelpreis, umrechnungFaktor, grundpreisMenge)!.Value,
                StammartikelRechner.GrundpreisEinheit(grundpreisMenge, basiseinheit.Trim()));
        }

        var e = Einheit(einheit);
        if (Masse.TryGetValue(e, out var mass))
        {
            return new Grundpreis(Runden(einzelpreis.Value / mass.Faktor), mass.Basis);
        }

        // Längen im Text sind nur bei Positionen ohne Einheit ein Inhalt („Klebeband 66 m“); bei Stück, Packung &
        // Co. beschreiben sie die Abmessung („Ordner A4, 8 cm Rückenbreite“) und ergeben keinen Meterpreis.
        if (AusText(text, laengen: e.Length == 0) is { } groesse)
        {
            return new Grundpreis(Runden(einzelpreis.Value / groesse.Menge), groesse.Basis);
        }

        return StueckEinheiten.Contains(e) ? new Grundpreis(Runden(einzelpreis.Value), Stueck) : null;
    }

    /// <summary>Einheit ohne Leerraum außen und ohne Punkt am Ende („ Stk. “ → „Stk“).</summary>
    private static string Einheit(string? einheit) => (einheit ?? "").Trim().TrimEnd('.').Trim();

    /// <summary>
    /// Gesamtgröße aus dem Text in Basiseinheiten; die letzte Angabe zählt. Längen nur mit <paramref name="laengen"/>
    /// und nie als Abmessung: „62,5 x 62,5 cm“, „4x40 mm“ und „Ø 90 cm“ sind Maße, keine Meterware.
    /// </summary>
    private static (decimal Menge, string Basis)? AusText(string text, bool laengen)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return null;
        }

        foreach (var m in Groesse().Matches(text).Reverse())
        {
            var (basis, faktor) = Masse[m.Groups["einheit"].Value];
            if (basis == "m" && (!laengen || m.Groups["anzahl"].Success || Abmessung().IsMatch(text[..m.Index])))
            {
                continue;
            }

            var wert = decimal.Parse(m.Groups["wert"].Value.Replace(',', '.'), CultureInfo.InvariantCulture);
            var anzahl = m.Groups["anzahl"].Success ? decimal.Parse(m.Groups["anzahl"].Value, CultureInfo.InvariantCulture) : 1m;
            var gesamt = anzahl * wert * faktor;
            return gesamt > 0 ? (gesamt, basis) : null;
        }

        return null;
    }

    private static decimal Runden(decimal wert) => Math.Round(wert, 2, MidpointRounding.AwayFromZero);

    [GeneratedRegex(
        @"(?<![\w,.])(?:(?<anzahl>\d+)\s*[x×*]\s*)?(?<wert>\d+(?:[.,]\d+)?)\s*(?<einheit>kg|g|ml|cl|l|mm|cm|m)(?![\w/²³])",
        RegexOptions.IgnoreCase)]
    private static partial Regex Groesse();

    /// <summary>Text vor einer Länge endet auf „62,5 x“, „76 ×“ oder „Ø“: die Länge ist eine Abmessung.</summary>
    [GeneratedRegex(@"(?:\d\s*[x×*]|[Øø⌀])\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex Abmessung();
}

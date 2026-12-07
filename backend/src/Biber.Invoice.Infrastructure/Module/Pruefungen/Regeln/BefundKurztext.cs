using Biber.Invoice.Domain.Enums;

namespace Biber.Invoice.Infrastructure.Module.Pruefungen.Regeln;

/// <summary>
/// Kurzer Klartext eines fehlgeschlagenen Befunds für Listen mit wenig Platz (Dashboard „Zu prüfen“), z. B.
/// „Erkennung unsicher“. Entsteht beim Lesen aus Prüfung und Detailtext, gilt also auch für ältere Befunde; der
/// Detailtext bleibt die genaue Angabe (Tooltip, Tab „Prüfung“).
/// </summary>
public static class BefundKurztext
{
    /// <summary>Längster Detailtext, der unverändert als Kurztext taugt („Leistungsdatum fehlt“).</summary>
    private const int MaxLaenge = 28;

    public static string Aus(PruefungArt pruefung, string detail) => pruefung switch
    {
        PruefungArt.Konfidenz => "Erkennung unsicher",
        PruefungArt.Dublette => "Mögliche Dublette",
        PruefungArt.NeuerKorrespondent => "Neuer Korrespondent",
        PruefungArt.Positionssumme => "Positionen ≠ Summe",
        PruefungArt.NettoSteuerBrutto => "Beträge passen nicht",
        PruefungArt.Datum => detail.Contains("Zukunft", StringComparison.Ordinal) ? "Datum in der Zukunft" : "Datum sehr alt",
        PruefungArt.Pflichtfelder or PruefungArt.Paragraph14 => Fehlend(detail),
        PruefungArt.Kosit => Kosit(detail),
        PruefungArt.Bankverbindung => detail.Contains("Prüfziffer", StringComparison.Ordinal) ? "IBAN fehlerhaft" : "Neue Bankverbindung",
        PruefungArt.UstIdNr => "USt-IdNr. ungültig",
        _ => "Prüfung fehlgeschlagen",
    };

    /// <summary>„Leistungsdatum fehlt“ bleibt; mehrere Angaben werden gezählt.</summary>
    private static string Fehlend(string detail)
    {
        if (detail.EndsWith(" fehlt", StringComparison.Ordinal) && detail.Length <= MaxLaenge)
        {
            return detail;
        }

        if (detail.EndsWith(" fehlen", StringComparison.Ordinal))
        {
            var anzahl = detail[..^" fehlen".Length].Split([", ", " und "], StringSplitOptions.RemoveEmptyEntries).Length;
            return $"{anzahl} Angaben fehlen";
        }

        return "Angabe fehlt";
    }

    /// <summary>Die häufigste XRechnung-Regel (BR-DE-15, BT-10) mit Namen, alles andere allgemein.</summary>
    private static string Kosit(string detail) =>
        detail.Contains("BR-DE-15", StringComparison.Ordinal)
        || detail.Contains("BT-10", StringComparison.Ordinal)
        || detail.Contains("Käuferreferenz", StringComparison.Ordinal)
            ? "Käuferreferenz fehlt"
            : "E-Rechnung ungültig";
}

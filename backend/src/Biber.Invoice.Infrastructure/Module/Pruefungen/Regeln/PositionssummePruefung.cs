using Biber.Invoice.Domain.Enums;

namespace Biber.Invoice.Infrastructure.Module.Pruefungen.Regeln;

/// <summary>
/// 1. Die Summe der Positionen entspricht dem Netto, ersatzweise dem Brutto (Positionen mit Bruttopreisen). Ab- und
/// Zuschläge auf Belegebene (Rabatte, Fracht) liegen zwischen beiden und werden vor dem Vergleich mit dem Netto verrechnet.
/// </summary>
public sealed class PositionssummePruefung : IPruefung
{
    public PruefungArt Art => PruefungArt.Positionssumme;

    public string Name => "Summe der Positionen = Netto";

    public PruefBefundWert Pruefen(PruefEingabe e)
    {
        var betraege = e.Beleg.Positionen.Where(p => p.Gesamt is not null).Select(p => p.Gesamt!.Value).ToList();
        if (betraege.Count == 0)
        {
            return PruefBefundWert.NichtAnwendbar("Keine Positionen mit Betrag");
        }

        var (netto, brutto) = (e.Beleg.Netto, e.Beleg.Brutto);
        if (netto is null && brutto is null)
        {
            return PruefBefundWert.NichtAnwendbar("Weder Netto noch Brutto erfasst");
        }

        var summe = betraege.Sum();
        var abZuschlaege = e.Beleg.AbZuschlaege;
        var bereinigt = summe + abZuschlaege.Sum(a => a.Wirkung);
        // „Positionen 221,85 € − Projektrabatt 10,00 € + Fracht 5,00 €“
        var rechnung = $"Positionen {PruefFormat.Euro(summe)}"
            + string.Concat(abZuschlaege.Select(a => $" {(a.IstZuschlag ? "+" : "−")} {a.Bezeichnung} {PruefFormat.Euro(a.Betrag)}"));
        var toleranz = e.Einstellungen.SummenToleranz;
        if (netto is { } n && Math.Abs(bereinigt - n) <= toleranz)
        {
            return PruefBefundWert.Ok($"{rechnung} = Netto {PruefFormat.Euro(n)}");
        }

        if (brutto is { } b && Math.Abs(summe - b) <= toleranz)
        {
            return PruefBefundWert.Ok($"Positionen {PruefFormat.Euro(summe)} = Brutto {PruefFormat.Euro(b)}");
        }

        // Ohne Netto wird die reine Positionssumme mit dem Brutto verglichen; Ab- und Zuschläge sind netto angegeben.
        var (ist, links) = netto is not null && abZuschlaege.Count > 0
            ? (bereinigt, $"{rechnung} = {PruefFormat.Euro(bereinigt)}")
            : (summe, $"Positionen {PruefFormat.Euro(summe)}");
        var soll = netto ?? brutto!.Value;
        return PruefBefundWert.Fehler(
            $"{links} statt {PruefFormat.Euro(soll)} · "
            + $"Differenz {PruefFormat.Euro(Math.Abs(ist - soll))}, Toleranz {PruefFormat.Euro(toleranz)}");
    }
}

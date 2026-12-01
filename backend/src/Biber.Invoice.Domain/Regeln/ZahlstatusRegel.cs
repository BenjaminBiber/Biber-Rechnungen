using System.Linq.Expressions;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;

namespace Biber.Invoice.Domain.Regeln;

/// <summary>
/// Die einzige Stelle für den Zahlstatus. Bezahlt = Zahlungs-Tag, oder Lastschrift-Tag und (Modus
/// <see cref="LastschriftModus.SofortBezahlt"/> oder keine Fälligkeit oder Fälligkeit erreicht). Wird eingezogen =
/// kein Zahlungs-Tag, Lastschrift-Tag, Modus <see cref="LastschriftModus.WirdEingezogen"/>, Fälligkeit nach heute.
/// Offen = weder Zahlungs- noch Lastschrift-Tag und keine Dublette. Überfällig = offen und Fälligkeit vor heute.
/// Offen und nicht überfällig = offen und Fälligkeit fehlt oder ist heute oder später. Die Ausdrücke übersetzt EF in SQL; <see cref="Ermitteln"/> ist dieselbe Regel für Daten im Speicher.
/// </summary>
public static class ZahlstatusRegel
{
    public static Expression<Func<Beleg, bool>> Bezahlt(LastschriftModus modus, DateOnly heute)
    {
        if (modus == LastschriftModus.SofortBezahlt)
        {
            return b => b.Tags.Any(t => t.Tag!.IstZahlungsTag || t.Tag.IstLastschriftTag);
        }

        return b => b.Tags.Any(t => t.Tag!.IstZahlungsTag)
            || (b.Tags.Any(t => t.Tag!.IstLastschriftTag) && (b.Faelligkeitsdatum == null || b.Faelligkeitsdatum <= heute));
    }

    public static Expression<Func<Beleg, bool>> WirdEingezogen(LastschriftModus modus, DateOnly heute)
    {
        if (modus == LastschriftModus.SofortBezahlt)
        {
            return b => false;
        }

        return b => !b.Tags.Any(t => t.Tag!.IstZahlungsTag)
            && b.Tags.Any(t => t.Tag!.IstLastschriftTag)
            && b.Faelligkeitsdatum > heute;
    }

    public static Expression<Func<Beleg, bool>> Offen() =>
        b => b.DuplikatVonId == null && !b.Tags.Any(t => t.Tag!.IstZahlungsTag || t.Tag.IstLastschriftTag);

    public static Expression<Func<Beleg, bool>> Ueberfaellig(DateOnly heute) =>
        b => b.DuplikatVonId == null
            && !b.Tags.Any(t => t.Tag!.IstZahlungsTag || t.Tag.IstLastschriftTag)
            && b.Faelligkeitsdatum < heute;

    /// <summary>Offen und nicht überfällig – die Gruppe „Offen" einer Auswertung nach Zahlstatus.</summary>
    public static Expression<Func<Beleg, bool>> OffenNichtUeberfaellig(DateOnly heute) =>
        b => b.DuplikatVonId == null
            && !b.Tags.Any(t => t.Tag!.IstZahlungsTag || t.Tag.IstLastschriftTag)
            && (b.Faelligkeitsdatum == null || b.Faelligkeitsdatum >= heute);

    public static bool IstOffen(bool zahlungsTag, bool lastschriftTag, bool dublette) =>
        !zahlungsTag && !lastschriftTag && !dublette;

    /// <summary>Zahlstatus im Speicher; <c>null</c> für eine Dublette, die weder bezahlt ist noch eingezogen wird.</summary>
    public static Zahlstatus? Ermitteln(
        bool zahlungsTag, bool lastschriftTag, DateOnly? faellig, bool dublette, LastschriftModus modus, DateOnly heute)
    {
        if (zahlungsTag)
        {
            return Zahlstatus.Bezahlt;
        }

        if (lastschriftTag)
        {
            return modus == LastschriftModus.WirdEingezogen && faellig > heute ? Zahlstatus.WirdEingezogen : Zahlstatus.Bezahlt;
        }

        if (dublette)
        {
            return null;
        }

        return faellig < heute ? Zahlstatus.Ueberfaellig : Zahlstatus.Offen;
    }
}

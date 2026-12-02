using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Regeln;

namespace Biber.Invoice.Infrastructure.Module.Belege.Lesen;

/// <summary>
/// Fachbegriffe der Belegliste als wiederverwendbare Filter. Die Zahlstatus-Regel steht in
/// <see cref="ZahlstatusRegel"/>: offen = weder Zahlungs- noch Lastschrift-Tag, überfällig = offen und Fälligkeit vor
/// heute, Dubletten zählen weder als offen noch als überfällig. Ob ein Lastschrift-Beleg bezahlt ist oder noch
/// eingezogen wird, hängt vom <see cref="LastschriftModus"/> ab; offen und überfällig hängen nicht davon ab.
/// </summary>
public static class BelegAbfragen
{
    /// <summary>Belege, die die Liste überhaupt zeigt: fertig verarbeitet oder mit Fehler abgebrochen.</summary>
    public static IQueryable<Beleg> Grundmenge(this IQueryable<Beleg> belege) =>
        belege.Where(b => b.Status == BelegStatus.Fertig || b.Status == BelegStatus.Fehler);

    public static IQueryable<Beleg> OhneDubletten(this IQueryable<Beleg> belege) =>
        belege.Where(b => b.DuplikatVonId == null);

    public static IQueryable<Beleg> NurBezahlte(this IQueryable<Beleg> belege, LastschriftModus modus, DateOnly heute) =>
        belege.Where(ZahlstatusRegel.Bezahlt(modus, heute));

    public static IQueryable<Beleg> NurWirdEingezogen(this IQueryable<Beleg> belege, LastschriftModus modus, DateOnly heute) =>
        belege.Where(ZahlstatusRegel.WirdEingezogen(modus, heute));

    public static IQueryable<Beleg> NurOffene(this IQueryable<Beleg> belege) =>
        belege.Where(ZahlstatusRegel.Offen());

    public static IQueryable<Beleg> NurUeberfaellige(this IQueryable<Beleg> belege, DateOnly heute) =>
        belege.Where(ZahlstatusRegel.Ueberfaellig(heute));

    public static IQueryable<Beleg> NurInbox(this IQueryable<Beleg> belege) =>
        belege.Where(b => b.Tags.Any(t => t.Tag!.IstInbox));

    public static IQueryable<Beleg> NurZuPruefen(this IQueryable<Beleg> belege) =>
        belege.Where(b => b.Tags.Any(t => t.TagId == SystemIds.TagZuPruefen));

    public static IQueryable<Beleg> MitAnsicht(this IQueryable<Beleg> belege, BelegAnsicht ansicht, DateOnly heute) => ansicht switch
    {
        BelegAnsicht.Inbox => belege.NurInbox(),
        BelegAnsicht.ZuPruefen => belege.NurZuPruefen(),
        BelegAnsicht.Offen => belege.NurOffene(),
        BelegAnsicht.Ueberfaellig => belege.NurUeberfaellige(heute),
        _ => belege,
    };

    public static IQueryable<Beleg> MitZahlstatus(
        this IQueryable<Beleg> belege, Zahlstatus? status, LastschriftModus modus, DateOnly heute) => status switch
        {
            Zahlstatus.Offen => belege.NurOffene(),
            Zahlstatus.Bezahlt => belege.NurBezahlte(modus, heute),
            Zahlstatus.Ueberfaellig => belege.NurUeberfaellige(heute),
            Zahlstatus.WirdEingezogen => belege.NurWirdEingezogen(modus, heute),
            _ => belege,
        };

    /// <summary><c>null</c> = beide Richtungen.</summary>
    public static IQueryable<Beleg> MitRichtung(this IQueryable<Beleg> belege, Richtung? richtung) =>
        richtung is { } wert ? belege.Where(b => b.Richtung == wert) : belege;

    /// <summary>Leer = alle Belegarten.</summary>
    public static IQueryable<Beleg> MitBelegarten(this IQueryable<Beleg> belege, IReadOnlyCollection<Belegart> belegarten) =>
        belegarten.Count == 0 ? belege : belege.Where(b => belegarten.Contains(b.Belegart));

    /// <summary>Tags: der Beleg trägt alle; Korrespondenten: einer davon; Kategorien: eine davon, Oberkategorien samt Unterkategorien.</summary>
    public static IQueryable<Beleg> MitStammdatenFilter(
        this IQueryable<Beleg> belege,
        IReadOnlyCollection<Guid> tagIds,
        IReadOnlyCollection<Guid> korrespondentIds,
        IReadOnlyCollection<Guid> kategorieIds)
    {
        foreach (var tagId in tagIds.Distinct())
        {
            belege = belege.Where(b => b.Tags.Any(t => t.TagId == tagId));
        }

        if (korrespondentIds.Count > 0)
        {
            belege = belege.Where(b => b.KorrespondentId != null && korrespondentIds.Contains(b.KorrespondentId.Value));
        }

        if (kategorieIds.Count > 0)
        {
            // Eine Oberkategorie schließt ihre Unterkategorien ein.
            belege = belege.Where(b => b.KategorieId != null
                && (kategorieIds.Contains(b.KategorieId.Value)
                    || (b.Kategorie!.ElternId != null && kategorieIds.Contains(b.Kategorie.ElternId.Value))));
        }

        return belege;
    }
}

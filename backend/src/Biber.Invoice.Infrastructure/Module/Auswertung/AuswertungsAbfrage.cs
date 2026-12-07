using System.Linq.Expressions;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Contracts.Dto;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Contracts.Dto.Einstellungen;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Regeln;
using Biber.Invoice.Infrastructure.Module.Belege.Lesen;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>
/// Abfrage-Engine der Auswertungs-Kacheln. Grundmenge sind fertige Belege ohne Dubletten; Zeitbasis ist das
/// Rechnungsdatum, Gutschriften zählen negativ. Die Belege werden in SQL je Dimension summiert, alles Weitere
/// (Zeilen, Unterteilung, Limit, Vorjahr) geschieht im Speicher.
/// </summary>
public sealed class AuswertungsAbfrage(BiberDbContext db, IEinstellungen einstellungen, TimeProvider zeit) : IAuswertungsAbfrage
{
    public const string SchluesselOhne = "ohne";
    public const string SchluesselSonstige = "sonstige";
    public const string SchluesselGesamt = "gesamt";

    private const string OhneTag = "Ohne Tag";

    private static readonly Gruppe OhneKategorie =
        new(SchluesselOhne, AuswertungsDienst.OhneKategorie, null, AuswertungsDienst.OhneKategorieFarbe, null);

    public async Task<AuswertungErgebnisDto> AbfragenAsync(AuswertungAbfrageDto abfrage, CancellationToken ct)
    {
        var kachel = abfrage.Kachel;
        var fehler = KachelRegeln.Pruefen(kachel);
        if (fehler.Count > 0)
        {
            throw new ArgumentException(
                string.Join(" ", fehler.Select(f => $"{f.Key}: {string.Join(" ", f.Value)}")), nameof(abfrage));
        }

        var allgemein = await einstellungen.LesenAsync<AllgemeinEinstellungen>(ct);
        var heute = AuswertungsZeit.Heute(zeit, allgemein.Zeitzone);
        var modus = allgemein.LastschriftModus;
        var stichtag = AuswertungsZeit.Stichtag(abfrage.Jahr is > 0 ? abfrage.Jahr.Value : null, abfrage.Stichtag, heute);
        var zeitraum = AuswertungsZeit.Aufloesen(kachel.Zeitraum, abfrage.Zeitraum, stichtag);
        var zeitbezug = zeitraum.Von != null || KachelRegeln.IstZeitachse(kachel.Gruppierung);
        var belege = Grundmenge(kachel, zeitbezug, heute, modus);

        var aktuell = await LadenAsync(ImBereich(belege, zeitraum.Von, zeitraum.Bis), kachel, heute, modus, ct);
        var vorjahr = kachel.VergleichVorjahr
            ? await LadenAsync(ImBereich(belege, zeitraum.VergleichVon, zeitraum.VergleichBis), kachel, heute, modus, ct)
            : null;
        var stammdaten = await StammdatenAsync(kachel, [.. aktuell.Zeilen, .. vorjahr?.Zeilen ?? []], ct);

        var summe = Wert(kachel.Kennzahl, aktuell.Gesamt);
        decimal? summeVorjahr = vorjahr is null ? null : Wert(kachel.Kennzahl, vorjahr.Gesamt);
        decimal? aenderung = summeVorjahr is not { } basis || basis == 0
            ? null
            : Math.Round((summe - basis) / Math.Abs(basis) * 100, 1, MidpointRounding.AwayFromZero);

        return new AuswertungErgebnisDto(
            new AuswertungsZeitraumDto(
                zeitraum.Von, zeitraum.Bis, zeitraum.Bezeichnung, kachel.VergleichVorjahr ? zeitraum.Vergleichsbezeichnung : null),
            Zeilen(kachel, zeitraum, stammdaten, aktuell.Zeilen, vorjahr?.Zeilen),
            summe,
            summeVorjahr,
            aenderung,
            aktuell.Gesamt.Sum(s => s.Anzahl),
            Mehrfachzuordnung: kachel.Gruppierung == AuswertungGruppierung.Tag,
            await HinweiseAsync(kachel.Filter, ct),
            kachel.Anzeige == AuswertungAnzeige.Zahl
                ? await VerlaufAsync(belege, kachel, AuswertungsZeit.Wirksam(kachel.Zeitraum, abfrage.Zeitraum), zeitraum, stichtag, heute, modus, ct)
                : null);
    }

    /// <summary>
    /// Verlaufskurve einer Zahl-Kachel: dieselbe Grundmenge je Monat (siehe <see cref="AuswertungsZeit.VerlaufMonate"/>);
    /// aufgelaufen enthält jeder Punkt alle Monate ab dem ersten. Ohne Zeitbezug („Gesamt“) <c>null</c>.
    /// </summary>
    private static async Task<AuswertungVerlaufDto?> VerlaufAsync(
        IQueryable<Beleg> belege,
        AuswertungKachelDto kachel,
        AuswertungZeitraum wirksam,
        AufgeloesterZeitraum zeitraum,
        DateOnly stichtag,
        DateOnly heute,
        LastschriftModus modus,
        CancellationToken ct)
    {
        if (AuswertungsZeit.VerlaufMonate(wirksam, zeitraum, stichtag) is not { } bereich)
        {
            return null;
        }

        var (erster, letzter, aufgelaufen) = bereich;
        var bis = letzter.AddMonths(1).AddDays(-1);
        var summen = (await LadenAsync(ImBereich(belege, erster, bis), kachel, heute, modus, ct)).Gesamt;
        var punkte = new List<AuswertungVerlaufPunktDto>();
        for (var monat = erster; monat <= letzter; monat = monat.AddMonths(1))
        {
            var m = monat;
            var imMonat = summen.Where(s => aufgelaufen
                ? new DateOnly(s.Jahr, s.Monat, 1) <= m
                : s.Jahr == m.Year && s.Monat == m.Month).ToList();
            punkte.Add(new AuswertungVerlaufPunktDto(AuswertungsZeit.MonatSchluessel(m.Year, m.Month), Wert(kachel.Kennzahl, imMonat)));
        }

        return new AuswertungVerlaufDto(aufgelaufen, [.. punkte]);
    }

    private IQueryable<Beleg> Grundmenge(AuswertungKachelDto kachel, bool zeitbezug, DateOnly heute, LastschriftModus modus)
    {
        var filter = kachel.Filter;
        var belege = db.Belege.AsNoTracking()
            .Where(b => b.Status == BelegStatus.Fertig && b.DuplikatVonId == null)
            .MitRichtung(filter.Richtung)
            .MitBelegarten(filter.Belegarten)
            .MitAnsicht(filter.Ansicht, heute)
            .MitZahlstatus(filter.Zahlstatus, modus, heute)
            .MitStammdatenFilter(filter.TagIds, filter.KorrespondentIds, filter.KategorieIds);
        if (KachelRegeln.IstBetrag(kachel.Kennzahl) || (kachel.Nebenkennzahl is { } neben && KachelRegeln.IstBetrag(neben)))
        {
            belege = belege.Where(b => b.Waehrung == "EUR" && b.Brutto != null);
        }

        return zeitbezug ? belege.Where(b => b.Rechnungsdatum != null) : belege;
    }

    /// <summary>Ohne Grenzen (Zeitraum „Gesamt") bleibt die Menge ungefiltert.</summary>
    private static IQueryable<Beleg> ImBereich(IQueryable<Beleg> belege, DateOnly? von, DateOnly? bis) =>
        von is { } anfang && bis is { } ende
            ? belege.Where(b => b.Rechnungsdatum >= anfang && b.Rechnungsdatum <= ende)
            : belege;

    /// <summary>
    /// Summen eines Bereichs. Nach Tag gruppiert zählt ein Beleg je Tag; die Gesamtwerte kommen dann aus einer
    /// Abfrage ohne Tag-Dimension. Mit Zahlstatus als Dimension läuft die Abfrage je Status einmal.
    /// </summary>
    private static async Task<Bestand> LadenAsync(
        IQueryable<Beleg> belege, AuswertungKachelDto kachel, DateOnly heute, LastschriftModus modus, CancellationToken ct)
    {
        if (kachel.Gruppierung == AuswertungGruppierung.Tag)
        {
            var mitTag = await SummierenAsync(TagZellen(belege), null, ct);
            var ohneTag = await SummierenAsync(AlsZellen(belege.Where(b => !b.Tags.Any())), null, ct);
            return new Bestand([.. mitTag, .. ohneTag], await SummierenAsync(AlsZellen(belege), null, ct));
        }

        if (kachel.Gruppierung == AuswertungGruppierung.Zahlstatus || kachel.Unterteilung == AuswertungGruppierung.Zahlstatus)
        {
            var summen = new List<Summe>();
            foreach (var (status, regel) in Zahlstatusregeln(modus, heute))
            {
                summen.AddRange(await SummierenAsync(AlsZellen(belege.Where(regel)), status, ct));
            }

            return new Bestand(summen, summen);
        }

        var alle = await SummierenAsync(AlsZellen(belege), null, ct);
        return new Bestand(alle, alle);
    }

    /// <summary>Die vier Zahlstatus schließen einander aus; Dubletten sind schon in der Grundmenge entfernt.</summary>
    private static IEnumerable<(Zahlstatus Status, Expression<Func<Beleg, bool>> Regel)> Zahlstatusregeln(
        LastschriftModus modus, DateOnly heute) =>
    [
        (Zahlstatus.Bezahlt, ZahlstatusRegel.Bezahlt(modus, heute)),
        (Zahlstatus.WirdEingezogen, ZahlstatusRegel.WirdEingezogen(modus, heute)),
        (Zahlstatus.Offen, ZahlstatusRegel.OffenNichtUeberfaellig(heute)),
        (Zahlstatus.Ueberfaellig, ZahlstatusRegel.Ueberfaellig(heute)),
    ];

    private static IQueryable<Zelle> AlsZellen(IQueryable<Beleg> belege) =>
        belege.Select(b => new Zelle
        {
            Jahr = b.Rechnungsdatum == null ? 0 : b.Rechnungsdatum.Value.Year,
            Monat = b.Rechnungsdatum == null ? 0 : b.Rechnungsdatum.Value.Month,
            KategorieId = b.KategorieId,
            ElternId = b.Kategorie!.ElternId,
            KorrespondentId = b.KorrespondentId,
            TagId = null,
            Belegart = b.Belegart,
            Brutto = b.Belegart == Belegart.Gutschrift ? -Math.Abs(b.Brutto ?? 0) : b.Brutto ?? 0,
            Netto = b.Belegart == Belegart.Gutschrift ? -Math.Abs(b.Netto ?? 0) : b.Netto ?? 0,
            Steuer = b.Belegart == Belegart.Gutschrift ? -Math.Abs(b.Steuer ?? 0) : b.Steuer ?? 0,
        });

    /// <summary>Eine Zelle je Beleg und Tag; Belege ohne Tag fehlen hier.</summary>
    private static IQueryable<Zelle> TagZellen(IQueryable<Beleg> belege) =>
        belege.SelectMany(b => b.Tags, (b, t) => new Zelle
        {
            Jahr = b.Rechnungsdatum == null ? 0 : b.Rechnungsdatum.Value.Year,
            Monat = b.Rechnungsdatum == null ? 0 : b.Rechnungsdatum.Value.Month,
            KategorieId = b.KategorieId,
            ElternId = b.Kategorie!.ElternId,
            KorrespondentId = b.KorrespondentId,
            TagId = t.TagId,
            Belegart = b.Belegart,
            Brutto = b.Belegart == Belegart.Gutschrift ? -Math.Abs(b.Brutto ?? 0) : b.Brutto ?? 0,
            Netto = b.Belegart == Belegart.Gutschrift ? -Math.Abs(b.Netto ?? 0) : b.Netto ?? 0,
            Steuer = b.Belegart == Belegart.Gutschrift ? -Math.Abs(b.Steuer ?? 0) : b.Steuer ?? 0,
        });

    private static async Task<List<Summe>> SummierenAsync(IQueryable<Zelle> zellen, Zahlstatus? status, CancellationToken ct)
    {
        var gruppen = await zellen
            .GroupBy(z => new { z.Jahr, z.Monat, z.KategorieId, z.ElternId, z.KorrespondentId, z.TagId, z.Belegart })
            .Select(g => new
            {
                g.Key,
                Brutto = g.Sum(z => z.Brutto),
                Netto = g.Sum(z => z.Netto),
                Steuer = g.Sum(z => z.Steuer),
                Anzahl = g.Count(),
            })
            .ToListAsync(ct);
        return [.. gruppen.Select(g => new Summe(
            g.Key.Jahr, g.Key.Monat, g.Key.KategorieId, g.Key.ElternId, g.Key.KorrespondentId, g.Key.TagId, g.Key.Belegart,
            status, g.Brutto, g.Netto, g.Steuer, g.Anzahl))];
    }

    /// <summary>Lädt die Stammsätze der Dimensionen, die die Kachel braucht – je Dimension eine Abfrage.</summary>
    private async Task<Stammdaten> StammdatenAsync(AuswertungKachelDto kachel, List<Summe> summen, CancellationToken ct)
    {
        AuswertungGruppierung[] dimensionen = kachel.Unterteilung is { } unterteilung
            ? [kachel.Gruppierung, unterteilung]
            : [kachel.Gruppierung];

        var kategorien = dimensionen.Any(d => d is AuswertungGruppierung.Kategorie or AuswertungGruppierung.Oberkategorie)
            ? await db.Kategorien.AsNoTracking().Include(k => k.Eltern).ToDictionaryAsync(k => k.Id, ct)
            : new Dictionary<Guid, Kategorie>();

        var korrespondentIds = summen.Where(s => s.KorrespondentId != null).Select(s => s.KorrespondentId!.Value).Distinct().ToList();
        var korrespondenten = dimensionen.Contains(AuswertungGruppierung.Korrespondent) && korrespondentIds.Count > 0
            ? await db.Korrespondenten.AsNoTracking().Where(k => korrespondentIds.Contains(k.Id)).ToDictionaryAsync(k => k.Id, ct)
            : new Dictionary<Guid, Korrespondent>();

        var tagIds = summen.Where(s => s.TagId != null).Select(s => s.TagId!.Value).Distinct().ToList();
        var tags = dimensionen.Contains(AuswertungGruppierung.Tag) && tagIds.Count > 0
            ? await db.Tags.AsNoTracking().Where(t => tagIds.Contains(t.Id)).ToDictionaryAsync(t => t.Id, ct)
            : new Dictionary<Guid, Tag>();

        return new Stammdaten(kategorien, korrespondenten, tags);
    }

    private async Task<string[]> HinweiseAsync(AuswertungFilterDto filter, CancellationToken ct)
    {
        var hinweise = new List<string>();
        if (await FehltEineAsync(db.Kategorien.Select(k => k.Id), filter.KategorieIds, ct))
        {
            hinweise.Add("Eine gefilterte Kategorie gibt es nicht mehr.");
        }

        if (await FehltEineAsync(db.Korrespondenten.Select(k => k.Id), filter.KorrespondentIds, ct))
        {
            hinweise.Add("Einen gefilterten Korrespondenten gibt es nicht mehr.");
        }

        if (await FehltEineAsync(db.Tags.Select(t => t.Id), filter.TagIds, ct))
        {
            hinweise.Add("Einen gefilterten Tag gibt es nicht mehr.");
        }

        return [.. hinweise];
    }

    private static async Task<bool> FehltEineAsync(IQueryable<Guid> vorhandene, Guid[] gefiltert, CancellationToken ct)
    {
        if (gefiltert.Length == 0)
        {
            return false;
        }

        var ids = gefiltert.Distinct().ToList();
        return await vorhandene.CountAsync(id => ids.Contains(id), ct) < ids.Count;
    }

    private static decimal Wert(AuswertungKennzahl kennzahl, IReadOnlyCollection<Summe> summen)
    {
        var anzahl = summen.Sum(s => s.Anzahl);
        return kennzahl switch
        {
            AuswertungKennzahl.Netto => summen.Sum(s => s.Netto),
            AuswertungKennzahl.Steuer => summen.Sum(s => s.Steuer),
            AuswertungKennzahl.Anzahl => anzahl,
            AuswertungKennzahl.DurchschnittBrutto =>
                anzahl == 0 ? 0 : Math.Round(summen.Sum(s => s.Brutto) / anzahl, 2, MidpointRounding.AwayFromZero),
            _ => summen.Sum(s => s.Brutto),
        };
    }

    private static AuswertungZeileDto[] Zeilen(
        AuswertungKachelDto kachel, AufgeloesterZeitraum zeitraum, Stammdaten stammdaten, List<Summe> aktuell, List<Summe>? vorjahr)
    {
        var gruppierung = kachel.Gruppierung;
        Func<Summe, Gruppe>? teil = kachel.Unterteilung is { } unterteilung
            ? s => Zuordnen(unterteilung, s, stammdaten, 0)
            : null;

        if (gruppierung == AuswertungGruppierung.Keine)
        {
            return [Zeile(kachel, new Gruppe(SchluesselGesamt, "Gesamt", null, null, null), aktuell, vorjahr, teil)];
        }

        // Der Vorjahresbereich liegt ein Jahr früher; seine Zeitabschnitte gehören zum Abschnitt ein Jahr später.
        var jeGruppe = aktuell.ToLookup(s => Zuordnen(gruppierung, s, stammdaten, 0).Schluessel, StringComparer.Ordinal);
        var vorjahrJeGruppe = vorjahr?.ToLookup(s => Zuordnen(gruppierung, s, stammdaten, 1).Schluessel, StringComparer.Ordinal);
        List<Summe>? Vorjahr(string schluessel) => vorjahrJeGruppe is null ? null : [.. vorjahrJeGruppe[schluessel]];

        if (KachelRegeln.IstZeitachse(gruppierung))
        {
            return [.. Abschnitte(gruppierung, zeitraum, aktuell).Select(abschnitt => Zeile(
                kachel, abschnitt, [.. jeGruppe[abschnitt.Schluessel]], Vorjahr(abschnitt.Schluessel), teil))];
        }

        // Gruppen entstehen nur aus Belegen des aktuellen Bereichs.
        var gruppen = aktuell
            .Select(s => Zuordnen(gruppierung, s, stammdaten, 0))
            .DistinctBy(g => g.Schluessel, StringComparer.Ordinal)
            .Where(g => !kachel.LeereGruppeAusblenden || g.Schluessel != SchluesselOhne)
            .Select(g => (Gruppe: g, Zeile: Zeile(kachel, g, [.. jeGruppe[g.Schluessel]], Vorjahr(g.Schluessel), teil)))
            .OrderByDescending(z => z.Zeile.Wert)
            .ThenBy(z => z.Zeile.Bezeichnung, StringComparer.Ordinal)
            .ToList();

        if (kachel.Limit is not { } limit || gruppen.Count <= limit)
        {
            return [.. gruppen.Select(g => g.Zeile)];
        }

        var rest = gruppen.Skip(limit).Select(g => g.Gruppe.Schluessel).ToList();
        var sonstige = Zeile(
            kachel,
            new Gruppe(SchluesselSonstige, "Sonstige", null, null, null),
            [.. rest.SelectMany(schluessel => jeGruppe[schluessel])],
            vorjahrJeGruppe is null ? null : [.. rest.SelectMany(schluessel => vorjahrJeGruppe[schluessel])],
            teil);
        return [.. gruppen.Take(limit).Select(g => g.Zeile), sonstige];
    }

    private static AuswertungZeileDto Zeile(
        AuswertungKachelDto kachel, Gruppe gruppe, List<Summe> summen, List<Summe>? vorjahr, Func<Summe, Gruppe>? teil) =>
        new(
            gruppe.Schluessel,
            gruppe.Bezeichnung,
            gruppe.Id,
            gruppe.Farbe,
            gruppe.Logo,
            Wert(kachel.Kennzahl, summen),
            kachel.Nebenkennzahl is { } neben ? Wert(neben, summen) : null,
            vorjahr is null ? null : Wert(kachel.Kennzahl, vorjahr),
            summen.Sum(s => s.Anzahl),
            Teile(kachel.Kennzahl, summen, teil));

    /// <summary>Anteile nach der Unterteilung, größter Wert zuerst; ohne Unterteilung oder ohne Belege leer.</summary>
    private static AuswertungTeilDto[] Teile(AuswertungKennzahl kennzahl, List<Summe> summen, Func<Summe, Gruppe>? teil)
    {
        if (teil is null || summen.Count == 0)
        {
            return [];
        }

        return
        [
            .. summen
                .GroupBy(s => teil(s).Schluessel, StringComparer.Ordinal)
                .Select(g =>
                {
                    var gruppe = teil(g.First());
                    return new AuswertungTeilDto(gruppe.Schluessel, gruppe.Bezeichnung, gruppe.Id, gruppe.Farbe, Wert(kennzahl, [.. g]));
                })
                .OrderByDescending(t => t.Wert)
                .ThenBy(t => t.Bezeichnung, StringComparer.Ordinal),
        ];
    }

    /// <summary>Gruppe einer Summe in einer Dimension. <paramref name="jahresversatz"/> verschiebt Zeitabschnitte.</summary>
    private static Gruppe Zuordnen(AuswertungGruppierung dimension, Summe summe, Stammdaten stammdaten, int jahresversatz)
    {
        switch (dimension)
        {
            case AuswertungGruppierung.Monat:
            case AuswertungGruppierung.Quartal:
            case AuswertungGruppierung.Jahr:
                return ZeitGruppe(dimension, summe.Jahr + jahresversatz, summe.Monat);

            case AuswertungGruppierung.Kategorie:
                return summe.KategorieId is { } kategorieId && stammdaten.Kategorien.TryGetValue(kategorieId, out var kategorie)
                    ? new Gruppe(kategorie.Id.ToString(), kategorie.VollerName, kategorie.Id, kategorie.Farbe, null)
                    : OhneKategorie;

            case AuswertungGruppierung.Oberkategorie:
                return (summe.ElternId ?? summe.KategorieId) is { } oberId && stammdaten.Kategorien.TryGetValue(oberId, out var ober)
                    ? new Gruppe(ober.Id.ToString(), ober.Name, ober.Id, ober.Farbe, null)
                    : OhneKategorie;

            case AuswertungGruppierung.Korrespondent:
                return summe.KorrespondentId is { } korrespondentId
                    && stammdaten.Korrespondenten.TryGetValue(korrespondentId, out var korrespondent)
                    ? new Gruppe(korrespondent.Id.ToString(), korrespondent.Name, korrespondent.Id, null, AuswertungsDienst.Logo(korrespondent))
                    : new Gruppe(SchluesselOhne, AuswertungsDienst.OhneKorrespondent, null, null, null);

            case AuswertungGruppierung.Tag:
                return summe.TagId is { } tagId && stammdaten.Tags.TryGetValue(tagId, out var tag)
                    ? new Gruppe(tag.Id.ToString(), tag.Name, tag.Id, null, null)
                    : new Gruppe(SchluesselOhne, OhneTag, null, null, null);

            case AuswertungGruppierung.Zahlstatus:
                {
                    var status = summe.Zahlstatus ?? throw new InvalidOperationException("Die Summe trägt keinen Zahlstatus.");
                    return new Gruppe(status.ToString(), ZahlstatusName(status), null, null, null);
                }

            case AuswertungGruppierung.Belegart:
                return new Gruppe(summe.Belegart.ToString(), summe.Belegart.ToString(), null, null, null);

            default:
                return new Gruppe(SchluesselGesamt, "Gesamt", null, null, null);
        }
    }

    private static string ZahlstatusName(Zahlstatus status) => status switch
    {
        Zahlstatus.Bezahlt => "Bezahlt",
        Zahlstatus.Ueberfaellig => "Überfällig",
        Zahlstatus.WirdEingezogen => "Wird eingezogen",
        _ => "Offen",
    };

    /// <summary>
    /// Lückenlose Zeitabschnitte von <c>Von</c> bis <c>Bis</c>; bei „Gesamt" vom ersten bis zum letzten Abschnitt mit
    /// Belegen (keine Belege = keine Abschnitte).
    /// </summary>
    private static IEnumerable<Gruppe> Abschnitte(AuswertungGruppierung gruppierung, AufgeloesterZeitraum zeitraum, List<Summe> summen)
    {
        DateOnly erster, letzter;
        if (zeitraum.Von is { } von && zeitraum.Bis is { } bis)
        {
            (erster, letzter) = (von, bis);
        }
        else if (summen.Count > 0)
        {
            var monate = summen.Select(s => new DateOnly(s.Jahr, s.Monat, 1)).ToList();
            (erster, letzter) = (monate.Min(), monate.Max());
        }
        else
        {
            yield break;
        }

        var gesehen = new HashSet<string>(StringComparer.Ordinal);
        for (var monat = new DateOnly(erster.Year, erster.Month, 1); monat <= letzter; monat = monat.AddMonths(1))
        {
            var abschnitt = ZeitGruppe(gruppierung, monat.Year, monat.Month);
            if (gesehen.Add(abschnitt.Schluessel))
            {
                yield return abschnitt;
            }
        }
    }

    private static Gruppe ZeitGruppe(AuswertungGruppierung gruppierung, int jahr, int monat) => gruppierung switch
    {
        AuswertungGruppierung.Monat =>
            new(AuswertungsZeit.MonatSchluessel(jahr, monat), AuswertungsZeit.MonatName(jahr, monat), null, null, null),
        AuswertungGruppierung.Quartal =>
            new(AuswertungsZeit.QuartalSchluessel(jahr, monat), $"Q{(monat - 1) / 3 + 1} {jahr}", null, null, null),
        _ => new($"{jahr:D4}", $"{jahr}", null, null, null),
    };

    /// <summary>Eine Zeile oder ein Teil: Schlüssel und Anzeige einer Gruppe.</summary>
    private sealed record Gruppe(string Schluessel, string Bezeichnung, Guid? Id, string? Farbe, LogoDto? Logo);

    /// <summary><see cref="Zeilen"/> trägt die Dimensionen der Zeilen, <see cref="Gesamt"/> zählt jeden Beleg einmal.</summary>
    private sealed record Bestand(List<Summe> Zeilen, List<Summe> Gesamt);

    private sealed record Stammdaten(
        Dictionary<Guid, Kategorie> Kategorien, Dictionary<Guid, Korrespondent> Korrespondenten, Dictionary<Guid, Tag> Tags);

    private sealed class Zelle
    {
        public int Jahr { get; init; }
        public int Monat { get; init; }
        public Guid? KategorieId { get; init; }
        public Guid? ElternId { get; init; }
        public Guid? KorrespondentId { get; init; }
        public Guid? TagId { get; init; }
        public Belegart Belegart { get; init; }
        public decimal Brutto { get; init; }
        public decimal Netto { get; init; }
        public decimal Steuer { get; init; }
    }

    private sealed record Summe(
        int Jahr, int Monat, Guid? KategorieId, Guid? ElternId, Guid? KorrespondentId, Guid? TagId, Belegart Belegart,
        Zahlstatus? Zahlstatus, decimal Brutto, decimal Netto, decimal Steuer, int Anzahl);
}

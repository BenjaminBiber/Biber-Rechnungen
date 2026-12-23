using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Domain.Regeln;
using Biber.Invoice.Infrastructure.Module.Aufbewahrung;
using Biber.Invoice.Infrastructure.Module.Vorschau;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Biber.Invoice.Infrastructure.Module.Zusammenfuehren;

/// <summary>
/// Findet zu einem PDF aus einer Mail die E-Rechnung (XML) derselben Mail und hängt es ihr als
/// <see cref="DateiRolle.PdfFassung"/> an, wenn beide übereinstimmen (<see cref="FassungsVergleich"/>). Die XML bleibt das
/// maßgebliche Original, der vorläufige Beleg des PDFs entfällt.
/// </summary>
public sealed class FassungsZusammenfuehrer(
    BiberDbContext db,
    IAblageSchreiber ablage,
    IStagingSpeicher staging,
    VorschauErzeuger vorschau,
    IAufbewahrungsFreigabe freigabe,
    TimeProvider zeit,
    ILogger<FassungsZusammenfuehrer> log)
{
    public const string Ergebnis = "Mit der E-Rechnung derselben Mail zu einem Beleg zusammengeführt";

    /// <summary>So lange wartet ein PDF höchstens; die Versuche einer E-Rechnung enden nach etwa einer Stunde.</summary>
    private static readonly TimeSpan HoechsteWartezeit = TimeSpan.FromHours(2);

    public static bool Gilt(VerarbeitungsKontext kontext) =>
        !kontext.IstWiederholung
        && kontext.Vorgang is { Quelle: ImportQuelle.Mail, MailMessageId: not null }
        && kontext.Format is ErkanntesFormat.Pdf or ErkanntesFormat.ZugferdPdf;

    public Task<bool> ERechnungInArbeitAsync(VerarbeitungsKontext kontext, CancellationToken ct)
    {
        var fruehestens = zeit.GetUtcNow() - HoechsteWartezeit;
        return XmlVorgaenge(kontext).AnyAsync(
            v => (v.Status == ImportStatus.Angenommen || v.Status == ImportStatus.InVerarbeitung || v.Status == ImportStatus.Wartet)
                && v.ErstelltAm > fruehestens,
            ct);
    }

    public async Task<SchrittErgebnis> VersuchenAsync(VerarbeitungsKontext kontext, Func<string?> pdfText, CancellationToken ct)
    {
        var xmlVorgaenge = XmlVorgaenge(kontext);
        var kandidaten = await db.Belege
            .Include(b => b.Positionen)
            .Include(b => b.Dateien)
            .Where(b => xmlVorgaenge.Any(v => v.BelegId == b.Id && v.Status == ImportStatus.Fertig)
                && (b.ExtraktionsQuelle == ExtraktionsQuelle.XRechnung || b.ExtraktionsQuelle == ExtraktionsQuelle.ZUGFeRD)
                && b.Dateien.Any(d => d.Rolle == DateiRolle.Original))
            .OrderBy(b => b.ErstelltAm)
            .ThenBy(b => b.Id)
            .AsSplitQuery()
            .ToListAsync(ct);
        if (kandidaten.Count == 0)
        {
            return SchrittErgebnis.Weiter;
        }

        var text = pdfText();
        if (kandidaten.FirstOrDefault(b => FassungsVergleich.Gleich(b, text)) is not { } eRechnung)
        {
            log.LogInformation("PDF von Import {Vorgang} passt zu keiner E-Rechnung derselben Mail", kontext.Vorgang.Id);
            return SchrittErgebnis.Weiter;
        }

        await AnhaengenAsync(kontext, eRechnung, ct);
        return SchrittErgebnis.Beendet(ImportStatus.Fertig, Ergebnis);
    }

    private IQueryable<ImportVorgang> XmlVorgaenge(VerarbeitungsKontext kontext)
    {
        var id = kontext.Vorgang.Id;
        var mail = kontext.Vorgang.MailMessageId;
        return db.ImportVorgaenge.Where(v => v.Id != id
            && v.Quelle == ImportQuelle.Mail
            && v.MailMessageId == mail
            && v.Dateiname.ToLower().EndsWith(".xml"));
    }

    private async Task AnhaengenAsync(VerarbeitungsKontext kontext, Beleg eRechnung, CancellationToken ct)
    {
        var (vorgang, vorlaeufig) = (kontext.Vorgang, kontext.Beleg);
        BelegDatei datei;
        await using (var inhalt = staging.Oeffnen(kontext.DateiPfad))
        {
            datei = await ablage.AblegenAsync(eRechnung, inhalt, DateiRolle.PdfFassung, "pdf", ct);
        }

        if (vorgang.Sha256 is { } erwartet && !string.Equals(datei.Sha256, erwartet, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                $"SHA-256 der abgelegten Datei „{datei.Pfad}“ weicht vom Import ab ({datei.Sha256} statt {erwartet}).");
        }

        eRechnung.Seitenanzahl = vorlaeufig.Seitenanzahl;
        await vorschau.ErneuernAsync(eRechnung, kontext.DateiPfad, ct);

        // Vom vorläufigen Beleg ist nichts abgelegt, die Löschsperre gilt ihm deshalb nicht.
        freigabe.Freigeben([vorlaeufig.Id]);
        db.Belege.Remove(vorlaeufig);
        vorgang.BelegId = eRechnung.Id;
        vorgang.StagingPfad = null;
        await db.SaveChangesAsync(ct);

        try
        {
            staging.Loeschen(kontext.DateiPfad);
        }
        catch (IOException ex)
        {
            // Schon zusammengeführt und gespeichert: Ein neuer Versuch würde das PDF ein zweites Mal ablegen.
            log.LogWarning(ex, "Staging-Datei {Pfad} ließ sich nicht löschen", kontext.DateiPfad);
        }

        log.LogInformation("PDF von Import {Vorgang} mit E-Rechnung {Beleg} zusammengeführt", vorgang.Id, eRechnung.Id);
    }
}

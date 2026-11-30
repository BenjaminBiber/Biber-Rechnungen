using System.Xml;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Belege.Lesen;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

/// <summary>
/// Liest die XML einer E-Rechnung als Baum (<see cref="ERechnungBaum"/>) und beschriftet ihn mit den Begriffen des
/// KoSIT-Sidecars. Datei: die neueste eingebettete XML, sonst das Original, wenn es XML ist. <c>null</c>: keine
/// XML oder die Datei fehlt. Unlesbare XML → <see cref="ERechnungUnlesbarAusnahme"/>. Ist der Sidecar nicht
/// erreichbar oder lehnt er ab, kommt der Baum ohne Begriffe. Speichert nichts.
/// </summary>
public sealed class ERechnungInhaltLeser(
    BiberDbContext db,
    BelegDateiQuelle quelle,
    IKositClient kosit,
    ILogger<ERechnungInhaltLeser> log)
{
    public async Task<ERechnungInhaltDto?> LesenAsync(Guid belegId, CancellationToken ct)
    {
        var kandidaten = await db.BelegDateien.AsNoTracking()
            .Where(d => d.BelegId == belegId && (d.Rolle == DateiRolle.EingebettetesXml || d.Rolle == DateiRolle.Original))
            .OrderByDescending(d => d.AbgelegtAm)
            .Select(d => new { d.Id, d.Rolle, d.MimeType })
            .ToListAsync(ct);
        var eintrag = kandidaten.FirstOrDefault(d => d.Rolle == DateiRolle.EingebettetesXml)
            ?? kandidaten.FirstOrDefault(d =>
                d.Rolle == DateiRolle.Original && d.MimeType.Contains("xml", StringComparison.OrdinalIgnoreCase));
        if (eintrag is null || await quelle.DateiAsync(belegId, eintrag.Id, ct) is not { } datei)
        {
            return null;
        }

        var xml = await File.ReadAllBytesAsync(datei.Pfad, ct);
        XmlKnoten wurzel;
        try
        {
            wurzel = ERechnungBaum.Lesen(xml);
        }
        catch (XmlException ex)
        {
            log.LogWarning(ex, "XML von Beleg {Beleg} ist nicht lesbar", belegId);
            throw new ERechnungUnlesbarAusnahme(belegId, ex);
        }

        var (begriffe, beschriftung) = await BeschriftenAsync(belegId, xml, ERechnungBaum.Syntax(wurzel), ct);
        return ERechnungInhaltProjektion.Projizieren(wurzel, begriffe, beschriftung, datei.Dateiname, eintrag.Rolle);
    }

    private async Task<(IReadOnlyList<KositBegriff>? Begriffe, ERechnungBeschriftung Beschriftung)> BeschriftenAsync(
        Guid belegId, byte[] xml, ERechnungSyntax syntax, CancellationToken ct)
    {
        if (syntax == ERechnungSyntax.Unbekannt)
        {
            return (null, ERechnungBeschriftung.NichtUnterstuetzt);
        }

        try
        {
            return await kosit.BegriffeAsync(xml, ct) is { } begriffe
                ? (begriffe, ERechnungBeschriftung.Vollstaendig)
                : (null, ERechnungBeschriftung.NichtUnterstuetzt);
        }
        catch (KositNichtErreichbarException ex)
        {
            log.LogWarning(ex, "KoSIT nicht erreichbar; Inhalt von Beleg {Beleg} ohne Begriffe", belegId);
            return (null, ERechnungBeschriftung.PruefdienstNichtErreichbar);
        }
    }
}

/// <summary>Die gespeicherte XML ist nicht wohlgeformt, hat einen DOCTYPE oder ist zu tief verschachtelt.</summary>
public sealed class ERechnungUnlesbarAusnahme(Guid belegId, Exception innerException)
    : Exception($"Die XML von Beleg {belegId} ist nicht lesbar.", innerException);

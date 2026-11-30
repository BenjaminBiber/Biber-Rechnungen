using System.ClientModel.Primitives;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Contracts.Dto.Einstellungen;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.Belege.Lesen;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using AzureDi = Azure.AI.DocumentIntelligence;

namespace Biber.Invoice.Infrastructure.Module.DocumentIntelligence;

/// <summary>
/// Liest die abgelegte DI-Analyse eines Belegs und projiziert sie (<see cref="DiAnalyseProjektion"/>).
/// <c>null</c>: keine Analyse abgelegt oder die Datei fehlt. Eine unlesbare Datei wird geloggt und als
/// <see cref="DiAnalyseDefektAusnahme"/> geworfen.
/// </summary>
public sealed class DiAnalyseLeser(
    BiberDbContext db,
    BelegDateiQuelle quelle,
    IEinstellungen einstellungen,
    ILogger<DiAnalyseLeser> log)
{
    public async Task<DiAnalyseDto?> LesenAsync(Guid belegId, CancellationToken ct)
    {
        var eintrag = await db.BelegDateien.AsNoTracking()
            .Where(d => d.BelegId == belegId && d.Rolle == DateiRolle.DiAnalyse)
            .OrderByDescending(d => d.AbgelegtAm)
            .Select(d => new { d.Id, d.AbgelegtAm })
            .FirstOrDefaultAsync(ct);
        if (eintrag is null || await quelle.DateiAsync(belegId, eintrag.Id, ct) is not { } datei)
        {
            return null;
        }

        var schwelle = (await einstellungen.LesenAsync<PruefEinstellungen>(ct)).KonfidenzSchwelle;
        try
        {
            var json = DiAnalyseAblage.Entpacken(await File.ReadAllBytesAsync(datei.Pfad, ct));
            var ergebnis = ModelReaderWriter.Read<AzureDi.AnalyzeResult>(BinaryData.FromBytes(json))
                ?? throw new InvalidDataException("Leere DI-Analyse.");
            return DiAnalyseProjektion.Projizieren(ergebnis, eintrag.AbgelegtAm, schwelle);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log.LogError(ex, "DI-Analyse von Beleg {Beleg} ist nicht lesbar", belegId);
            throw new DiAnalyseDefektAusnahme(belegId, ex);
        }
    }
}

/// <summary>Die abgelegte DI-Analyse ist nicht lesbar (kein gzip, kein gültiges <c>AnalyzeResult</c>).</summary>
public sealed class DiAnalyseDefektAusnahme(Guid belegId, Exception innerException)
    : Exception($"Die DI-Analyse von Beleg {belegId} ist nicht lesbar.", innerException);

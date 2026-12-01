using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Persistenz;
using Hangfire;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Biber.Invoice.Infrastructure.Module.Logos;

/// <summary>Plant den Favicon-Abruf für einen Korrespondenten im Hintergrund ein.</summary>
public interface IFaviconPlaner
{
    void Einplanen(Guid korrespondentId);
}

/// <summary>
/// Reiht den <see cref="FaviconAbrufJob"/> in Hangfire ein. Der Hangfire-Client wird erst beim Einplanen aufgelöst:
/// Der <see cref="FaviconInterceptor"/> entsteht mit jedem DbContext, auch bei der Migration vor dem Hangfire-Schema.
/// Ein Fehler beim Einplanen wird nur protokolliert – das Speichern ist dann schon geschehen, und der nächtliche
/// <see cref="FaviconJob"/> holt das Favicon nach.
/// </summary>
public sealed class HangfireFaviconPlaner(IServiceProvider dienste, ILogger<HangfireFaviconPlaner> log) : IFaviconPlaner
{
    public void Einplanen(Guid korrespondentId)
    {
        try
        {
            dienste.GetRequiredService<IBackgroundJobClient>()
                .Enqueue<FaviconAbrufJob>(j => j.AusfuehrenAsync(korrespondentId, CancellationToken.None));
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Favicon-Abruf für Korrespondent {Korrespondent} ließ sich nicht einplanen", korrespondentId);
        }
    }
}

/// <summary>
/// Plant nach dem Speichern den Favicon-Abruf ein, sobald ein Korrespondent eine neue Domain bekommt – beim Anlegen
/// (auch durch die Pipeline, wenn eine Website oder E-Mail erkannt wurde) oder wenn die Website geändert wird.
/// Eingeplant wird erst nach dem Speichern, damit der Job den Korrespondenten schon findet.
/// </summary>
public sealed class FaviconInterceptor(IFaviconPlaner planer) : SaveChangesInterceptor
{
    private readonly HashSet<Guid> _vorgemerkt = [];

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Vormerken(eventData.Context);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        Vormerken(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public override int SavedChanges(SaveChangesCompletedEventData eventData, int result)
    {
        Einplanen();
        return result;
    }

    public override ValueTask<int> SavedChangesAsync(
        SaveChangesCompletedEventData eventData,
        int result,
        CancellationToken cancellationToken = default)
    {
        Einplanen();
        return ValueTask.FromResult(result);
    }

    public override void SaveChangesFailed(DbContextErrorEventData eventData) => _vorgemerkt.Clear();

    public override Task SaveChangesFailedAsync(DbContextErrorEventData eventData, CancellationToken cancellationToken = default)
    {
        _vorgemerkt.Clear();
        return Task.CompletedTask;
    }

    private void Vormerken(DbContext? kontext)
    {
        if (kontext is null)
        {
            return;
        }

        kontext.ChangeTracker.DetectChanges();
        foreach (var eintrag in kontext.ChangeTracker.Entries<Korrespondent>())
        {
            var k = eintrag.Entity;
            if (string.IsNullOrWhiteSpace(k.Domain) || k.LogoQuelle is LogoQuelle.Upload or LogoQuelle.Pdf)
            {
                continue;
            }

            var neu = eintrag.State switch
            {
                EntityState.Added => true,
                EntityState.Modified => eintrag.Property(x => x.Domain) is { IsModified: true } domain
                    && !string.Equals(domain.OriginalValue, domain.CurrentValue, StringComparison.OrdinalIgnoreCase),
                _ => false,
            };
            if (neu)
            {
                _vorgemerkt.Add(k.Id);
            }
        }
    }

    private void Einplanen()
    {
        foreach (var id in _vorgemerkt)
        {
            planer.Einplanen(id);
        }

        _vorgemerkt.Clear();
    }
}

/// <summary>
/// Holt das Favicon zur Domain eines Korrespondenten. Ein hochgeladenes oder aus einem Beleg übernommenes Logo bleibt;
/// ein Favicon der früheren Domain wird ersetzt. Findet sich keins, versucht es der nächtliche <see cref="FaviconJob"/> später.
/// </summary>
public sealed class FaviconAbrufJob(BiberDbContext db, ILogoDienst logos, IFaviconAbruf favicons, ILogger<FaviconAbrufJob> log)
{
    [AutomaticRetry(Attempts = 0)]
    public async Task AusfuehrenAsync(Guid korrespondentId, CancellationToken ct)
    {
        var korrespondent = await db.Korrespondenten.FirstOrDefaultAsync(k => k.Id == korrespondentId, ct);
        if (korrespondent is null || string.IsNullOrWhiteSpace(korrespondent.Domain)
            || (korrespondent.LogoPfad is not null && korrespondent.LogoQuelle is LogoQuelle.Upload or LogoQuelle.Pdf))
        {
            return;
        }

        var bild = await favicons.AbrufenAsync(korrespondent.Domain, ct);
        var gesetzt = bild is not null && await logos.SetzenAsync(korrespondent, bild, LogoQuelle.Favicon, erzwingen: true, ct);
        log.LogInformation(
            "Favicon für {Korrespondent} ({Domain}): {Ergebnis}",
            korrespondent.Id, korrespondent.Domain, gesetzt ? "gesetzt" : "keins gefunden");
    }
}

using System.Data;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Module;
using Biber.Invoice.Infrastructure.Module.Audit;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>
/// Die beiden Dashboards (Desktop und Handy) lesen und speichern. Anlegen, Löschen und Umsortieren gibt es nicht; die
/// Standards entstehen beim ersten Lesen. Speichern läuft in einer Serializable-Transaktion; Reihenfolge der Prüfungen:
/// Regeln (400) → vorhanden (404) → Version (409) → Stammdaten in der DB (400).
/// </summary>
public sealed class DashboardsDienst(BiberDbContext db, IAuditSchreiber audit, TimeProvider zeit)
{
    public const string AuditEntitaet = "Dashboard";

    /// <summary>Text der Audit-Notiz je Dashboard.</summary>
    public const string Desktop = "Desktop";
    public const string Handy = "Handy";

    public const string Veraltet = "Das Dashboard wurde inzwischen geändert. Bitte neu laden.";
    public const string Gleichzeitig = "Eine gleichzeitige Änderung kam dazwischen. Bitte neu laden.";
    public const string StammdatenFehlen = "Der Filter nennt Kategorien, Korrespondenten oder Tags, die es nicht gibt.";

    /// <summary>Schlüssel der Advisory-Sperre für das erste Anlegen der Standards („DASHBRD" als Zahl).</summary>
    private const long StandardsSperre = 0x44_41_53_48_42_52_44;

    /// <summary>Genau zwei Einträge: zuerst Desktop, dann Handy; legt fehlende Standards an.</summary>
    public async Task<DashboardDefinitionDto[]> ListeAsync(CancellationToken ct)
    {
        await StandardsSicherstellenAsync(ct);
        var dashboards = await db.Dashboards.AsNoTracking()
            .OrderBy(d => d.IstMobil)
            .ToListAsync(ct);
        return [.. dashboards.Select(Abbilden)];
    }

    /// <summary>
    /// Die Auswertung einer gespeicherten Kachel; <c>null</c>, wenn Dashboard oder Kachel fehlen, die Kachel kaputt ist
    /// oder eine Fertigkachel ist. Legt keine Standards an.
    /// </summary>
    public async Task<AuswertungKachelDto?> AuswertungKachelAsync(Guid dashboardId, Guid kachelId, CancellationToken ct)
    {
        var definition = await db.Dashboards.AsNoTracking()
            .Where(d => d.Id == dashboardId)
            .Select(d => d.Definition)
            .SingleOrDefaultAsync(ct);
        return definition is null
            ? null
            : DashboardDefinition.Lesen(definition).Kacheln
                .FirstOrDefault(k => k.Id == kachelId && k.Art == KachelArt.Auswertung)?.Auswertung;
    }

    public async Task<DashboardAusgang> SpeichernAsync(Guid id, DashboardSpeichernDto? eingabe, CancellationToken ct)
    {
        var fehler = KachelRegeln.PruefenDashboard(eingabe);
        if (eingabe is null || fehler.Count > 0)
        {
            return new DashboardAusgang.Ungueltig(fehler);
        }

        return await SchreibenAsync(async () =>
        {
            var dashboard = await db.Dashboards.SingleOrDefaultAsync(d => d.Id == id, ct);
            if (dashboard is null)
            {
                return new DashboardAusgang.NichtGefunden();
            }

            if (dashboard.Version != eingabe.Version)
            {
                return new DashboardAusgang.Konflikt(Veraltet);
            }

            if (await StammdatenPruefenAsync(eingabe.Kacheln, ct) is { Count: > 0 } stammdaten)
            {
                return new DashboardAusgang.Ungueltig(stammdaten);
            }

            dashboard.Definition = DashboardDefinition.Schreiben(eingabe.Kacheln);
            dashboard.Version++;
            dashboard.GeaendertAm = zeit.GetUtcNow();
            audit.Notieren(AuditEntitaet, id.ToString(), null, AuditInterceptor.Geaendert, dashboard.IstMobil ? Handy : Desktop);
            await db.SaveChangesAsync(ct);
            return new DashboardAusgang.Erfolg(Abbilden(dashboard));
        }, ct);
    }

    /// <summary>
    /// Legt das fehlende Standard-Dashboard (Desktop, Handy oder beide) an. Gleichzeitige erste Aufrufe laufen über
    /// eine transaktionsgebundene Advisory-Sperre nacheinander: Wer die Sperre nach dem Gewinner bekommt, sieht dessen
    /// Dashboards und legt nichts an. Allein auf den eindeutigen Index zu bauen reicht nicht: EF fügt die beiden
    /// Zeilen in Schlüsselreihenfolge (zufällige GUIDs) ein, gegenläufige Reihenfolgen enden in einem Deadlock statt
    /// einer Unique-Verletzung. Kein Audit – das ist keine Änderung eines Benutzers.
    /// </summary>
    private async Task StandardsSicherstellenAsync(CancellationToken ct)
    {
        if (await db.Dashboards.CountAsync(ct) >= 2)
        {
            return;
        }

        await using var transaktion = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({StandardsSperre})", ct);
        var vorhanden = await db.Dashboards.Select(d => d.IstMobil).ToListAsync(ct);
        var fehlende = StandardDashboards.Erzeugen(zeit.GetUtcNow()).Where(d => !vorhanden.Contains(d.IstMobil)).ToArray();
        if (fehlende.Length == 0)
        {
            return;
        }

        db.Dashboards.AddRange(fehlende);
        try
        {
            await db.SaveChangesAsync(ct);
            await transaktion.CommitAsync(ct);
        }
        catch (DbUpdateException fehler) when (fehler.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Absicherung: Hat jemand an der Sperre vorbei angelegt, gelten dessen Dashboards.
        }
        finally
        {
            db.ChangeTracker.Clear();
        }
    }

    /// <summary>
    /// Führt <paramref name="schreiben"/> in einer Serializable-Transaktion aus und bestätigt sie nur bei Erfolg.
    /// Konflikte aus der Datenbank werden zu einem <see cref="DashboardAusgang"/>.
    /// </summary>
    private async Task<DashboardAusgang> SchreibenAsync(Func<Task<DashboardAusgang>> schreiben, CancellationToken ct)
    {
        try
        {
            await using var transaktion = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            var ausgang = await schreiben();
            if (ausgang is DashboardAusgang.Erfolg)
            {
                await transaktion.CommitAsync(ct);
            }

            return ausgang;
        }
        catch (Exception fehler) when (Uebersetzen(fehler) is { } ausgang)
        {
            db.ChangeTracker.Clear();
            return ausgang;
        }
    }

    private static DashboardAusgang? Uebersetzen(Exception fehler) => fehler switch
    {
        DbUpdateConcurrencyException => new DashboardAusgang.Konflikt(Veraltet),
        DbUpdateException { InnerException: PostgresException innen } => Uebersetzen(innen),

        // Ohne Retry-Strategie verpackt Npgsql transiente Fehler (40001) in eine InvalidOperationException.
        InvalidOperationException { InnerException: { } innen } => Uebersetzen(innen),
        PostgresException { SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.SerializationFailure }
            => new DashboardAusgang.Konflikt(Gleichzeitig),
        _ => null,
    };

    /// <summary>Stammdaten der Filter vorhanden; Schlüssel <c>kacheln[i].auswertung.filter</c>.</summary>
    private async Task<Dictionary<string, string[]>> StammdatenPruefenAsync(KachelDto[] kacheln, CancellationToken ct)
    {
        var filter = kacheln
            .Select((kachel, index) => (Index: index, Filter: kachel.Auswertung?.Filter))
            .Where(f => f.Filter is not null)
            .Select(f => (f.Index, Filter: f.Filter!))
            .ToList();
        var kategorien = await VorhandeneAsync(db.Kategorien.Select(k => k.Id), filter.SelectMany(f => f.Filter.KategorieIds), ct);
        var korrespondenten = await VorhandeneAsync(db.Korrespondenten.Select(k => k.Id), filter.SelectMany(f => f.Filter.KorrespondentIds), ct);
        var tags = await VorhandeneAsync(db.Tags.Select(t => t.Id), filter.SelectMany(f => f.Filter.TagIds), ct);

        var fehler = new Dictionary<string, string[]>();
        foreach (var (index, f) in filter)
        {
            if (f.KategorieIds.Any(i => !kategorien.Contains(i))
                || f.KorrespondentIds.Any(i => !korrespondenten.Contains(i))
                || f.TagIds.Any(i => !tags.Contains(i)))
            {
                fehler[$"kacheln[{index}].auswertung.filter"] = [StammdatenFehlen];
            }
        }

        return fehler;
    }

    private static async Task<HashSet<Guid>> VorhandeneAsync(IQueryable<Guid> alle, IEnumerable<Guid> gesucht, CancellationToken ct)
    {
        var liste = gesucht.Distinct().ToList();
        return liste.Count == 0 ? [] : [.. await alle.Where(id => liste.Contains(id)).ToListAsync(ct)];
    }

    private static DashboardDefinitionDto Abbilden(Dashboard dashboard)
    {
        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(dashboard.Definition);
        return new DashboardDefinitionDto(dashboard.Id, dashboard.IstMobil, dashboard.Version, kacheln, uebersprungen);
    }
}

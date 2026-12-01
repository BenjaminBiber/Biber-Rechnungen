using System.Data;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Module;
using Biber.Invoice.Infrastructure.Module.Audit;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.Infrastructure.Persistenz.Konfiguration;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>
/// Dashboards lesen und schreiben. Jede Änderung läuft in einer Serializable-Transaktion; Reihenfolge der Prüfungen:
/// Regeln (400) → vorhanden (404) → Version (409) → Mobil-Pflicht (400) → Name und Stammdaten in der DB (400).
/// </summary>
public sealed class DashboardsDienst(BiberDbContext db, IAuditSchreiber audit, TimeProvider zeit)
{
    public const string AuditEntitaet = "Dashboard";
    public const string Umsortiert = "Umsortiert";
    public const string ReihenfolgeId = "reihenfolge";

    public const string NameVergeben = "Ein Dashboard mit diesem Namen gibt es schon.";
    public const string Veraltet = "Das Dashboard wurde inzwischen geändert. Bitte neu laden.";
    public const string Letztes = "Das letzte Dashboard kann nicht gelöscht werden.";
    public const string Gleichzeitig = "Eine gleichzeitige Änderung kam dazwischen. Bitte neu laden.";
    public const string MobilPflicht = "Ein Dashboard muss mobil sein; markiere stattdessen ein anderes.";
    public const string StammdatenFehlen = "Der Filter nennt Kategorien, Korrespondenten oder Tags, die es nicht gibt.";
    public const string ReihenfolgeUnvollstaendig = "Die Liste muss jedes Dashboard genau einmal enthalten.";
    public const string IdsFehlen = "Die Liste der IDs fehlt.";

    /// <summary>Schlüssel der Advisory-Sperre für das erste Anlegen der Standards („DASHBRD" als Zahl).</summary>
    private const long StandardsSperre = 0x44_41_53_48_42_52_44;

    /// <summary>Alle Dashboards nach Reihenfolge, dann Name; legt die Standards an, wenn es keines gibt.</summary>
    public async Task<DashboardDefinitionDto[]> ListeAsync(CancellationToken ct)
    {
        await StandardsSicherstellenAsync(ct);
        var dashboards = await db.Dashboards.AsNoTracking()
            .OrderBy(d => d.Reihenfolge).ThenBy(d => d.Name)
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

    public async Task<DashboardAusgang> AnlegenAsync(DashboardSpeichernDto? eingabe, CancellationToken ct)
    {
        var fehler = KachelRegeln.PruefenDashboard(eingabe);
        if (eingabe is null || fehler.Count > 0)
        {
            return new DashboardAusgang.Ungueltig(fehler);
        }

        await StandardsSicherstellenAsync(ct);
        return await SchreibenAsync(async () =>
        {
            if (await DatenbankPruefenAsync(Guid.Empty, eingabe, ct) is { } ungueltig)
            {
                return ungueltig;
            }

            if (eingabe.IstMobil)
            {
                await MobilAbgebenAsync(Guid.Empty, ct);
            }

            var dashboard = new Dashboard
            {
                Id = Guid.NewGuid(),
                Name = eingabe.Name.Trim(),
                Reihenfolge = (await db.Dashboards.MaxAsync(d => (int?)d.Reihenfolge, ct) ?? -1) + 1,
                IstMobil = eingabe.IstMobil,
                Version = 1,
                Definition = DashboardDefinition.Schreiben(eingabe.Kacheln),
                GeaendertAm = zeit.GetUtcNow(),
            };
            db.Dashboards.Add(dashboard);
            // Notizen nimmt das nächste SaveChanges mit – deshalb erst nach MobilAbgebenAsync notieren.
            audit.Notieren(AuditEntitaet, dashboard.Id.ToString(), null, AuditInterceptor.Angelegt, dashboard.Name);
            await db.SaveChangesAsync(ct);
            return new DashboardAusgang.Erfolg(Abbilden(dashboard));
        }, ct);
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

            if (dashboard.IstMobil && !eingabe.IstMobil)
            {
                return Feld("istMobil", MobilPflicht);
            }

            if (await DatenbankPruefenAsync(id, eingabe, ct) is { } ungueltig)
            {
                return ungueltig;
            }

            // Vor jeder Änderung am Ziel: MobilAbgebenAsync speichert sofort.
            if (eingabe.IstMobil && !dashboard.IstMobil)
            {
                await MobilAbgebenAsync(id, ct);
            }

            dashboard.Name = eingabe.Name.Trim();
            dashboard.IstMobil = eingabe.IstMobil;
            dashboard.Definition = DashboardDefinition.Schreiben(eingabe.Kacheln);
            dashboard.Version++;
            dashboard.GeaendertAm = zeit.GetUtcNow();
            audit.Notieren(AuditEntitaet, id.ToString(), null, AuditInterceptor.Geaendert, dashboard.Name);
            await db.SaveChangesAsync(ct);
            return new DashboardAusgang.Erfolg(Abbilden(dashboard));
        }, ct);
    }

    public Task<DashboardAusgang> LoeschenAsync(Guid id, int version, CancellationToken ct) =>
        SchreibenAsync(async () =>
        {
            var dashboard = await db.Dashboards.SingleOrDefaultAsync(d => d.Id == id, ct);
            if (dashboard is null)
            {
                return new DashboardAusgang.NichtGefunden();
            }

            if (dashboard.Version != version)
            {
                return new DashboardAusgang.Konflikt(Veraltet);
            }

            if (!await db.Dashboards.AnyAsync(d => d.Id != id, ct))
            {
                return new DashboardAusgang.Konflikt(Letztes);
            }

            // Remove statt ExecuteDelete: nur SaveChanges läuft durch den AuditInterceptor.
            db.Dashboards.Remove(dashboard);
            audit.Notieren(AuditEntitaet, id.ToString(), null, AuditInterceptor.Geloescht, dashboard.Name);
            await db.SaveChangesAsync(ct);

            if (dashboard.IstMobil)
            {
                var nachfolger = await db.Dashboards.OrderBy(d => d.Reihenfolge).ThenBy(d => d.Name).FirstAsync(ct);
                nachfolger.IstMobil = true;
                nachfolger.Version++;
                nachfolger.GeaendertAm = zeit.GetUtcNow();
                await db.SaveChangesAsync(ct);
            }

            return new DashboardAusgang.Erfolg(null);
        }, ct);

    /// <summary>Setzt die Reihenfolge; <see cref="Dashboard.Version"/> bleibt (die Reihenfolge gehört nicht zum Entwurf).</summary>
    public async Task<DashboardAusgang> ReihenfolgeAsync(DashboardReihenfolgeDto? eingabe, CancellationToken ct)
    {
        if (eingabe?.Ids is not { } ids)
        {
            return Feld("ids", IdsFehlen);
        }

        await StandardsSicherstellenAsync(ct);
        return await SchreibenAsync(async () =>
        {
            var dashboards = await db.Dashboards.ToListAsync(ct);
            if (ids.Length != dashboards.Count
                || ids.Distinct().Count() != ids.Length
                || dashboards.Any(d => !ids.Contains(d.Id)))
            {
                return Feld("ids", ReihenfolgeUnvollstaendig);
            }

            var nachId = dashboards.ToDictionary(d => d.Id);
            for (var i = 0; i < ids.Length; i++)
            {
                nachId[ids[i]].Reihenfolge = i;
            }

            audit.Notieren(AuditEntitaet, ReihenfolgeId, null, Umsortiert, string.Join(", ", ids.Select(id => nachId[id].Name)));
            await db.SaveChangesAsync(ct);
            return new DashboardAusgang.Erfolg(null);
        }, ct);
    }

    /// <summary>
    /// Legt „Überblick" und „Mobil" an, wenn die Tabelle leer ist. Gleichzeitige erste Aufrufe laufen über eine
    /// transaktionsgebundene Advisory-Sperre nacheinander: Wer die Sperre nach dem Gewinner bekommt, sieht dessen
    /// Dashboards und legt nichts an. Allein auf die eindeutigen Indizes zu bauen reicht nicht: EF fügt die beiden
    /// Zeilen in Schlüsselreihenfolge (zufällige GUIDs) ein, gegenläufige Reihenfolgen enden in einem Deadlock statt
    /// einer Unique-Verletzung. Kein Audit – das ist keine Änderung eines Benutzers.
    /// </summary>
    private async Task StandardsSicherstellenAsync(CancellationToken ct)
    {
        if (await db.Dashboards.AnyAsync(ct))
        {
            return;
        }

        await using var transaktion = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({StandardsSperre})", ct);
        if (await db.Dashboards.AnyAsync(ct))
        {
            return;
        }

        db.Dashboards.AddRange(StandardDashboards.Erzeugen(zeit.GetUtcNow()));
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
        PostgresException { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: DashboardKonfiguration.NameIndex }
            => Feld("name", NameVergeben),
        PostgresException { SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.SerializationFailure }
            => new DashboardAusgang.Konflikt(Gleichzeitig),
        _ => null,
    };

    /// <summary>
    /// Nimmt dem bisherigen mobilen Dashboard die Markierung, erhöht seine Version und speichert sofort: Das UPDATE muss
    /// vor dem INSERT/UPDATE des neuen Halters laufen, sonst verletzt es den Partial-Unique-Index.
    /// </summary>
    private async Task MobilAbgebenAsync(Guid ausser, CancellationToken ct)
    {
        var bisher = await db.Dashboards.SingleOrDefaultAsync(d => d.IstMobil && d.Id != ausser, ct);
        if (bisher is null)
        {
            return;
        }

        bisher.IstMobil = false;
        bisher.Version++;
        bisher.GeaendertAm = zeit.GetUtcNow();
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Name eindeutig (ohne das Dashboard selbst), Stammdaten der Filter vorhanden.</summary>
    private async Task<DashboardAusgang.Ungueltig?> DatenbankPruefenAsync(Guid id, DashboardSpeichernDto eingabe, CancellationToken ct)
    {
        var name = eingabe.Name.Trim();
        if (await db.Dashboards.AnyAsync(d => d.Name == name && d.Id != id, ct))
        {
            return Feld("name", NameVergeben);
        }

        var fehler = await StammdatenPruefenAsync(eingabe.Kacheln, ct);
        return fehler.Count > 0 ? new DashboardAusgang.Ungueltig(fehler) : null;
    }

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

    private static DashboardAusgang.Ungueltig Feld(string feld, string meldung) =>
        new(new Dictionary<string, string[]> { [feld] = [meldung] });

    private static DashboardDefinitionDto Abbilden(Dashboard dashboard)
    {
        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(dashboard.Definition);
        return new DashboardDefinitionDto(
            dashboard.Id, dashboard.Name, dashboard.Reihenfolge, dashboard.IstMobil, dashboard.Version, kacheln, uebersprungen);
    }
}

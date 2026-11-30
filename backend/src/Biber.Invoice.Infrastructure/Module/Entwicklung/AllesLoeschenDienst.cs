using System.Data.Common;
using Biber.Invoice.Infrastructure.Persistenz;
using Hangfire;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Biber.Invoice.Infrastructure.Module.Entwicklung;

/// <summary>
/// „Alles löschen“ der Entwicklungsversion: setzt die Anwendung auf den Stand einer Neuinstallation zurück.
/// Verwirft offene Hangfire-Jobs (die wiederkehrenden bleiben eingetragen), leert alle Tabellen außer
/// <c>__EFMigrationsHistory</c> und dem Schema <c>hangfire</c>, legt den Seed der Migration (<c>HasData</c>:
/// Rollen, System-Tags) wieder an und leert die Ordner unter <c>Pfade:*</c>. Der Schlüsselbund unter
/// <c>Pfade:Daten/schluessel</c> bleibt, die laufende Anwendung hält ihn im Speicher.
/// Danach gibt es keine Benutzer mehr: Die Anwendung startet mit der Ersteinrichtung.
/// </summary>
public sealed class AllesLoeschenDienst(
    BiberDbContext db,
    IConfiguration konfiguration,
    IMemoryCache cache,
    JobStorage jobSpeicher,
    IBackgroundJobClient jobs,
    ILogger<AllesLoeschenDienst> log)
{
    /// <summary>Ordner unter <c>Pfade:Daten</c>, der beim Löschen bleibt.</summary>
    public const string SchluesselOrdner = "schluessel";

    private static readonly string[] Pfade = ["Eingang", "Staging", "Ablage", "Daten", "Backup"];

    public async Task AllesLoeschenAsync(CancellationToken ct)
    {
        log.LogWarning("Alles löschen (Entwicklungsversion): Datenbank und Ordner werden geleert");

        var verworfen = OffeneJobsVerwerfen();
        await DatenbankLeerenAsync(ct);
        foreach (var pfad in Pfade)
        {
            OrdnerLeeren(pfad);
        }

        (cache as MemoryCache)?.Clear();
        log.LogWarning("Alles löschen abgeschlossen ({Jobs} offene Jobs verworfen)", verworfen);
    }

    /// <summary>Löscht wartende, geplante, laufende und fehlgeschlagene Jobs; sie verweisen auf Belege, die es gleich nicht mehr gibt.</summary>
    private int OffeneJobsVerwerfen()
    {
        var monitor = jobSpeicher.GetMonitoringApi();
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var queue in monitor.Queues())
        {
            ids.UnionWith(monitor.EnqueuedJobs(queue.Name, 0, Anzahl(monitor.EnqueuedCount(queue.Name))).Select(j => j.Key));
        }

        ids.UnionWith(monitor.ScheduledJobs(0, Anzahl(monitor.ScheduledCount())).Select(j => j.Key));
        ids.UnionWith(monitor.ProcessingJobs(0, Anzahl(monitor.ProcessingCount())).Select(j => j.Key));
        ids.UnionWith(monitor.FailedJobs(0, Anzahl(monitor.FailedCount())).Select(j => j.Key));

        foreach (var id in ids)
        {
            jobs.Delete(id);
        }

        return ids.Count;

        static int Anzahl(long anzahl) => (int)Math.Min(anzahl, int.MaxValue);
    }

    private async Task DatenbankLeerenAsync(CancellationToken ct)
    {
        var verbindung = db.Database.GetDbConnection();
        await db.Database.OpenConnectionAsync(ct);
        try
        {
            await using var transaktion = await db.Database.BeginTransactionAsync(ct);
            var tabellen = await TabellenAsync(verbindung, transaktion.GetDbTransaction(), ct);
            if (tabellen.Count > 0)
            {
                // TRUNCATE statt DELETE: Die Zeilen-Trigger (z. B. audit_eintrag unveränderlich) feuern dabei nicht.
                await AusfuehrenAsync(
                    verbindung, transaktion.GetDbTransaction(), $"TRUNCATE TABLE {string.Join(", ", tabellen)} RESTART IDENTITY CASCADE", ct);
            }

            await AusfuehrenAsync(verbindung, transaktion.GetDbTransaction(), SeedSql(), ct);
            await transaktion.CommitAsync(ct);
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }
    }

    /// <summary>Alle Tabellen der Anwendung, schon für SQL maskiert (<c>schema.tabelle</c>).</summary>
    private static async Task<List<string>> TabellenAsync(DbConnection verbindung, DbTransaction transaktion, CancellationToken ct)
    {
        await using var befehl = verbindung.CreateCommand();
        befehl.Transaction = transaktion;
        befehl.CommandText =
            """
            SELECT format('%I.%I', schemaname, tablename)
            FROM pg_tables
            WHERE schemaname NOT IN ('pg_catalog', 'information_schema', 'hangfire')
              AND tablename <> '__EFMigrationsHistory'
            ORDER BY 1
            """;
        var tabellen = new List<string>();
        await using var leser = await befehl.ExecuteReaderAsync(ct);
        while (await leser.ReadAsync(ct))
        {
            tabellen.Add(leser.GetString(0));
        }

        return tabellen;
    }

    private static async Task AusfuehrenAsync(DbConnection verbindung, DbTransaction transaktion, string sql, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(sql))
        {
            return;
        }

        await using var befehl = verbindung.CreateCommand();
        befehl.Transaction = transaktion;
        befehl.CommandText = sql;
        await befehl.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Die <c>INSERT</c>s, die eine Migration von leer auf das aktuelle Modell für <c>HasData</c> ausführen würde.</summary>
    private string SeedSql()
    {
        var modell = db.GetService<IDesignTimeModel>().Model;
        var einfuegen = db.GetService<IMigrationsModelDiffer>()
            .GetDifferences(null, modell.GetRelationalModel())
            .OfType<InsertDataOperation>()
            .ToList<MigrationOperation>();
        var befehle = db.GetService<IMigrationsSqlGenerator>().Generate(einfuegen, modell);
        return string.Concat(befehle.Select(b => b.CommandText));
    }

    /// <summary>Leert den Ordner <c>Pfade:{name}</c>; der Ordner selbst bleibt (der Eingangsordner wird überwacht).</summary>
    private void OrdnerLeeren(string name)
    {
        var wert = konfiguration[$"Pfade:{name}"];
        if (string.IsNullOrWhiteSpace(wert))
        {
            return;
        }

        var ordner = new DirectoryInfo(Path.GetFullPath(wert));
        if (!ordner.Exists)
        {
            return;
        }

        if (ordner.Parent is null)
        {
            log.LogWarning("Alles löschen: Pfade:{Name} ist ein Laufwerk ({Pfad}) und bleibt unangetastet", name, ordner.FullName);
            return;
        }

        foreach (var eintrag in ordner.EnumerateFileSystemInfos())
        {
            if (name == "Daten" && eintrag is DirectoryInfo { Name: SchluesselOrdner })
            {
                continue;
            }

            try
            {
                Loeschen(eintrag);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                log.LogWarning(e, "Alles löschen: {Pfad} konnte nicht gelöscht werden", eintrag.FullName);
            }
        }
    }

    /// <summary>Die Ablage setzt ihre Dateien schreibgeschützt; das würde das Löschen verhindern.</summary>
    private static void Loeschen(FileSystemInfo eintrag)
    {
        if (eintrag is DirectoryInfo verzeichnis)
        {
            foreach (var datei in verzeichnis.EnumerateFiles("*", SearchOption.AllDirectories))
            {
                datei.Attributes = FileAttributes.Normal;
            }

            verzeichnis.Delete(recursive: true);
        }
        else
        {
            eintrag.Attributes = FileAttributes.Normal;
            eintrag.Delete();
        }
    }
}

using System.IO.Compression;
using System.Security.Cryptography;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Biber.Invoice.Infrastructure.Module.DocumentIntelligence;

/// <summary>
/// Legt die Rohantwort von Document Intelligence gzip-komprimiert als abgeleitete Datei ab
/// (<c>Pfade:Daten/di-analyse/{belegId}.json.gz</c>, Rolle <see cref="DateiRolle.DiAnalyse"/>), wie
/// <c>KositSchritt</c> die Visualisierung: Jeder Lauf überschreibt Datei und Eintrag. Gespeichert wird mit dem
/// Kontext des Aufrufers.
/// </summary>
public sealed class DiAnalyseAblage(BiberDbContext db, IConfiguration konfiguration, TimeProvider zeit, ILogger<DiAnalyseAblage> log)
{
    public const string Ordner = "di-analyse";

    public const string MimeType = "application/gzip";

    public static string RelativerPfad(Guid belegId) => Path.Combine(Ordner, $"{belegId}.json.gz");

    /// <summary>Ein Ablagefehler (E/A, Rechte) wird geloggt und nicht geworfen: Die Extraktion hängt nicht an der Analyse.</summary>
    public async Task AblegenAsync(Guid belegId, byte[] rohantwort, CancellationToken ct)
    {
        if (rohantwort.Length == 0)
        {
            return;
        }

        var daten = konfiguration["Pfade:Daten"]
            ?? throw new InvalidOperationException("Pfade:Daten ist nicht konfiguriert.");
        var relativ = RelativerPfad(belegId);
        var bytes = Packen(rohantwort);
        try
        {
            var absolut = Path.Combine(daten, relativ);
            Directory.CreateDirectory(Path.GetDirectoryName(absolut)!);
            await File.WriteAllBytesAsync(absolut, bytes, ct);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            log.LogWarning(ex, "DI-Analyse für Beleg {Beleg} nicht abgelegt", belegId);
            return;
        }

        var datei = db.BelegDateien.Local.FirstOrDefault(d => d.BelegId == belegId && d.Rolle == DateiRolle.DiAnalyse)
            ?? await db.BelegDateien.FirstOrDefaultAsync(d => d.BelegId == belegId && d.Rolle == DateiRolle.DiAnalyse, ct);
        if (datei is null)
        {
            datei = new BelegDatei { Id = Guid.NewGuid(), BelegId = belegId, Rolle = DateiRolle.DiAnalyse };
            db.BelegDateien.Add(datei);
        }

        datei.Pfad = relativ;
        datei.MimeType = MimeType;
        datei.Sha256 = Convert.ToHexStringLower(SHA256.HashData(bytes));
        datei.Groesse = bytes.Length;
        datei.AbgelegtAm = zeit.GetUtcNow();
    }

    public static byte[] Entpacken(byte[] gzip)
    {
        using var eingabe = new GZipStream(new MemoryStream(gzip), CompressionMode.Decompress);
        using var ausgabe = new MemoryStream();
        eingabe.CopyTo(ausgabe);
        return ausgabe.ToArray();
    }

    private static byte[] Packen(byte[] daten)
    {
        using var ausgabe = new MemoryStream();
        using (var gzip = new GZipStream(ausgabe, CompressionLevel.Optimal))
        {
            gzip.Write(daten);
        }

        return ausgabe.ToArray();
    }
}

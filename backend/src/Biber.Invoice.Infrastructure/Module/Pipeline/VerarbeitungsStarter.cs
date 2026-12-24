using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Belege.Schreiben;
using Biber.Invoice.Infrastructure.Module.Positionen;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Biber.Invoice.Infrastructure.Module.Pipeline;

/// <summary>
/// „Erneut auslesen“: führt für einen abgelegten Beleg die Schritte ab <see cref="SchrittReihenfolge.Formaterkennung"/>
/// mit dem Original aus der Ablage aus, direkt im Aufruf (nicht über Hangfire). Die Positionen werden dabei neu
/// angelegt und zugeordnet; Artikel, die dadurch keine Position mehr haben, werden danach entfernt.
/// Ist der Import vor der Ablage gescheitert (kein Original), startet er stattdessen mit der Datei aus dem Staging neu.
/// </summary>
public sealed class VerarbeitungsStarter(
    BiberDbContext db,
    IEnumerable<IPipelineSchritt> schritte,
    IVerarbeitungsPlaner planer,
    IConfiguration konfiguration,
    TimeProvider zeit,
    ILogger<VerarbeitungsStarter> log) : IVerarbeitungsStarter
{
    public const string DubletteOhneDatei =
        "Dieser Beleg ist eine Dublette ohne eigene Datei. Bitte den ursprünglichen Beleg erneut auslesen.";

    public const string KeineDatei =
        "Zu diesem Beleg ist keine Datei mehr vorhanden. Bitte die Datei noch einmal hochladen.";

    public async Task ErneutVerarbeitenAsync(Guid belegId, CancellationToken ct)
    {
        var beleg = await db.Belege
            .Include(b => b.Dateien)
            .Include(b => b.Steuerzeilen)
            .Include(b => b.Positionen)
            .AsSplitQuery()
            .FirstOrDefaultAsync(b => b.Id == belegId, ct)
            ?? throw new KeyNotFoundException($"Beleg {belegId} nicht gefunden.");
        var vorgang = beleg.ImportVorgangId is { } vorgangId
            ? await db.ImportVorgaenge.FirstOrDefaultAsync(v => v.Id == vorgangId, ct)
            : null;
        if (beleg.Dateien.FirstOrDefault(d => d.Rolle == DateiRolle.Original) is not { } original)
        {
            await ImportNeuStartenAsync(beleg, vorgang, ct);
            return;
        }

        var ablage = konfiguration["Pfade:Ablage"]
            ?? throw new InvalidOperationException("Pfade:Ablage ist nicht konfiguriert.");

        // Ohne zugehörigen Import-Vorgang (z. B. nach dessen Löschung) arbeiten die Schritte mit einem flüchtigen Ersatz.
        vorgang ??= new ImportVorgang
        {
            Id = Guid.NewGuid(),
            Quelle = beleg.Quelle,
            Status = ImportStatus.InVerarbeitung,
            Dateiname = Path.GetFileName(original.Pfad),
            Groesse = original.Groesse,
            Sha256 = original.Sha256,
            BelegId = beleg.Id,
            ErstelltAm = zeit.GetUtcNow(),
        };

        var bisherigeArtikel = VerwaisteArtikel.Kandidaten(beleg.Positionen);
        var kontext = new VerarbeitungsKontext
        {
            Vorgang = vorgang,
            Beleg = beleg,
            DateiPfad = Path.GetFullPath(Path.Combine(ablage, original.Pfad)),
            Dateiname = Path.GetFileName(original.Pfad),
            IstWiederholung = true,
        };

        foreach (var schritt in schritte.Where(s => s.Reihenfolge >= SchrittReihenfolge.Formaterkennung).OrderBy(s => s.Reihenfolge))
        {
            var ergebnis = await schritt.AusfuehrenAsync(kontext, ct);
            await db.SaveChangesAsync(ct);
            switch (ergebnis.Ausgang)
            {
                case SchrittAusgang.Weiter:
                    continue;
                case SchrittAusgang.Beendet:
                    await VerwaisteArtikel.EntfernenAsync(db, bisherigeArtikel, ct);
                    return;
                default:
                    throw new VerarbeitungAbgebrochenException(schritt.Name, ergebnis.Ausgang, ergebnis.Text);
            }
        }

        beleg.Status = BelegStatus.Fertig;
        await db.SaveChangesAsync(ct);
        await VerwaisteArtikel.EntfernenAsync(db, bisherigeArtikel, ct);
    }

    /// <summary>
    /// Plant den gescheiterten Import eines Belegs mit der Datei aus dem Staging neu ein; der Beleg bleibt derselbe.
    /// Wie beim Auslesen aus der Ablage entfällt die Belegprüfung, sonst könnte sie den Beleg verwerfen.
    /// </summary>
    private async Task ImportNeuStartenAsync(Beleg beleg, ImportVorgang? vorgang, CancellationToken ct)
    {
        if (vorgang is not { Status: ImportStatus.Fehler, StagingPfad: { } pfad } || vorgang.BelegId != beleg.Id || !File.Exists(pfad))
        {
            throw new BelegKonfliktAusnahme(beleg.DuplikatVonId is null ? KeineDatei : DubletteOhneDatei);
        }

        VerarbeitungsJob.FuerNeustartZuruecksetzen(vorgang);
        vorgang.AlsBelegBestaetigt = true;
        beleg.Status = BelegStatus.InVerarbeitung; // sperrt den Beleg, bis der Job durch ist
        await db.SaveChangesAsync(ct);
        log.LogInformation("Gescheiterter Import {Vorgang} von Beleg {Beleg} wird neu gestartet", vorgang.Id, beleg.Id);
        planer.Einplanen(vorgang.Id);
    }
}

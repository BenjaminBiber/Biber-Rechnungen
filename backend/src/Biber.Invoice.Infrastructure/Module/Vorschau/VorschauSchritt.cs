using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;

namespace Biber.Invoice.Infrastructure.Module.Vorschau;

/// <summary>Schritt 3c: Vorschaubild der ersten Seite. Ein Fehler beim Rendern hält die Pipeline nicht auf.</summary>
public sealed class VorschauSchritt(VorschauErzeuger erzeuger) : IPipelineSchritt
{
    public const int Breite = VorschauErzeuger.Breite;

    public int Reihenfolge => SchrittReihenfolge.Vorschau;

    public string Name => "Vorschau";

    public async Task<SchrittErgebnis> AusfuehrenAsync(VerarbeitungsKontext kontext, CancellationToken ct)
    {
        // Bei zusammengeführten Belegen ist das Original eine XML ohne Seiten; dann gilt die abgelegte PDF-Fassung.
        var mitPdfFassung = kontext.Beleg.Dateien.Any(d => d.Rolle == DateiRolle.PdfFassung);
        await erzeuger.ErneuernAsync(kontext.Beleg, mitPdfFassung ? null : kontext.DateiPfad, ct);
        return SchrittErgebnis.Weiter;
    }
}

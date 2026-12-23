using Biber.Invoice.Domain.Pipeline;

namespace Biber.Invoice.Infrastructure.Module.Zusammenfuehren;

/// <summary>Zweiter Vergleich für Scans ohne Textebene, mit dem von Document Intelligence erkannten Text.</summary>
public sealed class ZusammenfuehrenNachAuslesenSchritt(FassungsZusammenfuehrer zusammenfuehrer) : IPipelineSchritt
{
    public int Reihenfolge => SchrittReihenfolge.ZusammenfuehrenNachAuslesen;

    public string Name => "Zusammenführen nach Auslesen";

    public async Task<SchrittErgebnis> AusfuehrenAsync(VerarbeitungsKontext kontext, CancellationToken ct) =>
        FassungsZusammenfuehrer.Gilt(kontext) && kontext.Extraktion is { Volltext: { } text }
            ? await zusammenfuehrer.VersuchenAsync(kontext, () => text, ct)
            : SchrittErgebnis.Weiter;
}

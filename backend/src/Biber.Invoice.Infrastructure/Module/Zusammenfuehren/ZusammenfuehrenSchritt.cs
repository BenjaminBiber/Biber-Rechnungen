using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Pipeline;
using Microsoft.Extensions.Logging;

namespace Biber.Invoice.Infrastructure.Module.Zusammenfuehren;

/// <summary>
/// Vergleicht die Textebene eines PDFs mit der E-Rechnung derselben Mail, bevor Document Intelligence Seiten verbraucht.
/// Ist die E-Rechnung noch in Arbeit, wartet das PDF auf sie.
/// </summary>
public sealed class ZusammenfuehrenSchritt(FassungsZusammenfuehrer zusammenfuehrer, ILogger<ZusammenfuehrenSchritt> log) : IPipelineSchritt
{
    public static readonly TimeSpan Wartezeit = TimeSpan.FromSeconds(20);

    public int Reihenfolge => SchrittReihenfolge.Zusammenfuehren;

    public string Name => "Zusammenführen";

    public async Task<SchrittErgebnis> AusfuehrenAsync(VerarbeitungsKontext kontext, CancellationToken ct)
    {
        if (!FassungsZusammenfuehrer.Gilt(kontext))
        {
            return SchrittErgebnis.Weiter;
        }

        if (await zusammenfuehrer.ERechnungInArbeitAsync(kontext, ct))
        {
            return SchrittErgebnis.Zurueckgestellt("Wartet auf die E-Rechnung derselben Mail", Wartezeit);
        }

        return await zusammenfuehrer.VersuchenAsync(kontext, () => PdfTextebene.Lesen(kontext.DateiPfad, log), ct);
    }
}

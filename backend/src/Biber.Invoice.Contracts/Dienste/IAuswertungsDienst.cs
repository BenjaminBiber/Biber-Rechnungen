using Biber.Invoice.Contracts.Dto.Auswertung;

namespace Biber.Invoice.Contracts.Dienste;

/// <summary>Auswertungen; Zeitbasis ist immer das Rechnungsdatum.</summary>
public interface IAuswertungsDienst
{
    /// <param name="zeitraum">„Monat“, „Quartal“ oder „Jahr“.</param>
    /// <param name="jahr">Jahr der Auswertung; <c>0</c> = laufendes Jahr.</param>
    /// <param name="stichtag">Bezugszeitpunkt der Zeitraumwahl; geht vor <paramref name="jahr"/>, höchstens heute.</param>
    Task<DashboardDto> DashboardAsync(string zeitraum, int jahr, DateOnly? stichtag, CancellationToken ct);

    Task<KostenAuswertungDto> KostenAsync(DateOnly von, DateOnly bis, KostenGruppierung gruppierung, CancellationToken ct);
}

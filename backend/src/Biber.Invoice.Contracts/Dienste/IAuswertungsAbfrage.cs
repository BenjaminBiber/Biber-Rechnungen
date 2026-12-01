using Biber.Invoice.Contracts.Dto.Auswertung;

namespace Biber.Invoice.Contracts.Dienste;

/// <summary>Rechnet eine Auswertungs-Kachel. Die Definition muss <c>KachelRegeln.Pruefen</c> bestehen.</summary>
public interface IAuswertungsAbfrage
{
    Task<AuswertungErgebnisDto> AbfragenAsync(AuswertungAbfrageDto abfrage, CancellationToken ct);
}

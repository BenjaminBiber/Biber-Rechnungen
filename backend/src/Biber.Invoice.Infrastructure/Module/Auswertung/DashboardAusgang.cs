using Biber.Invoice.Contracts.Dto.Auswertung;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>Ergebnis eines schreibenden Aufrufs von <see cref="DashboardsDienst"/>; der Endpunkt bildet es auf HTTP ab.</summary>
public abstract record DashboardAusgang
{
    private DashboardAusgang()
    {
    }

    /// <summary>200/201 mit dem Dashboard; <c>null</c> bei Löschen und Reihenfolge (204).</summary>
    public sealed record Erfolg(DashboardDefinitionDto? Dashboard) : DashboardAusgang;

    /// <summary>400 mit Feldfehlern.</summary>
    public sealed record Ungueltig(Dictionary<string, string[]> Fehler) : DashboardAusgang;

    /// <summary>409: veraltete Version, letztes Dashboard oder gleichzeitige Änderung.</summary>
    public sealed record Konflikt(string Meldung) : DashboardAusgang;

    /// <summary>404.</summary>
    public sealed record NichtGefunden : DashboardAusgang;
}

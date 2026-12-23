namespace Biber.Invoice.Domain.Enums;

public static class DateiRollen
{
    /// <summary>Unveränderbar unter <c>Pfade:Ablage</c> aufbewahrt; alle anderen Rollen sind abgeleitet (<c>Pfade:Daten</c>).</summary>
    public static readonly IReadOnlyList<DateiRolle> Abgelegt =
        [DateiRolle.Original, DateiRolle.EingebettetesXml, DateiRolle.PdfFassung];
}

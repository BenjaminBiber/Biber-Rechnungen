namespace Biber.Invoice.Domain.Enums;

/// <summary>Wie ein Beleg mit Lastschrift-Tag zählt (Einstellung <c>allgemein.lastschriftModus</c>).</summary>
public enum LastschriftModus
{
    /// <summary>Gilt sofort als bezahlt.</summary>
    SofortBezahlt,

    /// <summary>Bis zur Fälligkeit „wird eingezogen“, danach bezahlt. Ohne Fälligkeit sofort bezahlt.</summary>
    WirdEingezogen,
}

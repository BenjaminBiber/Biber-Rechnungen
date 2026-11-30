namespace Biber.Invoice.Domain.Enums;

/// <summary>Syntax einer E-Rechnung nach dem Wurzelelement der XML.</summary>
public enum ERechnungSyntax
{
    Cii,
    UblRechnung,
    UblGutschrift,
    Unbekannt,
}

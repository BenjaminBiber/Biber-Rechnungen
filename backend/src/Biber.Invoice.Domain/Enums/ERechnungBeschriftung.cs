namespace Biber.Invoice.Domain.Enums;

/// <summary>Ob der Baum einer E-Rechnung die Begriffe (BT/BG) des KoSIT-Prüfdiensts trägt.</summary>
public enum ERechnungBeschriftung
{
    Vollstaendig,
    PruefdienstNichtErreichbar,
    NichtUnterstuetzt,
}

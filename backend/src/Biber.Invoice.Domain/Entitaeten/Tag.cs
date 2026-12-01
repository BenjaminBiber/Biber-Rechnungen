namespace Biber.Invoice.Domain.Entitaeten;

/// <summary>Schlagwort an Belegen.</summary>
public class Tag
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";

    /// <summary>Chip-Ton: <c>blau</c>, <c>orange</c>, <c>gruen</c>, <c>rot</c>, <c>grau</c>, <c>petrol</c> oder <c>lila</c>.</summary>
    public string Farbe { get; set; } = "grau";

    public bool IstInbox { get; set; }
    public bool IstZahlungsTag { get; set; }

    /// <summary>
    /// Markiert Belege, die per Lastschrift eingezogen werden. Höchstens ein Tag trägt die Eigenschaft. Ob der Beleg
    /// sofort oder erst ab der Fälligkeit als bezahlt gilt, entscheidet <c>AllgemeinEinstellungen.LastschriftModus</c>.
    /// </summary>
    public bool IstLastschriftTag { get; set; }

    /// <summary>
    /// Markiert Rechnungen mit Skonto. Höchstens ein Tag trägt die Eigenschaft; die Migration <c>SkontoTag</c> legt ihn
    /// an. Der Tag folgt der Skonto-Angabe des Belegs: Die Pipeline setzt ihn, wenn sie Skonto erkennt, die manuelle
    /// Skonto-Bearbeitung setzt oder entfernt ihn. Kein Matching nötig, aber möglich.
    /// </summary>
    public bool IstSkontoTag { get; set; }

    public bool IstSystem { get; set; }
    public Matching Matching { get; set; } = new();
}

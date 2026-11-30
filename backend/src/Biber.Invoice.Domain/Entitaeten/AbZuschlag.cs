using System.Text.Json.Serialization;

namespace Biber.Invoice.Domain.Entitaeten;

/// <summary>
/// Ab- oder Zuschlag auf Belegebene (EN 16931 BG-20/BG-21), z. B. ein Projektrabatt oder ein Dieselzuschlag. Er liegt
/// zwischen der Summe der Positionen und dem Netto. Ab- und Zuschläge einzelner Positionen stecken schon in deren Betrag.
/// </summary>
/// <param name="IstZuschlag"><c>false</c> = Abschlag (Rabatt), <c>true</c> = Zuschlag.</param>
/// <param name="Betrag">Nettobetrag, immer positiv; die Richtung ergibt sich aus <paramref name="IstZuschlag"/>.</param>
/// <param name="Prozent">Prozentsatz, z. B. 3,00, wenn der Beleg ihn nennt.</param>
/// <param name="Basis">Grundbetrag, auf den sich der Prozentsatz bezieht.</param>
/// <param name="Grund">Grund laut Beleg, z. B. „Projektrabatt“.</param>
/// <param name="Steuersatz">Steuersatz in Prozent, dem der Ab- oder Zuschlag zugeordnet ist.</param>
public sealed record AbZuschlag(
    bool IstZuschlag,
    decimal Betrag,
    decimal? Prozent = null,
    decimal? Basis = null,
    string? Grund = null,
    decimal? Steuersatz = null)
{
    /// <summary>Wirkung auf das Netto: negativ bei einem Abschlag, positiv bei einem Zuschlag.</summary>
    [JsonIgnore]
    public decimal Wirkung => IstZuschlag ? Betrag : -Betrag;

    /// <summary>Der Grund laut Beleg, ohne Grund „Rabatt“ oder „Zuschlag“.</summary>
    [JsonIgnore]
    public string Bezeichnung => Grund ?? (IstZuschlag ? "Zuschlag" : "Rabatt");
}

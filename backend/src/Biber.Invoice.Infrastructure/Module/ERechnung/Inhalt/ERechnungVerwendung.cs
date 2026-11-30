namespace Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

/// <summary>
/// Welches Feld des Belegs aus einem Element übernommen wird, passend zu <see cref="ERechnungParser"/>. Bezeichnungen
/// wie bei den DI-Kacheln. Maßgeblich ist der erste Begriff eines Elements, der in der Tabelle steht.
/// </summary>
public static class ERechnungVerwendung
{
    private const string NsRam = "urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100";

    private static readonly Dictionary<string, string> NachBegriff = new()
    {
        ["BT-1"] = "Rechnungsnummer",
        ["BT-2"] = "Rechnungsdatum",
        ["BT-3"] = "Belegart",
        ["BT-5"] = "Währung",
        ["BT-9"] = "Fälligkeitsdatum",
        ["BT-72"] = "Leistungsdatum",
        ["BT-73"] = "Leistung von",
        ["BT-74"] = "Leistung bis",
        ["BT-109"] = "Netto",
        ["BT-110"] = "Steuer",
        ["BT-112"] = "Brutto",
        ["BT-20"] = "Skonto",
        ["BT-25"] = "Bezugsrechnung",
        ["BT-81"] = "Lastschrift (aus der Zahlungsart)",
        ["BG-4"] = "Aussteller",
        ["BT-27"] = "Aussteller: Name",
        ["BT-35"] = "Aussteller: Straße",
        ["BT-38"] = "Aussteller: PLZ",
        ["BT-37"] = "Aussteller: Ort",
        ["BT-40"] = "Aussteller: Land",
        ["BT-31"] = "Aussteller: USt-IdNr.",
        ["BT-32"] = "Aussteller: Steuernummer",
        ["BT-43"] = "Aussteller: E-Mail",
        ["BT-84"] = "Bankverbindung Aussteller: IBAN",
        ["BT-86"] = "Bankverbindung Aussteller: BIC",
        ["BG-7"] = "Empfänger",
        ["BT-44"] = "Empfänger: Name",
        ["BT-50"] = "Empfänger: Straße",
        ["BT-53"] = "Empfänger: PLZ",
        ["BT-52"] = "Empfänger: Ort",
        ["BT-55"] = "Empfänger: Land",
        ["BT-48"] = "Empfänger: USt-IdNr.",
        ["BT-58"] = "Empfänger: E-Mail",
        ["BT-91"] = "Bankverbindung Empfänger: IBAN",
        ["BG-23"] = "Steuerzeilen",
        ["BT-116"] = "Steuerzeile: Netto",
        ["BT-117"] = "Steuerzeile: Steuer",
        ["BT-119"] = "Steuerzeile: Satz",
        ["BG-25"] = "Positionen",
        ["BT-126"] = "Position: Nr.",
        ["BT-153"] = "Position: Bezeichnung",
        ["BT-154"] = "Position: Bezeichnung",
        ["BT-129"] = "Position: Menge",
        ["BT-130"] = "Position: Einheit",
        ["BT-146"] = "Position: Einzelpreis",
        ["BT-131"] = "Position: Gesamt",
        ["BT-152"] = "Position: Steuersatz",
        ["BT-155"] = "Position: Artikelnummer",
        ["BT-156"] = "Position: Artikelnummer",
        ["BT-157"] = "Position: Artikelnummer",
        ["BG-32"] = "Position: Merkmale",
        ["BG-20"] = "Ab-/Zuschläge",
        ["BG-21"] = "Ab-/Zuschläge",
    };

    /// <param name="begriffe">Ids der Begriffe des Elements in der Reihenfolge des Sidecars.</param>
    public static string? Fuer(IEnumerable<string> begriffe, string ns, string lokalerName) =>
        begriffe.Select(id => NachBegriff.GetValueOrDefault(id)).FirstOrDefault(v => v is not null)
        ?? (ns == NsRam && lokalerName == "ApplicableTradePaymentDiscountTerms" ? "Skonto" : null);
}

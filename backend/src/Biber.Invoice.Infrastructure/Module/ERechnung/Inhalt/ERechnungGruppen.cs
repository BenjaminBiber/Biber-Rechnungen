namespace Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

/// <summary>Deutsche Namen der Gruppen (BG) aus EN 16931; <c>l10n/de.xml</c> der KoSIT-Visualisierung hat keine.</summary>
public static class ERechnungGruppen
{
    private static readonly Dictionary<string, string> Namen = new()
    {
        ["BG-1"] = "Bemerkung zur Rechnung",
        ["BG-2"] = "Prozesssteuerung",
        ["BG-3"] = "Vorausgegangene Rechnung",
        ["BG-4"] = "Verkäufer",
        ["BG-5"] = "Postanschrift des Verkäufers",
        ["BG-6"] = "Kontakt des Verkäufers",
        ["BG-7"] = "Käufer",
        ["BG-8"] = "Postanschrift des Käufers",
        ["BG-9"] = "Kontakt des Käufers",
        ["BG-10"] = "Zahlungsempfänger",
        ["BG-11"] = "Steuervertreter des Verkäufers",
        ["BG-12"] = "Postanschrift des Steuervertreters",
        ["BG-13"] = "Lieferinformationen",
        ["BG-14"] = "Rechnungszeitraum",
        ["BG-15"] = "Lieferanschrift",
        ["BG-16"] = "Zahlungsanweisungen",
        ["BG-17"] = "Überweisung",
        ["BG-18"] = "Zahlungskarte",
        ["BG-19"] = "Lastschrift",
        ["BG-20"] = "Nachlass auf Dokumentenebene",
        ["BG-21"] = "Zuschlag auf Dokumentenebene",
        ["BG-22"] = "Gesamtbeträge",
        ["BG-23"] = "Umsatzsteueraufschlüsselung",
        ["BG-24"] = "Rechnungsbegründende Unterlagen",
        ["BG-25"] = "Rechnungsposition",
        ["BG-26"] = "Abrechnungszeitraum der Position",
        ["BG-27"] = "Nachlass auf Positionsebene",
        ["BG-28"] = "Zuschlag auf Positionsebene",
        ["BG-29"] = "Preiseinzelheiten",
        ["BG-30"] = "Umsatzsteuer der Position",
        ["BG-31"] = "Artikelinformationen",
        ["BG-32"] = "Artikeleigenschaften",
    };

    public static string? Bezeichnung(string id) => Namen.GetValueOrDefault(id);
}

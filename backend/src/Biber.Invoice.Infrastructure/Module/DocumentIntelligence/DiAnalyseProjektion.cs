using System.Globalization;
using Biber.Invoice.Contracts.Dto.Belege;
using AzureDi = Azure.AI.DocumentIntelligence;

namespace Biber.Invoice.Infrastructure.Module.DocumentIntelligence;

/// <summary>
/// Projiziert die Rohantwort von Document Intelligence auf <see cref="DiAnalyseDto"/>: Koordinaten auf 0..1 der
/// Seite normiert, Werte lesbar, dazu das Feld der App, in das <see cref="DocumentIntelligenceClient"/> einen Wert
/// übernimmt. Rein: keine Datenbank, keine Dateien.
/// </summary>
public static class DiAnalyseProjektion
{
    /// <summary>Felder, die der Client übernimmt, in der Reihenfolge der Anzeige; die übrigen folgen nach Namen.</summary>
    private static readonly (string Di, string Unser)[] Kopffelder =
    [
        ("InvoiceId", "Rechnungsnummer"),
        ("InvoiceDate", "Rechnungsdatum"),
        ("DueDate", "Fälligkeitsdatum"),
        ("ServiceDate", "Leistungsdatum"),
        ("ServiceStartDate", "Leistung von"),
        ("ServiceEndDate", "Leistung bis"),
        ("SubTotal", "Netto"),
        ("TotalTax", "Steuer"),
        ("InvoiceTotal", "Brutto, Währung"),
        ("TaxDetails", "Steuerzeilen"),
        ("Items", "Positionen"),
        ("VendorName", "Aussteller"),
        ("VendorAddress", "Anschrift Aussteller"),
        ("VendorTaxId", "USt-IdNr. bzw. Steuernummer"),
        ("PaymentDetails", "Bankverbindung Aussteller"),
        ("CustomerName", "Empfänger"),
        ("CustomerAddress", "Anschrift Empfänger"),
    ];

    private static readonly Dictionary<string, string> Zuordnung = Kopffelder.ToDictionary(f => f.Di, f => f.Unser);

    private static readonly Dictionary<string, int> Rang =
        Kopffelder.Select((f, i) => (f.Di, Rang: i)).ToDictionary(f => f.Di, f => f.Rang);

    /// <summary>Wofür ein Eintrag der übernommenen Listen steht.</summary>
    private static readonly Dictionary<string, string> Eintraege = new()
    {
        ["Items"] = "Position",
        ["TaxDetails"] = "Steuerzeile",
        ["PaymentDetails"] = "Bankverbindung",
    };

    /// <summary>Unterfelder der Listeneinträge, die der Client übernimmt.</summary>
    private static readonly Dictionary<string, Dictionary<string, string>> Unterfelder = new()
    {
        ["TaxDetails"] = new()
        {
            ["Rate"] = "Steuerzeile: Satz",
            ["NetAmount"] = "Steuerzeile: Netto",
            ["Amount"] = "Steuerzeile: Steuer",
        },
        ["Items"] = new()
        {
            ["Description"] = "Position: Bezeichnung",
            ["Quantity"] = "Position: Menge",
            ["Unit"] = "Position: Einheit",
            ["UnitPrice"] = "Position: Einzelpreis",
            ["Amount"] = "Position: Gesamt",
            ["TaxRate"] = "Position: Steuersatz",
            ["ProductCode"] = "Position: Artikelnummer",
        },
        ["PaymentDetails"] = new()
        {
            ["IBAN"] = "Bankverbindung: IBAN",
            ["SWIFT"] = "Bankverbindung: BIC",
        },
    };

    private static readonly Dictionary<AzureDi.DocumentFieldType, Func<AzureDi.DocumentField, string?>> EinfacheWerte = new()
    {
        [AzureDi.DocumentFieldType.String] = f => f.ValueString,
        [AzureDi.DocumentFieldType.Date] = f => f.ValueDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        [AzureDi.DocumentFieldType.Time] = f => f.ValueTime?.ToString("c", CultureInfo.InvariantCulture),
        [AzureDi.DocumentFieldType.Double] = f => f.ValueDouble?.ToString(CultureInfo.InvariantCulture),
        [AzureDi.DocumentFieldType.Int64] = f => f.ValueInt64?.ToString(CultureInfo.InvariantCulture),
        [AzureDi.DocumentFieldType.Boolean] = f => f.ValueBoolean is { } b ? (b ? "true" : "false") : null,
        [AzureDi.DocumentFieldType.PhoneNumber] = f => f.ValuePhoneNumber,
        [AzureDi.DocumentFieldType.CountryRegion] = f => f.ValueCountryRegion,
        [AzureDi.DocumentFieldType.SelectionMark] = f => f.ValueSelectionMark?.ToString(),
        [AzureDi.DocumentFieldType.Signature] = f => f.ValueSignature?.ToString(),
        [AzureDi.DocumentFieldType.SelectionGroup] = f => f.ValueSelectionGroup is { Count: > 0 } g ? string.Join(", ", g) : null,
    };

    public static DiAnalyseDto Projizieren(AzureDi.AnalyzeResult ergebnis, DateTimeOffset analysiertAm, decimal konfidenzSchwelle)
    {
        var seiten = ergebnis.Pages.ToDictionary(s => s.PageNumber);
        IReadOnlyDictionary<string, AzureDi.DocumentField>? dokumentFelder = ergebnis.Documents.FirstOrDefault()?.Fields;
        var felder = dokumentFelder ?? new Dictionary<string, AzureDi.DocumentField>();

        return new DiAnalyseDto(
            analysiertAm,
            ergebnis.ModelId,
            ergebnis.ApiVersion,
            konfidenzSchwelle,
            [.. ergebnis.Pages.Select(Seite)],
            [
                .. felder
                    .OrderBy(f => Rang.GetValueOrDefault(f.Key, int.MaxValue))
                    .ThenBy(f => f.Key, StringComparer.Ordinal)
                    .Select(f => Feld(f.Key, f.Key, f.Value, Zuordnung.GetValueOrDefault(f.Key), liste: null, oben: true, seiten)),
            ],
            [.. ergebnis.Tables.Select(t => Tabelle(t, seiten))],
            [.. ergebnis.Pages.SelectMany(s => s.Lines.Select(z => new DiZeileDto(z.Content, s.PageNumber, Polygon(z.Polygon, s))))]);
    }

    /// <param name="liste">Name der übernommenen Liste, zu der dieser Eintrag gehört (für die Unterfelder).</param>
    /// <param name="oben">Feld auf oberster Ebene: Seine Listeneinträge bekommen <see cref="Eintraege"/>.</param>
    private static DiFeldDto Feld(
        string name,
        string pfad,
        AzureDi.DocumentField feld,
        string? verwendetFuer,
        string? liste,
        bool oben,
        Dictionary<int, AzureDi.DocumentPage> seiten)
    {
        IReadOnlyList<DiFeldDto> kinder = [];
        if (feld.FieldType == AzureDi.DocumentFieldType.List)
        {
            kinder =
            [
                .. feld.ValueList.Select((eintrag, i) => Feld(
                    $"[{i}]",
                    $"{pfad}[{i}]",
                    eintrag,
                    oben ? Eintraege.GetValueOrDefault(name) : null,
                    oben ? name : null,
                    oben: false,
                    seiten)),
            ];
        }
        else if (feld.FieldType == AzureDi.DocumentFieldType.Dictionary)
        {
            kinder =
            [
                .. feld.ValueDictionary.OrderBy(k => k.Key, StringComparer.Ordinal).Select(k => Feld(
                    k.Key,
                    $"{pfad}.{k.Key}",
                    k.Value,
                    liste is null ? null : Unterfelder.GetValueOrDefault(liste)?.GetValueOrDefault(k.Key),
                    liste: null,
                    oben: false,
                    seiten)),
            ];
        }

        var (wert, details) = Wert(feld);
        return new DiFeldDto(
            name,
            pfad,
            Typ(feld.FieldType),
            feld.Content,
            wert,
            details,
            feld.Confidence is { } k ? Math.Round((double)k, 3) : null,
            Bereiche(feld.BoundingRegions, seiten),
            verwendetFuer,
            kinder);
    }

    private static string Typ(AzureDi.DocumentFieldType typ)
    {
        if (typ == AzureDi.DocumentFieldType.List)
        {
            return "list";
        }

        return typ == AzureDi.DocumentFieldType.Dictionary ? "dictionary" : typ.ToString().ToLowerInvariant();
    }

    private static (string? Wert, IReadOnlyList<DiWertDetailDto> Details) Wert(AzureDi.DocumentField feld)
    {
        if (feld.FieldType == AzureDi.DocumentFieldType.Currency && feld.ValueCurrency is { } geld)
        {
            var betrag = $"{geld.Amount.ToString("0.00##", CultureInfo.InvariantCulture)} {geld.CurrencyCode}".TrimEnd();
            return (betrag, Details(
                ("Amount", geld.Amount.ToString(CultureInfo.InvariantCulture)),
                ("CurrencyCode", geld.CurrencyCode),
                ("CurrencySymbol", geld.CurrencySymbol)));
        }

        if (feld.FieldType == AzureDi.DocumentFieldType.Address && feld.ValueAddress is { } a)
        {
            var text = Verbinden(
                ", ",
                a.PoBox,
                a.StreetAddress ?? Verbinden(" ", a.Road, a.HouseNumber),
                Verbinden(" ", a.PostalCode, a.City),
                a.State,
                a.CountryRegion);
            return (text, Details(
                ("HouseNumber", a.HouseNumber),
                ("Road", a.Road),
                ("PostalCode", a.PostalCode),
                ("City", a.City),
                ("State", a.State),
                ("CountryRegion", a.CountryRegion),
                ("StreetAddress", a.StreetAddress),
                ("Unit", a.Unit),
                ("CityDistrict", a.CityDistrict),
                ("StateDistrict", a.StateDistrict),
                ("Suburb", a.Suburb),
                ("House", a.House),
                ("Level", a.Level),
                ("PoBox", a.PoBox)));
        }

        var einfach = EinfacheWerte.TryGetValue(feld.FieldType, out var lesen) ? lesen(feld) : null;
        return (einfach, Array.Empty<DiWertDetailDto>());
    }

    private static IReadOnlyList<DiWertDetailDto> Details(params (string Schluessel, string? Wert)[] werte) =>
        [.. werte.Where(w => !string.IsNullOrWhiteSpace(w.Wert)).Select(w => new DiWertDetailDto(w.Schluessel, w.Wert!))];

    private static string? Verbinden(string trenner, params string?[] teile)
    {
        var text = string.Join(trenner, teile.Where(t => !string.IsNullOrWhiteSpace(t)));
        return text.Length == 0 ? null : text;
    }

    private static DiSeiteDto Seite(AzureDi.DocumentPage s) => new(
        s.PageNumber,
        Math.Round((double)(s.Width ?? 0), 4),
        Math.Round((double)(s.Height ?? 0), 4),
        s.Unit?.ToString() ?? "",
        Math.Round((double)(s.Angle ?? 0), 4));

    private static DiTabelleDto Tabelle(AzureDi.DocumentTable t, Dictionary<int, AzureDi.DocumentPage> seiten) => new(
        t.RowCount,
        t.ColumnCount,
        Bereiche(t.BoundingRegions, seiten),
        [
            .. t.Cells.Select(z => new DiZelleDto(
                z.RowIndex,
                z.ColumnIndex,
                z.RowSpan ?? 1,
                z.ColumnSpan ?? 1,
                z.Kind?.ToString() ?? "content",
                z.Content ?? "",
                Bereiche(z.BoundingRegions, seiten))),
        ]);

    /// <summary>Nur Bereiche auf bekannten Seiten; ohne Seitenmaße ist das Polygon leer.</summary>
    private static IReadOnlyList<DiBereichDto> Bereiche(
        IEnumerable<AzureDi.BoundingRegion> bereiche,
        Dictionary<int, AzureDi.DocumentPage> seiten) =>
        [
            .. bereiche
                .Where(b => seiten.ContainsKey(b.PageNumber))
                .Select(b => new DiBereichDto(b.PageNumber, Polygon(b.Polygon, seiten[b.PageNumber]))),
        ];

    private static IReadOnlyList<DiPunktDto> Polygon(IReadOnlyList<float> polygon, AzureDi.DocumentPage seite)
    {
        if (seite.Width is not > 0 || seite.Height is not > 0)
        {
            return [];
        }

        var breite = (double)seite.Width.Value;
        var hoehe = (double)seite.Height.Value;
        return
        [
            .. Enumerable.Range(0, polygon.Count / 2)
                .Select(i => new DiPunktDto(Normieren(polygon[2 * i], breite), Normieren(polygon[(2 * i) + 1], hoehe))),
        ];
    }

    private static double Normieren(float wert, double groesse) => Math.Round(Math.Clamp(wert / groesse, 0, 1), 5);
}

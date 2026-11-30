using Biber.Invoice.Domain.Enums;

namespace Biber.Invoice.Contracts.Dto.Belege;

/// <summary>Die gespeicherte XML einer E-Rechnung als Baum, beschriftet mit den Begriffen aus EN 16931.</summary>
/// <param name="Profil">CII: <c>GuidelineSpecifiedDocumentContextParameter/ID</c>, UBL: <c>CustomizationID</c>.</param>
/// <param name="Datei">Dateiname der gelesenen XML.</param>
/// <param name="Rolle"><c>EingebettetesXml</c> oder <c>Original</c>.</param>
/// <param name="Elemente">Anzahl der Elemente im Baum.</param>
public sealed record ERechnungInhaltDto(
    ERechnungSyntax Syntax,
    string? Profil,
    string Datei,
    DateiRolle Rolle,
    ERechnungBeschriftung Beschriftung,
    int Elemente,
    ERechnungKnotenDto Wurzel);

/// <summary>Ein Element der XML.</summary>
/// <param name="Pfad">Exakt im Format von KoSIT <c>xr:src</c>, z. B. <c>/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID</c>.</param>
/// <param name="Name">Name wie in der Datei, mit Präfix.</param>
/// <param name="Wert">Getrimmter Text bei Elementen ohne Kindelemente ("" wenn leer); sonst und bei Anhängen <c>null</c>.</param>
/// <param name="VerwendetFuer">Feld des Belegs, das aus diesem Element übernommen wird.</param>
public sealed record ERechnungKnotenDto(
    string Pfad,
    string Name,
    string? Wert,
    IReadOnlyList<ERechnungAttributDto> Attribute,
    IReadOnlyList<ERechnungBegriffDto> Begriffe,
    string? VerwendetFuer,
    ERechnungAnhangDto? Anhang,
    IReadOnlyList<ERechnungKnotenDto> Kinder);

/// <summary>Ein Attribut eines Elements (ohne xmlns-Deklarationen).</summary>
public sealed record ERechnungAttributDto(string Name, string Wert, IReadOnlyList<ERechnungBegriffDto> Begriffe);

/// <summary>Ein Begriff aus EN 16931, z. B. <c>BT-1</c> „Rechnungsnummer“ oder <c>BG-4</c> „Verkäufer“.</summary>
public sealed record ERechnungBegriffDto(string Id, string Bezeichnung);

/// <summary>Eingebettete Datei (Base64) statt Wert: dekodierte Größe, Dateiname und MIME-Typ aus den Attributen.</summary>
public sealed record ERechnungAnhangDto(long Bytes, string? Dateiname, string? MimeType);

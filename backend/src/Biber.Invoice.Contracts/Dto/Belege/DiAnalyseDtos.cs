namespace Biber.Invoice.Contracts.Dto.Belege;

/// <summary>
/// Was Document Intelligence auf dem Beleg erkannt hat, projiziert aus der gespeicherten Rohantwort.
/// Koordinaten sind auf 0..1 der Seite normiert (x nach rechts, y nach unten, ungedrehte Seite).
/// </summary>
public sealed record DiAnalyseDto(
    DateTimeOffset AnalysiertAm,
    string Modell,
    string? ApiVersion,
    decimal KonfidenzSchwelle,
    IReadOnlyList<DiSeiteDto> Seiten,
    IReadOnlyList<DiFeldDto> Felder,
    IReadOnlyList<DiTabelleDto> Tabellen,
    IReadOnlyList<DiZeileDto> Zeilen);

/// <summary>Seite in der Einheit der Analyse (<c>inch</c> bei PDF, <c>pixel</c> bei Bildern); Winkel in Grad.</summary>
public sealed record DiSeiteDto(int Nummer, double Breite, double Hoehe, string Einheit, double Winkel);

public sealed record DiPunktDto(double X, double Y);

public sealed record DiBereichDto(int Seite, IReadOnlyList<DiPunktDto> Polygon);

/// <summary>Bestandteil eines zusammengesetzten Werts (Betrag, Anschrift), Schlüssel wie bei DI.</summary>
public sealed record DiWertDetailDto(string Schluessel, string Wert);

/// <summary>
/// Ein erkanntes Feld. <see cref="Text"/> ist der Text auf dem Beleg, <see cref="Wert"/> der gelesene Wert,
/// <see cref="VerwendetFuer"/> das Feld der App, in das der Wert übernommen wird (<c>null</c>: nicht übernommen).
/// </summary>
public sealed record DiFeldDto(
    string Name,
    string Pfad,
    string Typ,
    string? Text,
    string? Wert,
    IReadOnlyList<DiWertDetailDto> WertDetails,
    double? Konfidenz,
    IReadOnlyList<DiBereichDto> Bereiche,
    string? VerwendetFuer,
    IReadOnlyList<DiFeldDto> Kinder);

public sealed record DiTabelleDto(int Zeilen, int Spalten, IReadOnlyList<DiBereichDto> Bereiche, IReadOnlyList<DiZelleDto> Zellen);

public sealed record DiZelleDto(int Zeile, int Spalte, int ZeilenSpan, int SpaltenSpan, string Art, string Text, IReadOnlyList<DiBereichDto> Bereiche);

public sealed record DiZeileDto(string Text, int Seite, IReadOnlyList<DiPunktDto> Polygon);

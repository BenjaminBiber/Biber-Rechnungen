using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;

namespace Biber.Invoice.Contracts.Dto.Auswertung;

public enum AuswertungKennzahl
{
    Brutto,
    Netto,
    Steuer,
    Anzahl,
    DurchschnittBrutto,
}

public enum AuswertungGruppierung
{
    Keine,
    Monat,
    Quartal,
    Jahr,
    Kategorie,
    Oberkategorie,
    Korrespondent,
    Tag,
    Zahlstatus,
    Belegart,
}

/// <summary><see cref="Dashboard"/> folgt dem Umschalter im Seitenkopf; alle anderen beziehen sich auf den Stichtag.</summary>
public enum AuswertungZeitraum
{
    Dashboard,
    Monat,
    Quartal,
    Jahr,
    JahrBisStichtag,
    Letzte12Monate,
    Vorjahr,
    Gesamt,
}

public enum AuswertungAnzeige
{
    Zahl,
    Balken,
    Linie,
    Ring,
    Rangliste,
    Tabelle,
}

/// <summary>Umschalter im Seitenkopf des Dashboards.</summary>
public enum DashboardZeitraum
{
    Monat,
    Quartal,
    Jahr,
}

/// <summary>Filter einer Auswertungs-Kachel. <see cref="Richtung"/> <c>null</c> = beide Richtungen.</summary>
public sealed record AuswertungFilterDto
{
    public Richtung? Richtung { get; init; } = Domain.Enums.Richtung.Eingang;
    public Belegart[] Belegarten { get; init; } = [];
    public BelegAnsicht Ansicht { get; init; } = BelegAnsicht.Alle;
    public Zahlstatus? Zahlstatus { get; init; }
    public Guid[] KategorieIds { get; init; } = [];
    public Guid[] KorrespondentIds { get; init; } = [];
    public Guid[] TagIds { get; init; } = [];
}

/// <summary>Definition einer Auswertungs-Kachel: Kennzahl × Gruppierung × Zeitraum × Filter × Anzeigeart.</summary>
public sealed record AuswertungKachelDto
{
    public AuswertungKennzahl Kennzahl { get; init; } = AuswertungKennzahl.Brutto;
    public AuswertungKennzahl? Nebenkennzahl { get; init; }
    public AuswertungGruppierung Gruppierung { get; init; } = AuswertungGruppierung.Keine;
    public AuswertungGruppierung? Unterteilung { get; init; }
    public AuswertungZeitraum Zeitraum { get; init; } = AuswertungZeitraum.Dashboard;
    public bool VergleichVorjahr { get; init; }
    public int? Limit { get; init; }
    public bool LeereGruppeAusblenden { get; init; }
    public AuswertungFilterDto Filter { get; init; } = new();
    public AuswertungAnzeige Anzeige { get; init; } = AuswertungAnzeige.Zahl;
}

/// <summary>Abfrage einer Kachel; <see cref="Zeitraum"/> und <see cref="Jahr"/> sind die Wahl im Seitenkopf.</summary>
public sealed record AuswertungAbfrageDto
{
    public AuswertungKachelDto Kachel { get; init; } = new();
    public DashboardZeitraum Zeitraum { get; init; } = DashboardZeitraum.Monat;

    /// <summary><c>null</c> = laufendes Jahr. <see cref="Stichtag"/> geht vor.</summary>
    public int? Jahr { get; init; }

    /// <summary>
    /// Bezugszeitpunkt der Zeitraumwahl, z. B. der letzte Tag des gewählten Monats. Liegt er nach heute, gilt heute.
    /// <c>null</c> = aus <see cref="Jahr"/> abgeleitet (heute im laufenden Jahr, sonst der 31.12.).
    /// </summary>
    public DateOnly? Stichtag { get; init; }
}

/// <summary>
/// Ergebnis einer Auswertung. <see cref="Summe"/> ist die Kennzahl über die ganze Menge (auch bei
/// <see cref="Mehrfachzuordnung"/>, wo die Zeilen zusammen mehr ergeben). <see cref="Verlauf"/> gibt es nur bei
/// Zahl-Kacheln mit Zeitbezug.
/// </summary>
public sealed record AuswertungErgebnisDto(
    AuswertungsZeitraumDto Zeitraum,
    AuswertungZeileDto[] Zeilen,
    decimal Summe,
    decimal? SummeVorjahr,
    decimal? AenderungProzent,
    int AnzahlBelege,
    bool Mehrfachzuordnung,
    string[] Hinweise,
    AuswertungVerlaufDto? Verlauf);

/// <summary>
/// Monatsreihe der Kennzahl mit demselben Filter für die Verlaufskurve einer Zahl-Kachel. <see cref="Aufgelaufen"/>:
/// jeder Punkt enthält alle Monate seit Jahresbeginn (Zeiträume ab dem 1. Januar); sonst ein Wert je Monat.
/// </summary>
public sealed record AuswertungVerlaufDto(bool Aufgelaufen, AuswertungVerlaufPunktDto[] Punkte);

/// <summary>Ein Punkt der Verlaufskurve; <see cref="Monat"/> im Format <c>yyyy-MM</c>.</summary>
public sealed record AuswertungVerlaufPunktDto(string Monat, decimal Wert);

/// <summary>Vom Server aufgelöster Zeitraum; <c>null</c>-Grenzen bei „Gesamt".</summary>
public sealed record AuswertungsZeitraumDto(DateOnly? Von, DateOnly? Bis, string Bezeichnung, string? Vergleichsbezeichnung);

/// <summary>
/// Zeile einer Auswertung. <see cref="Schluessel"/> ist <c>yyyy-MM</c>, <c>yyyy-Qn</c>, <c>yyyy</c>, eine ID, ein
/// Enum-Name oder <c>ohne</c>/<c>sonstige</c>/<c>gesamt</c>. <see cref="Farbe"/> gibt es nur für Kategorien.
/// </summary>
public sealed record AuswertungZeileDto(
    string Schluessel,
    string Bezeichnung,
    Guid? Id,
    string? Farbe,
    LogoDto? Logo,
    decimal Wert,
    decimal? Nebenwert,
    decimal? Vorjahr,
    int AnzahlBelege,
    AuswertungTeilDto[] Teile);

/// <summary>Anteil einer Unterteilung an einer Zeile.</summary>
public sealed record AuswertungTeilDto(string Schluessel, string Bezeichnung, Guid? Id, string? Farbe, decimal Wert);

/// <summary>Art einer Kachel: Auswertung (Abfrage-Engine) oder Fertigkachel (bestehende Spezialkarte).</summary>
public enum KachelArt
{
    Auswertung,
    Fertig,
}

/// <summary>Die heutigen Spezialkarten als Fertigkacheln. Neue Werte nur anhängen.</summary>
public enum FertigKachel
{
    ZuPruefenListe,
    OffenUndUeberfaellig,
    Skonto,
    Preisaenderungen,
    Vorsteuer,
    AblageUndSicherung,
    DiVerbrauch,
}

/// <summary>Position und Größe im 12-Spalten-Raster: <see cref="B"/> Breite in Spalten, <see cref="H"/> Höhe in Zeilen.</summary>
public sealed record KachelLayoutDto(int X, int Y, int B, int H);

/// <summary>
/// Eine Kachel. Bei <see cref="KachelArt.Auswertung"/> ist <see cref="Auswertung"/> gesetzt, bei
/// <see cref="KachelArt.Fertig"/> ist es <see cref="Fertig"/>; das jeweils andere ist <c>null</c>.
/// </summary>
public sealed record KachelDto(
    Guid Id,
    string Titel,
    KachelArt Art,
    KachelLayoutDto Layout,
    AuswertungKachelDto? Auswertung,
    FertigKachel? Fertig);

/// <summary>
/// Eines der beiden Dashboards (Desktop oder Handy, <see cref="IstMobil"/>) mit allen lesbaren Kacheln.
/// <see cref="UebersprungeneKacheln"/> zählt gespeicherte Kacheln, die sich nicht lesen ließen oder gegen die Regeln
/// verstoßen; sie fehlen in <see cref="Kacheln"/>.
/// </summary>
public sealed record DashboardDefinitionDto(
    Guid Id,
    bool IstMobil,
    int Version,
    KachelDto[] Kacheln,
    int UebersprungeneKacheln);

/// <summary>Body von PUT. <see cref="Version"/> ist die geladene Version.</summary>
public sealed record DashboardSpeichernDto(int Version, KachelDto[] Kacheln);

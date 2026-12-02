using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using A = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungAnzeige;
using G = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungGruppierung;
using K = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungKennzahl;
using Z = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungZeitraum;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>„Überblick" und „Mobil" – entstehen beim ersten Lesen, solange es kein Dashboard gibt.</summary>
public static class StandardDashboards
{
    public const string Ueberblick = "Überblick";
    public const string Mobil = "Mobil";

    private static readonly AuswertungFilterDto NurRechnungen = new() { Belegarten = [Belegart.Rechnung] };

    private static readonly AuswertungKachelDto KostenProMonat =
        new() { Gruppierung = G.Monat, Zeitraum = Z.Jahr, VergleichVorjahr = true, Anzeige = A.Balken };

    public static Dashboard[] Erzeugen(DateTimeOffset jetzt) =>
    [
        Neu(Ueberblick, 0, istMobil: false, jetzt,
        [
            Kachel("Kosten", 0, 0, 2, 2, new AuswertungKachelDto { VergleichVorjahr = true }),
            Kachel("Kosten im Jahr", 2, 0, 2, 2, new AuswertungKachelDto { Zeitraum = Z.JahrBisStichtag, VergleichVorjahr = true }),
            Kachel("Offen", 4, 0, 2, 2, Stand(BelegAnsicht.Offen)),
            Kachel("Überfällig", 6, 0, 2, 2, Stand(BelegAnsicht.Ueberfaellig)),
            Kachel("Inbox", 8, 0, 2, 2, Zaehler(BelegAnsicht.Inbox)),
            Kachel("Zu prüfen", 10, 0, 2, 2, Zaehler(BelegAnsicht.ZuPruefen)),
            Kachel("Gesamtkosten pro Monat", 0, 2, 8, 5, KostenProMonat with { Unterteilung = G.Kategorie }),
            Kachel("Top-Korrespondenten", 8, 2, 4, 5, new AuswertungKachelDto
            {
                Gruppierung = G.Korrespondent,
                Zeitraum = Z.Jahr,
                Limit = 5,
                LeereGruppeAusblenden = true,
                Anzeige = A.Rangliste,
            }),
            Kachel("Zu prüfen", 0, 7, 4, 5, FertigKachel.ZuPruefenListe),
            Kachel("Offen und überfällig", 4, 7, 4, 5, FertigKachel.OffenUndUeberfaellig),
            Kachel("Skonto", 8, 7, 4, 5, FertigKachel.Skonto),
            Kachel("Ablage und Sicherung", 0, 12, 4, 5, FertigKachel.AblageUndSicherung),
            Kachel("Preisänderungen", 4, 12, 4, 5, FertigKachel.Preisaenderungen),
            Kachel("Vorsteuer", 8, 12, 4, 5, FertigKachel.Vorsteuer),
            Kachel("Document Intelligence", 0, 17, 4, 3, FertigKachel.DiVerbrauch),
        ]),
        Neu(Mobil, 1, istMobil: true, jetzt,
        [
            Kachel("Inbox", 0, 0, 6, 2, Zaehler(BelegAnsicht.Inbox)),
            Kachel("Zu prüfen", 6, 0, 6, 2, Zaehler(BelegAnsicht.ZuPruefen)),
            Kachel("Offen", 0, 2, 6, 2, Stand(BelegAnsicht.Offen)),
            Kachel("Überfällig", 6, 2, 6, 2, Stand(BelegAnsicht.Ueberfaellig)),
            Kachel("Gesamtkosten pro Monat", 0, 4, 12, 5, KostenProMonat),
            Kachel("Zu prüfen", 0, 9, 12, 5, FertigKachel.ZuPruefenListe),
        ]),
    ];

    /// <summary>Offene bzw. überfällige Rechnungen: Brutto mit Anzahl als Nebenkennzahl, ohne Zeitgrenze.</summary>
    private static AuswertungKachelDto Stand(BelegAnsicht ansicht) => new()
    {
        Kennzahl = K.Brutto,
        Nebenkennzahl = K.Anzahl,
        Zeitraum = Z.Gesamt,
        Filter = NurRechnungen with { Ansicht = ansicht },
    };

    /// <summary>Zähler wie im festen Dashboard: beide Richtungen.</summary>
    private static AuswertungKachelDto Zaehler(BelegAnsicht ansicht) => new()
    {
        Kennzahl = K.Anzahl,
        Zeitraum = Z.Gesamt,
        Filter = new() { Richtung = null, Ansicht = ansicht },
    };

    private static KachelDto Kachel(string titel, int x, int y, int b, int h, AuswertungKachelDto auswertung) =>
        new(Guid.NewGuid(), titel, KachelArt.Auswertung, new(x, y, b, h), auswertung, null);

    private static KachelDto Kachel(string titel, int x, int y, int b, int h, FertigKachel fertig) =>
        new(Guid.NewGuid(), titel, KachelArt.Fertig, new(x, y, b, h), null, fertig);

    private static Dashboard Neu(string name, int reihenfolge, bool istMobil, DateTimeOffset jetzt, KachelDto[] kacheln) => new()
    {
        Id = Guid.NewGuid(),
        Name = name,
        Reihenfolge = reihenfolge,
        IstMobil = istMobil,
        Version = 1,
        Definition = DashboardDefinition.Schreiben(kacheln),
        GeaendertAm = jetzt,
    };
}

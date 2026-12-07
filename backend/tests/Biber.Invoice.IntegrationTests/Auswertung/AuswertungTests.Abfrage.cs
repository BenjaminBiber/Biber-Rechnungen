using System.Net;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.Extensions.DependencyInjection;
using G = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungGruppierung;
using K = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungKennzahl;
using Z = Biber.Invoice.Contracts.Dto.Auswertung.AuswertungZeitraum;

namespace Biber.Invoice.IntegrationTests.Auswertung;

/// <summary>
/// Abfrage-Engine gegen denselben Bestand. Die Gleichwertigkeitstests belegen, dass die Standard-Kacheln des
/// Baukastens dieselben Zahlen liefern wie das feste <see cref="DashboardDto"/>.
/// </summary>
public sealed partial class AuswertungTests
{
    private static readonly AuswertungFilterDto NurRechnungen = new() { Belegarten = [Belegart.Rechnung] };

    [Fact]
    public async Task Abfrage_Kosten_des_Monats_entspricht_dem_Dashboard()
    {
        var ergebnis = await AbfrageAsync(new() { VergleichVorjahr = true });
        var dashboard = await DashboardAsync("Monat");

        ergebnis.Zeitraum.ShouldBe(new AuswertungsZeitraumDto(new(2026, 11, 1), new(2026, 11, 30), "November 2026", "Nov 2025"));
        ergebnis.Summe.ShouldBe(320.00m);
        ergebnis.SummeVorjahr.ShouldBe(200.00m);
        ergebnis.AenderungProzent.ShouldBe(60.0m);
        ergebnis.AnzahlBelege.ShouldBe(4);
        ergebnis.Mehrfachzuordnung.ShouldBeFalse();
        ergebnis.Hinweise.ShouldBeEmpty();
        ergebnis.Zeilen.ShouldBe([new AuswertungZeileDto("gesamt", "Gesamt", null, null, null, 320.00m, null, 200.00m, 4, [])]);
        Kennzahl(ergebnis).ShouldBe(dashboard.Kosten);
    }

    [Fact]
    public async Task Abfrage_Kosten_des_Quartals_und_des_Jahres_entsprechen_dem_Dashboard()
    {
        var quartal = await AbfrageAsync(new() { VergleichVorjahr = true }, DashboardZeitraum.Quartal);
        var jahr = await AbfrageAsync(new() { VergleichVorjahr = true }, DashboardZeitraum.Jahr);

        Kennzahl(quartal).ShouldBe(new DashboardKennzahlDto(5, 720.00m, 140.0m, "Q4 2025", null));
        Kennzahl(quartal).ShouldBe((await DashboardAsync("Quartal")).Kosten);
        Kennzahl(jahr).ShouldBe(new DashboardKennzahlDto(9, 2050.00m, 133.0m, "2025", null));
        Kennzahl(jahr).ShouldBe((await DashboardAsync("Jahr")).Kosten);
    }

    [Fact]
    public async Task Abfrage_Jahr_bis_Stichtag_entspricht_dem_Dashboard()
    {
        var ergebnis = await AbfrageAsync(new() { Zeitraum = Z.JahrBisStichtag, VergleichVorjahr = true });

        ergebnis.Zeitraum.ShouldBe(new AuswertungsZeitraumDto(new(2026, 1, 1), new(2026, 11, 23), "Jan–Nov 2026", "Jan–Nov 2025"));
        Kennzahl(ergebnis).ShouldBe(new DashboardKennzahlDto(8, 1650.00m, 111.5m, "Jan–Nov 2025", null));
        Kennzahl(ergebnis).ShouldBe((await DashboardAsync("Monat")).KostenJahr);
    }

    [Fact]
    public async Task Abfrage_vergangenes_Jahr_nimmt_den_Dezember_als_Stichtag()
    {
        var monat = await AbfrageAsync(new() { VergleichVorjahr = true }, jahr: 2025);
        var jahrBisStichtag = await AbfrageAsync(new() { Zeitraum = Z.JahrBisStichtag, VergleichVorjahr = true }, jahr: 2025);
        var dashboard = await DashboardAsync("Monat", 2025);

        monat.SummeVorjahr.ShouldBe(0m);
        Kennzahl(monat).ShouldBe(new DashboardKennzahlDto(1, 100.00m, null, "Dez 2024", null));
        Kennzahl(monat).ShouldBe(dashboard.Kosten);
        Kennzahl(jahrBisStichtag).ShouldBe(new DashboardKennzahlDto(4, 880.00m, null, "Jan–Dez 2024", null));
        Kennzahl(jahrBisStichtag).ShouldBe(dashboard.KostenJahr);
    }

    [Fact]
    public async Task Abfrage_ohne_Vorjahresvergleich_liefert_keine_Vergleichswerte()
    {
        var ergebnis = await AbfrageAsync(new());

        ergebnis.SummeVorjahr.ShouldBeNull();
        ergebnis.AenderungProzent.ShouldBeNull();
        ergebnis.Zeitraum.Vergleichsbezeichnung.ShouldBeNull();
        ergebnis.Zeilen[0].Vorjahr.ShouldBeNull();
    }

    [Fact]
    public async Task Abfrage_Offen_Ueberfaellig_und_Wird_eingezogen_entsprechen_dem_Dashboard()
    {
        var dashboard = await DashboardAsync("Monat");
        var offen = await AbfrageAsync(Stand(NurRechnungen with { Ansicht = BelegAnsicht.Offen }));
        var ueberfaellig = await AbfrageAsync(Stand(NurRechnungen with { Ansicht = BelegAnsicht.Ueberfaellig }));
        var eingezogen = await AbfrageAsync(Stand(NurRechnungen with { Zahlstatus = Zahlstatus.WirdEingezogen }));

        offen.Zeitraum.ShouldBe(new AuswertungsZeitraumDto(null, null, "Gesamt", null));
        (offen.Summe, offen.AnzahlBelege, offen.Zeilen[0].Nebenwert).ShouldBe((380.00m, 3, 3m));
        (offen.AnzahlBelege, (decimal?)offen.Summe).ShouldBe((dashboard.Offen.Anzahl, dashboard.Offen.Betrag));
        (ueberfaellig.Summe, ueberfaellig.AnzahlBelege).ShouldBe((180.00m, 2));
        (ueberfaellig.AnzahlBelege, (decimal?)ueberfaellig.Summe).ShouldBe((dashboard.Ueberfaellig.Anzahl, dashboard.Ueberfaellig.Betrag));
        (eingezogen.Summe, eingezogen.AnzahlBelege).ShouldBe((0m, 0));
        (eingezogen.AnzahlBelege, (decimal?)eingezogen.Summe).ShouldBe((dashboard.WirdEingezogen.Anzahl, dashboard.WirdEingezogen.Betrag));

        static AuswertungKachelDto Stand(AuswertungFilterDto filter) =>
            new() { Kennzahl = K.Brutto, Nebenkennzahl = K.Anzahl, Zeitraum = Z.Gesamt, Filter = filter };
    }

    [Fact]
    public async Task Abfrage_Inbox_und_zu_pruefen_entsprechen_dem_Dashboard()
    {
        var dashboard = await DashboardAsync("Monat");
        var inbox = await AbfrageAsync(Zaehler(BelegAnsicht.Inbox));
        var zuPruefen = await AbfrageAsync(Zaehler(BelegAnsicht.ZuPruefen));

        inbox.Summe.ShouldBe(2m);
        inbox.AnzahlBelege.ShouldBe(dashboard.Inbox.Anzahl);
        zuPruefen.Summe.ShouldBe(2m);
        zuPruefen.AnzahlBelege.ShouldBe(dashboard.ZuPruefen.Anzahl);

        // Beide Richtungen, wie die Zähler des Dashboards.
        static AuswertungKachelDto Zaehler(BelegAnsicht ansicht) =>
            new() { Kennzahl = K.Anzahl, Zeitraum = Z.Gesamt, Filter = new() { Richtung = null, Ansicht = ansicht } };
    }

    [Fact]
    public async Task Abfrage_Anzahl_zaehlt_Fremdwaehrung_nur_ohne_Betrag()
    {
        // November 2026: vier EUR-Belege und ein fertiger USD-Beleg; Dublette und unfertiger Beleg zählen nie.
        (await AbfrageAsync(new() { Kennzahl = K.Anzahl })).Summe.ShouldBe(5m);
        (await AbfrageAsync(new() { Kennzahl = K.Anzahl, Nebenkennzahl = K.Brutto })).Summe.ShouldBe(4m);
    }

    [Fact]
    public async Task Abfrage_Durchschnitt_ist_Summe_durch_Anzahl()
    {
        (await AbfrageAsync(new() { Kennzahl = K.DurchschnittBrutto })).Summe.ShouldBe(80.00m);
    }

    [Fact]
    public async Task Abfrage_Richtung_Eingang_ist_die_Vorgabe()
    {
        var ausgang = Testdaten.Beleg(rechnungsdatum: new DateOnly(2026, 11, 12), brutto: 500m);
        ausgang.Richtung = Richtung.Ausgang;
        await fabrik.SpeichernAsync(ausgang);

        (await AbfrageAsync(new())).Summe.ShouldBe(320.00m);
        (await AbfrageAsync(new() { Filter = new() { Richtung = Richtung.Ausgang } })).Summe.ShouldBe(500.00m);
        (await AbfrageAsync(new() { Filter = new() { Richtung = null } })).Summe.ShouldBe(820.00m);
    }

    [Fact]
    public async Task Abfrage_nach_Monat_mit_Netto_und_Steuer_ist_lueckenlos()
    {
        var ergebnis = await AbfrageAsync(new()
        {
            Kennzahl = K.Netto,
            Nebenkennzahl = K.Steuer,
            Gruppierung = G.Monat,
            Zeitraum = Z.JahrBisStichtag,
            Anzeige = AuswertungAnzeige.Tabelle,
        });

        ergebnis.Zeilen.Select(z => z.Schluessel).ShouldBe(Enumerable.Range(1, 11).Select(m => $"2026-{m:D2}"));
        ergebnis.Zeilen[0].Bezeichnung.ShouldBe("Januar 2026");
        ergebnis.Zeilen.Select(z => z.Wert).ShouldBe([50.42m, 16.81m, 840.34m, 0m, 0m, 210.08m, 0m, 0m, 0m, 0m, 268.91m]);
        ergebnis.Zeilen.Select(z => z.Nebenwert).ShouldBe([9.58m, 3.19m, 159.66m, 0m, 0m, 39.92m, 0m, 0m, 0m, 0m, 51.09m]);
        ergebnis.Zeilen.Select(z => z.AnzahlBelege).ShouldBe([1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 4]);
        ergebnis.Summe.ShouldBe(1386.56m);
        ergebnis.AnzahlBelege.ShouldBe(8);
    }

    [Fact]
    public async Task Abfrage_Kosten_pro_Monat_mit_Vorjahr_entspricht_dem_Dashboard()
    {
        var ergebnis = await AbfrageAsync(new()
        {
            Gruppierung = G.Monat,
            Zeitraum = Z.Jahr,
            VergleichVorjahr = true,
            Anzeige = AuswertungAnzeige.Balken,
        });
        var monate = (await DashboardAsync("Monat")).KostenProMonat;

        ergebnis.Zeilen.Select(z => z.Schluessel).ShouldBe(monate.Select(m => m.Monat));
        ergebnis.Zeilen.Select(z => z.Wert).ShouldBe([60m, 20m, 1000m, 0m, 0m, 250m, 0m, 0m, 0m, 0m, 320m, 400m]);
        ergebnis.Zeilen.Select(z => z.Wert).ShouldBe(monate.Select(m => m.Summe));
        ergebnis.Zeilen.Select(z => z.Vorjahr).ShouldBe([0m, 0m, 500m, 0m, 0m, 80m, 0m, 0m, 0m, 0m, 200m, 100m]);
        ergebnis.Zeilen.Select(z => z.Vorjahr).ShouldBe(monate.Select(m => (decimal?)m.SummeVorjahr));
        ergebnis.Summe.ShouldBe(2050.00m);
        ergebnis.SummeVorjahr.ShouldBe(880.00m);
    }

    [Fact]
    public async Task Abfrage_nach_Quartal_und_nach_Jahr()
    {
        var quartale = await AbfrageAsync(new() { Gruppierung = G.Quartal, Zeitraum = Z.Jahr, Anzeige = AuswertungAnzeige.Balken });
        var jahre = await AbfrageAsync(new() { Gruppierung = G.Jahr, Zeitraum = Z.Gesamt, Anzeige = AuswertungAnzeige.Balken });

        quartale.Zeilen.Select(z => (z.Schluessel, z.Bezeichnung, z.Wert)).ShouldBe(
        [
            ("2026-Q1", "Q1 2026", 1080m),
            ("2026-Q2", "Q2 2026", 250m),
            ("2026-Q3", "Q3 2026", 0m),
            ("2026-Q4", "Q4 2026", 720m),
        ]);
        jahre.Zeilen.Select(z => (z.Schluessel, z.Bezeichnung, z.Wert)).ShouldBe([("2025", "2025", 880m), ("2026", "2026", 2050m)]);
    }

    [Fact]
    public async Task Abfrage_mit_unzulaessiger_Definition_wirft()
    {
        var kachel = new AuswertungKachelDto { Anzeige = AuswertungAnzeige.Zahl, Gruppierung = G.Monat };

        await Should.ThrowAsync<ArgumentException>(() => AbfrageAsync(kachel));
    }

    [Fact]
    public async Task Abfrage_nach_Kategorie()
    {
        var ergebnis = await AbfrageAsync(Jahr(G.Kategorie));

        ergebnis.Zeilen.ShouldBe(
        [
            new AuswertungZeileDto(_buero.Id.ToString(), "Büro", _buero.Id, "#1F6FEB", null, 1490m, null, null, 5, []),
            new AuswertungZeileDto(_software.Id.ToString(), "Software", _software.Id, "#7C3AED", null, 510m, null, null, 3, []),
            new AuswertungZeileDto("ohne", "Ohne Kategorie", null, "#9AA1AD", null, 50m, null, null, 1, []),
        ]);
        ergebnis.Summe.ShouldBe(2050m);
    }

    [Fact]
    public async Task Abfrage_leere_Gruppe_ausblenden_laesst_die_Summe_unveraendert()
    {
        var ergebnis = await AbfrageAsync(Jahr(G.Kategorie) with { LeereGruppeAusblenden = true });

        ergebnis.Zeilen.Select(z => z.Bezeichnung).ShouldBe(["Büro", "Software"]);
        ergebnis.Summe.ShouldBe(2050m);
    }

    [Fact]
    public async Task Abfrage_nach_Kategorie_und_Oberkategorie_mit_Unterkategorie()
    {
        var druck = Testdaten.Kategorie("Druck", "#0E7490");
        druck.ElternId = _buero.Id;
        await fabrik.SpeichernAsync(druck);
        await fabrik.SpeichernAsync(Testdaten.Beleg(rechnungsdatum: new DateOnly(2026, 11, 12), brutto: 40m, kategorieId: druck.Id));

        var kategorien = await AbfrageAsync(Jahr(G.Kategorie));
        var oberkategorien = await AbfrageAsync(Jahr(G.Oberkategorie));

        kategorien.Zeilen.Select(z => (z.Bezeichnung, z.Farbe, z.Wert)).ShouldContain(("Büro › Druck", "#0E7490", 40m));
        kategorien.Zeilen.Single(z => z.Id == _buero.Id).Wert.ShouldBe(1490m);
        oberkategorien.Zeilen.Select(z => (z.Bezeichnung, z.Wert, z.AnzahlBelege)).ShouldBe(
        [
            ("Büro", 1530m, 6),
            ("Software", 510m, 3),
            ("Ohne Kategorie", 50m, 1),
        ]);
    }

    [Fact]
    public async Task Abfrage_Top_Korrespondenten_entspricht_dem_Dashboard_plus_Sonstige()
    {
        var ergebnis = await AbfrageAsync(Jahr(G.Korrespondent) with { Limit = 5, LeereGruppeAusblenden = true, Anzeige = AuswertungAnzeige.Rangliste });
        var top = (await DashboardAsync("Monat")).TopKorrespondenten;

        ergebnis.Zeilen.Select(z => (z.Bezeichnung, z.Wert, z.AnzahlBelege)).ShouldBe(
        [
            ("Gamma KG", 1000m, 1),
            ("Epsilon SE", 400m, 1),
            ("Alpha GmbH", 300m, 2),
            ("Delta OHG", 250m, 1),
            ("Zeta UG", 60m, 1),
            ("Sonstige", 40m, 3),
        ]);
        ergebnis.Zeilen.Take(5).Select(z => (z.Id, z.Bezeichnung, z.Wert, z.AnzahlBelege, z.Logo))
            .ShouldBe(top.Select(t => ((Guid?)t.Korrespondent.Id, t.Korrespondent.Name, t.Summe, t.AnzahlBelege, (Contracts.Dto.LogoDto?)t.Logo)));
        ergebnis.Zeilen[5].Schluessel.ShouldBe("sonstige");
        ergebnis.Zeilen[5].Id.ShouldBeNull();
    }

    [Fact]
    public async Task Abfrage_nach_Korrespondent_mit_Vorjahr()
    {
        var ergebnis = await AbfrageAsync(Jahr(G.Korrespondent) with { VergleichVorjahr = true });

        ergebnis.Zeilen.Single(z => z.Id == _gamma.Id).Vorjahr.ShouldBe(500m);
        ergebnis.Zeilen.Single(z => z.Id == _alpha.Id).Vorjahr.ShouldBe(300m);
        ergebnis.Zeilen.Single(z => z.Id == _delta.Id).Vorjahr.ShouldBe(0m);
    }

    [Fact]
    public async Task Abfrage_nach_Zahlstatus()
    {
        var betraege = await AbfrageAsync(Jahr(G.Zahlstatus));
        var anzahlen = await AbfrageAsync(Jahr(G.Zahlstatus) with { Kennzahl = K.Anzahl });

        betraege.Zeilen.Select(z => (z.Schluessel, z.Bezeichnung, z.Wert, z.AnzahlBelege)).ShouldBe(
        [
            ("Bezahlt", "Bezahlt", 1780m, 6),
            ("Offen", "Offen", 170m, 2),
            ("Ueberfaellig", "Überfällig", 100m, 1),
        ]);
        betraege.Summe.ShouldBe(2050m);
        // Ohne Betrag zählt auch der überfällige USD-Beleg.
        anzahlen.Zeilen.Select(z => (z.Schluessel, z.Wert)).ShouldBe([("Bezahlt", 6m), ("Offen", 2m), ("Ueberfaellig", 2m)]);
    }

    [Fact]
    public async Task Abfrage_nach_Belegart()
    {
        var ergebnis = await AbfrageAsync(Jahr(G.Belegart));

        ergebnis.Zeilen.Select(z => (z.Schluessel, z.Bezeichnung, z.Wert, z.AnzahlBelege))
            .ShouldBe([("Rechnung", "Rechnung", 2080m, 8), ("Gutschrift", "Gutschrift", -30m, 1)]);
    }

    [Fact]
    public async Task Abfrage_nach_Tag_zaehlt_Belege_mehrfach_und_meldet_das()
    {
        var ergebnis = await AbfrageAsync(Jahr(G.Tag) with { Kennzahl = K.Anzahl });

        ergebnis.Mehrfachzuordnung.ShouldBeTrue();
        ergebnis.Zeilen[0].Id.ShouldBe(_bezahlt.Id);
        ergebnis.Zeilen[0].Wert.ShouldBe(6m);
        ergebnis.Zeilen.Single(z => z.Id == SystemIds.TagInbox).Wert.ShouldBe(2m);
        ergebnis.Zeilen.Single(z => z.Id == SystemIds.TagZuPruefen).Wert.ShouldBe(2m);
        ergebnis.Zeilen.Single(z => z.Schluessel == "ohne").ShouldBe(
            new AuswertungZeileDto("ohne", "Ohne Tag", null, null, null, 2m, null, null, 2, []));
        // Zehn Belege, zwölf Zuordnungen: Die Summe zählt jeden Beleg einmal.
        ergebnis.Summe.ShouldBe(10m);
        ergebnis.AnzahlBelege.ShouldBe(10);
    }

    [Fact]
    public async Task Abfrage_Kosten_pro_Monat_unterteilt_nach_Kategorie_entspricht_dem_Dashboard()
    {
        var ergebnis = await AbfrageAsync(new()
        {
            Gruppierung = G.Monat,
            Unterteilung = G.Kategorie,
            Zeitraum = Z.Jahr,
            Anzeige = AuswertungAnzeige.Balken,
        });
        var monate = (await DashboardAsync("Monat")).KostenProMonat;

        ergebnis.Zeilen[10].Teile.ShouldBe(
        [
            new AuswertungTeilDto(_software.Id.ToString(), "Software", _software.Id, "#7C3AED", 200m),
            new AuswertungTeilDto(_buero.Id.ToString(), "Büro", _buero.Id, "#1F6FEB", 70m),
            new AuswertungTeilDto("ohne", "Ohne Kategorie", null, "#9AA1AD", 50m),
        ]);
        ergebnis.Zeilen[3].Teile.ShouldBeEmpty();
        for (var i = 0; i < 12; i++)
        {
            ergebnis.Zeilen[i].Teile.Select(t => (t.Id, t.Farbe, t.Wert))
                .ShouldBe(monate[i].NachKategorie.Select(k => (k.Kategorie?.Id, (string?)k.Farbe, k.Summe)), monate[i].Monat);
        }
    }

    [Fact]
    public async Task Abfrage_Filter_nach_Stammdaten_und_Zahlstatus()
    {
        (await AbfrageAsync(Jahr(G.Keine) with { Filter = new() { KategorieIds = [_buero.Id] } })).Summe.ShouldBe(1490m);
        (await AbfrageAsync(Jahr(G.Keine) with { Filter = new() { KorrespondentIds = [_alpha.Id] } })).Summe.ShouldBe(300m);
        (await AbfrageAsync(Jahr(G.Keine) with { Filter = new() { TagIds = [_bezahlt.Id] } })).Summe.ShouldBe(1780m);
        (await AbfrageAsync(Jahr(G.Keine) with { Filter = new() { Zahlstatus = Zahlstatus.Bezahlt } })).Summe.ShouldBe(1780m);
    }

    [Fact]
    public async Task Abfrage_meldet_geloeschte_Stammdaten_im_Filter()
    {
        var ergebnis = await AbfrageAsync(Jahr(G.Keine) with
        {
            Filter = new() { KategorieIds = [Guid.NewGuid()], KorrespondentIds = [_alpha.Id, Guid.NewGuid()], TagIds = [Guid.NewGuid()] },
        });

        ergebnis.Summe.ShouldBe(0m);
        ergebnis.Hinweise.ShouldBe(
        [
            "Eine gefilterte Kategorie gibt es nicht mehr.",
            "Einen gefilterten Korrespondenten gibt es nicht mehr.",
            "Einen gefilterten Tag gibt es nicht mehr.",
        ]);
    }

    [Fact]
    public async Task Abfrage_Endpunkt_liefert_das_Ergebnis()
    {
        var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).PostJsonAsync(
            ApiRouten.Auswertung.Abfrage,
            new AuswertungAbfrageDto { Kachel = new() { VergleichVorjahr = true }, Zeitraum = DashboardZeitraum.Quartal, Jahr = 2026 });

        antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
        var ergebnis = (await antwort.Content.LesenAsync<AuswertungErgebnisDto>())!;
        ergebnis.Summe.ShouldBe(720.00m);
        ergebnis.Zeitraum.Vergleichsbezeichnung.ShouldBe("Q4 2025");
    }

    [Fact]
    public async Task Abfrage_Endpunkt_weist_unzulaessige_Definitionen_ab()
    {
        var client = fabrik.ErzeugeClient();
        var kombination = new AuswertungAbfrageDto { Kachel = new() { Anzeige = AuswertungAnzeige.Zahl, Gruppierung = G.Monat } };
        var jahr = new AuswertungAbfrageDto { Jahr = 1800 };

        var ersteAntwort = await client.PostJsonAsync(ApiRouten.Auswertung.Abfrage, kombination);
        var zweiteAntwort = await client.PostJsonAsync(ApiRouten.Auswertung.Abfrage, jahr);

        ersteAntwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ersteAntwort.Content.ReadAsStringAsync()).ShouldContain("kachel.anzeige");
        zweiteAntwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await zweiteAntwort.Content.ReadAsStringAsync()).ShouldContain("jahr");
    }

    [Theory]
    [InlineData("""{"kachel":null}""", "kachel")]
    [InlineData("""{"kachel":{"filter":null}}""", "kachel.filter")]
    [InlineData("""{"kachel":{"filter":{"tagIds":null}}}""", "kachel.filter")]
    public async Task Abfrage_Endpunkt_weist_ausdruecklich_leere_Teile_ab(string json, string schluessel)
    {
        using var inhalt = new StringContent(json, System.Text.Encoding.UTF8, "application/json");

        var antwort = await fabrik.ErzeugeClient().PostAsync(ApiRouten.Auswertung.Abfrage, inhalt);

        antwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await antwort.Content.ReadAsStringAsync()).ShouldContain($"\"{schluessel}\"");
    }

    [Fact]
    public async Task Abfrage_Endpunkt_verlangt_Anmeldung()
    {
        var antwort = await fabrik.ErzeugeAnonymenClient().PostJsonAsync(ApiRouten.Auswertung.Abfrage, new AuswertungAbfrageDto());

        antwort.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    private static AuswertungKachelDto Jahr(G gruppierung) =>
        new() { Gruppierung = gruppierung, Zeitraum = Z.Jahr, Anzeige = AuswertungAnzeige.Tabelle };

    private static DashboardKennzahlDto Kennzahl(AuswertungErgebnisDto ergebnis) =>
        new(ergebnis.AnzahlBelege, ergebnis.Summe, ergebnis.AenderungProzent, ergebnis.Zeitraum.Vergleichsbezeichnung, null);

    [Fact]
    public async Task Abfrage_Zahl_liefert_den_Monatsverlauf_der_letzten_zwoelf_Monate()
    {
        var ergebnis = await AbfrageAsync(new() { VergleichVorjahr = true });

        var verlauf = ergebnis.Verlauf.ShouldNotBeNull();
        verlauf.Aufgelaufen.ShouldBeFalse();
        verlauf.Punkte.Select(p => p.Monat).ShouldBe(
            ["2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
        verlauf.Punkte[^1].Wert.ShouldBe(ergebnis.Summe);
        // Januar bis November 2026 zusammen = Kosten im Jahr bis heute; der Dezember 2025 (100 €) kommt davor.
        verlauf.Punkte.Skip(1).Sum(p => p.Wert).ShouldBe(1650.00m);
        verlauf.Punkte[0].Wert.ShouldBe(100.00m);
    }

    [Fact]
    public async Task Abfrage_Jahr_bis_Stichtag_liefert_den_aufgelaufenen_Verlauf()
    {
        var ergebnis = await AbfrageAsync(new() { Zeitraum = Z.JahrBisStichtag });

        var verlauf = ergebnis.Verlauf.ShouldNotBeNull();
        verlauf.Aufgelaufen.ShouldBeTrue();
        verlauf.Punkte.Length.ShouldBe(11);
        verlauf.Punkte[0].Monat.ShouldBe("2026-01");
        verlauf.Punkte[^1].ShouldBe(new AuswertungVerlaufPunktDto("2026-11", 1650.00m));
        verlauf.Punkte.Select(p => p.Wert).ShouldBe(verlauf.Punkte.Select(p => p.Wert).Order());
    }

    [Fact]
    public async Task Abfrage_ohne_Zeitbezug_oder_als_Diagramm_hat_keinen_Verlauf()
    {
        (await AbfrageAsync(new() { Zeitraum = Z.Gesamt, Filter = NurRechnungen with { Ansicht = BelegAnsicht.Offen } }))
            .Verlauf.ShouldBeNull();
        (await AbfrageAsync(new() { Gruppierung = G.Monat, Zeitraum = Z.Jahr, Anzeige = AuswertungAnzeige.Balken }))
            .Verlauf.ShouldBeNull();
    }

    [Fact]
    public async Task Abfrage_mit_Stichtag_nimmt_den_gewaehlten_Monat_und_nie_die_Zukunft()
    {
        var oktober = await AbfrageAsync(new() { VergleichVorjahr = true }, stichtag: new DateOnly(2026, 10, 31));
        var zukunft = await AbfrageAsync(new() { VergleichVorjahr = true }, stichtag: new DateOnly(2027, 3, 31));
        var quartal = await AbfrageAsync(new(), DashboardZeitraum.Quartal, jahr: 2026, stichtag: new DateOnly(2025, 9, 30));

        oktober.Zeitraum.ShouldBe(new AuswertungsZeitraumDto(new(2026, 10, 1), new(2026, 10, 31), "Oktober 2026", "Okt 2025"));
        oktober.Verlauf.ShouldNotBeNull().Punkte[^1].Monat.ShouldBe("2026-10");
        zukunft.Zeitraum.Bezeichnung.ShouldBe("November 2026");
        quartal.Zeitraum.Bezeichnung.ShouldBe("Q3 2025");
    }

    [Fact]
    public async Task Dashboard_mit_Stichtag_rechnet_zum_gewaehlten_Monat()
    {
        var url = $"{ApiRouten.Auswertung.Dashboard}?zeitraum=Monat&stichtag=2025-11-30";
        var dashboard = (await fabrik.ErzeugeClient().GetJsonAsync<DashboardDto>(url)).ShouldNotBeNull();

        dashboard.Kosten.Vergleichszeitraum.ShouldBe("Nov 2024");
        dashboard.KostenProMonat[0].Monat.ShouldBe("2025-01");
        (await fabrik.ErzeugeClient().GetAsync($"{ApiRouten.Auswertung.Dashboard}?stichtag=morgen"))
            .StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    private async Task<AuswertungErgebnisDto> AbfrageAsync(
        AuswertungKachelDto kachel, DashboardZeitraum zeitraum = DashboardZeitraum.Monat, int? jahr = null, DateOnly? stichtag = null)
    {
        using var scope = fabrik.ErzeugeScope();
        return await scope.ServiceProvider.GetRequiredService<IAuswertungsAbfrage>().AbfragenAsync(
            new AuswertungAbfrageDto { Kachel = kachel, Zeitraum = zeitraum, Jahr = jahr, Stichtag = stichtag }, CancellationToken.None);
    }
}

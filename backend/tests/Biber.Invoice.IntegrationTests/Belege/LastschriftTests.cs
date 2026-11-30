using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Contracts.Dto.Einstellungen;
using Biber.Invoice.Contracts.Dto.Korrespondenten;
using Biber.Invoice.Contracts.Dto.Sonstiges;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Belege;

/// <summary>
/// Sechs Belege eines Korrespondenten am 30.11.2026: drei mit Lastschrift-Tag (Fälligkeit gestern, in zwei Wochen,
/// keine), einer offen, einer überfällig, einer mit Zahlungs-Tag.
/// </summary>
[Collection("Api")]
public sealed class LastschriftTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private static readonly DateTimeOffset Jetzt = new(2026, 11, 30, 10, 0, 0, TimeSpan.Zero);

    private Guid _korrespondent;
    private Guid _vergangen;
    private Guid _kuenftig;
    private Guid _ohneDatum;
    private Guid _offen;
    private Guid _ueberfaellig;
    private Guid _bezahlt;

    public async Task InitializeAsync()
    {
        fabrik.Zeit.Setze(Jetzt);
        await fabrik.ZuruecksetzenAsync();
        foreach (var rolle in Enum.GetValues<Rolle>())
        {
            var benutzer = Testdaten.Benutzer();
            benutzer.Id = ApiFabrik.BenutzerId(rolle);
            await fabrik.SpeichernAsync(benutzer);
        }

        _korrespondent = (await fabrik.SpeichernAsync(Testdaten.Korrespondent("Stadtwerke"))).Id;
        var lastschrift = Testdaten.Tag("Lastschrift", "lila");
        lastschrift.IstLastschriftTag = true;
        var bezahlt = Testdaten.Tag("bezahlt", "gruen");
        bezahlt.IstZahlungsTag = true;
        await fabrik.SpeichernAsync(lastschrift);
        await fabrik.SpeichernAsync(bezahlt);

        _vergangen = await BelegAsync("LS-1", new(2026, 11, 1), new(2026, 11, 29), lastschrift.Id);
        _kuenftig = await BelegAsync("LS-4711", new(2026, 11, 20), new(2026, 12, 15), lastschrift.Id, brutto: 50m);
        _ohneDatum = await BelegAsync("LS-3", new(2026, 11, 2), null, lastschrift.Id);
        _offen = await BelegAsync("RE-1", new(2026, 11, 3), new(2026, 12, 15));
        _ueberfaellig = await BelegAsync("RE-2", new(2026, 10, 1), new(2026, 11, 1));
        _bezahlt = await BelegAsync("RE-3", new(2026, 10, 2), new(2026, 10, 20), bezahlt.Id);
    }

    public Task DisposeAsync() => ModusAsync(LastschriftModus.SofortBezahlt);

    [Fact]
    public async Task Sofort_bezahlt_Lastschrift_Belege_gelten_als_bezahlt()
    {
        var liste = await ListeAsync();

        Status(liste, _vergangen).ShouldBe(Zahlstatus.Bezahlt);
        Status(liste, _kuenftig).ShouldBe(Zahlstatus.Bezahlt);
        Status(liste, _ohneDatum).ShouldBe(Zahlstatus.Bezahlt);
        Status(liste, _offen).ShouldBe(Zahlstatus.Offen);
        Status(liste, _ueberfaellig).ShouldBe(Zahlstatus.Ueberfaellig);
        Status(liste, _bezahlt).ShouldBe(Zahlstatus.Bezahlt);
        liste.Eintraege.Single(e => e.Id == _kuenftig).Tags.ShouldHaveSingleItem().IstLastschriftTag.ShouldBeTrue();
        Ids(await ListeAsync("zahlstatus=Bezahlt")).ShouldBe([_vergangen, _kuenftig, _ohneDatum, _bezahlt], ignoreOrder: true);
        Ids(await ListeAsync("zahlstatus=WirdEingezogen")).ShouldBeEmpty();
    }

    [Fact]
    public async Task Wird_eingezogen_bis_zur_Faelligkeit_danach_bezahlt()
    {
        await ModusAsync(LastschriftModus.WirdEingezogen);

        var liste = await ListeAsync();

        Status(liste, _kuenftig).ShouldBe(Zahlstatus.WirdEingezogen);
        liste.Eintraege.Single(e => e.Id == _kuenftig).Ueberfaellig.ShouldBeFalse();
        Status(liste, _vergangen).ShouldBe(Zahlstatus.Bezahlt);
        Status(liste, _ohneDatum).ShouldBe(Zahlstatus.Bezahlt);
        Ids(await ListeAsync("zahlstatus=WirdEingezogen")).ShouldBe([_kuenftig]);
        Ids(await ListeAsync("zahlstatus=Bezahlt")).ShouldBe([_vergangen, _ohneDatum, _bezahlt], ignoreOrder: true);
    }

    [Theory]
    [InlineData(LastschriftModus.SofortBezahlt)]
    [InlineData(LastschriftModus.WirdEingezogen)]
    public async Task Offen_und_ueberfaellig_ohne_Lastschrift_Belege(LastschriftModus modus)
    {
        await ModusAsync(modus);

        var zaehler = (await fabrik.ErzeugeClient().GetJsonAsync<BelegZaehlerDto>(ApiRouten.Belege.Zaehler)).ShouldNotBeNull();

        zaehler.Offen.ShouldBe(2);
        zaehler.Ueberfaellig.ShouldBe(1);
        Ids(await ListeAsync("zahlstatus=Offen")).ShouldBe([_offen, _ueberfaellig], ignoreOrder: true);
    }

    [Fact]
    public async Task Detail_Suche_und_Korrespondent_zeigen_wird_eingezogen()
    {
        await ModusAsync(LastschriftModus.WirdEingezogen);
        var client = fabrik.ErzeugeClient();

        var detail = (await client.GetJsonAsync<BelegDetailDto>(
            ApiRouten.Belege.Einzeln.Replace("{id}", _kuenftig.ToString()))).ShouldNotBeNull();
        var suche = (await client.GetJsonAsync<SuchergebnisDto>($"{ApiRouten.Suche.Global}?q=LS-4711")).ShouldNotBeNull();
        var korrespondent = (await client.GetJsonAsync<KorrespondentDetailDto>(
            ApiRouten.Korrespondenten.Einzeln.Replace("{id}", _korrespondent.ToString()))).ShouldNotBeNull();

        detail.Zahlstatus.ShouldBe(Zahlstatus.WirdEingezogen);
        suche.Belege.ShouldHaveSingleItem().Zahlstatus.ShouldBe(Zahlstatus.WirdEingezogen);
        korrespondent.LetzteBelege[0].Id.ShouldBe(_kuenftig);
        korrespondent.LetzteBelege[0].Zahlstatus.ShouldBe(Zahlstatus.WirdEingezogen);
    }

    [Fact]
    public async Task Dashboard_ohne_Einzug_bei_sofort_bezahlt()
    {
        var dashboard = await DashboardAsync();

        dashboard.WirdEingezogen.Anzahl.ShouldBe(0);
        dashboard.WirdEingezogen.Betrag.ShouldBe(0m);
        dashboard.Offen.Anzahl.ShouldBe(2);
        dashboard.Ueberfaellig.Anzahl.ShouldBe(1);
    }

    [Fact]
    public async Task Dashboard_zeigt_Einzug_bei_wird_eingezogen()
    {
        await ModusAsync(LastschriftModus.WirdEingezogen);

        var dashboard = await DashboardAsync();

        dashboard.WirdEingezogen.Anzahl.ShouldBe(1);
        dashboard.WirdEingezogen.Betrag.ShouldBe(50m);
        dashboard.Offen.Anzahl.ShouldBe(2);
        dashboard.Ueberfaellig.Anzahl.ShouldBe(1);
    }

    [Theory]
    [InlineData(LastschriftModus.SofortBezahlt)]
    [InlineData(LastschriftModus.WirdEingezogen)]
    public async Task Korrespondent_zaehlt_Lastschrift_nicht_als_offen(LastschriftModus modus)
    {
        await ModusAsync(modus);

        var korrespondent = (await fabrik.ErzeugeClient().GetJsonAsync<KorrespondentDetailDto>(
            ApiRouten.Korrespondenten.Einzeln.Replace("{id}", _korrespondent.ToString()))).ShouldNotBeNull();

        korrespondent.Kennzahlen.OffenAnzahl.ShouldBe(2);
        korrespondent.Kennzahlen.OffenSumme.ShouldBe(238m);
    }

    private async Task<DashboardDto> DashboardAsync()
    {
        var antwort = await fabrik.ErzeugeClient().GetAsync($"{ApiRouten.Auswertung.Dashboard}?zeitraum=Monat");
        antwort.EnsureSuccessStatusCode();
        return (await antwort.Content.LesenAsync<DashboardDto>()).ShouldNotBeNull();
    }

    private async Task<Guid> BelegAsync(string nummer, DateOnly datum, DateOnly? faellig, Guid? tag = null, decimal brutto = 119m)
    {
        var beleg = Testdaten.Beleg(rechnungsnummer: nummer, rechnungsdatum: datum, brutto: brutto, korrespondentId: _korrespondent);
        beleg.Faelligkeitsdatum = faellig;
        if (tag is { } t)
        {
            beleg.Tags = [new BelegTag { BelegId = beleg.Id, TagId = t, GesetztAm = Jetzt }];
        }

        await fabrik.SpeichernAsync(beleg);
        return beleg.Id;
    }

    private async Task ModusAsync(LastschriftModus modus)
    {
        using var scope = fabrik.ErzeugeScope();
        var einstellungen = scope.ServiceProvider.GetRequiredService<IEinstellungen>();
        var allgemein = await einstellungen.LesenAsync<AllgemeinEinstellungen>(CancellationToken.None);
        await einstellungen.SpeichernAsync(allgemein with { LastschriftModus = modus }, CancellationToken.None);
    }

    private async Task<BelegListeDto> ListeAsync(string query = "") =>
        (await fabrik.ErzeugeClient().GetJsonAsync<BelegListeDto>($"{ApiRouten.Belege.Liste}?{query}")).ShouldNotBeNull();

    private static Zahlstatus? Status(BelegListeDto liste, Guid id) => liste.Eintraege.Single(e => e.Id == id).Zahlstatus;

    private static List<Guid> Ids(BelegListeDto liste) => liste.Eintraege.Select(e => e.Id).ToList();
}

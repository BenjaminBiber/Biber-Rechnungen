using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.Auswertung;
using Biber.Invoice.IntegrationTests.Infrastruktur;

namespace Biber.Invoice.IntegrationTests.Auswertung;

public sealed partial class DashboardsTests
{
    [Theory]
    [InlineData(Rolle.Benutzer)]
    [InlineData(Rolle.NurLesen)]
    public async Task Ohne_Admin_nur_lesen(Rolle rolle)
    {
        var client = fabrik.ErzeugeClient(rolle);
        var liste = (await client.GetJsonAsync<DashboardDefinitionDto[]>(ApiRouten.Dashboards.Liste))!;
        var ueberblick = liste[0];
        var eingabe = new DashboardSpeichernDto("Anders", false, ueberblick.Version, ueberblick.Kacheln);
        var kachel = ueberblick.Kacheln.First(k => k.Art == KachelArt.Auswertung);

        HttpResponseMessage[] schreibend =
        [
            await client.PostJsonAsync(ApiRouten.Dashboards.Liste, eingabe),
            await client.PutJsonAsync(Pfad(ueberblick.Id), eingabe),
            await client.DeleteAsync($"{Pfad(ueberblick.Id)}?version={ueberblick.Version}"),
            await client.PutJsonAsync(ApiRouten.Dashboards.Reihenfolge, new DashboardReihenfolgeDto([.. liste.Select(d => d.Id)])),
        ];

        schreibend.Select(a => a.StatusCode).ShouldAllBe(s => s == HttpStatusCode.Forbidden);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, kachel.Id))).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Admin_legt_an_speichert_und_loescht()
    {
        var client = fabrik.ErzeugeClient();
        var kachel = new KachelDto(Guid.NewGuid(), "Kosten", KachelArt.Auswertung, new(0, 0, 2, 2), new AuswertungKachelDto(), null);

        var angelegt = await client.PostJsonAsync(ApiRouten.Dashboards.Liste, new DashboardSpeichernDto("Kosten", false, 0, [kachel]));
        angelegt.StatusCode.ShouldBe(HttpStatusCode.Created);
        var neu = (await angelegt.Content.LesenAsync<DashboardDefinitionDto>())!;
        angelegt.Headers.Location!.OriginalString.ShouldBe(Pfad(neu.Id));

        var gespeichert = await client.PutJsonAsync(Pfad(neu.Id), new DashboardSpeichernDto("Kosten neu", false, neu.Version, [kachel]));
        var veraltet = await client.PutJsonAsync(Pfad(neu.Id), new DashboardSpeichernDto("Kosten alt", false, neu.Version, [kachel]));
        var fehlt = await client.PutJsonAsync(Pfad(Guid.NewGuid()), new DashboardSpeichernDto("Weg", false, 1, [kachel]));

        gespeichert.StatusCode.ShouldBe(HttpStatusCode.OK);
        veraltet.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await DetailAsync(veraltet)).ShouldBe(DashboardsDienst.Veraltet);
        fehlt.StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await client.DeleteAsync($"{Pfad(neu.Id)}?version={neu.Version}")).StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await client.DeleteAsync(Pfad(neu.Id))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.DeleteAsync($"{Pfad(neu.Id)}?version={neu.Version + 1}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Letztes_Dashboard_loeschen_ergibt_409()
    {
        var client = fabrik.ErzeugeClient();
        var (ueberblick, mobil) = await StandardsAsync();
        (await client.DeleteAsync($"{Pfad(mobil.Id)}?version={mobil.Version}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var antwort = await client.DeleteAsync($"{Pfad(ueberblick.Id)}?version=2");

        antwort.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await DetailAsync(antwort)).ShouldBe(DashboardsDienst.Letztes);
    }

    [Theory]
    [InlineData("null", "")]
    [InlineData("""{"name":"X","istMobil":false,"version":1,"kacheln":null}""", "kacheln")]
    [InlineData("""{"name":null,"istMobil":false,"version":1,"kacheln":[]}""", "name")]
    [InlineData("""{"name":"X","istMobil":false,"version":1,"kacheln":[{"id":"d1000000-0000-4000-8000-000000000001","titel":"K","art":"Auswertung","layout":null,"auswertung":{}}]}""", "kacheln[0].layout")]
    [InlineData("""{"name":"X","istMobil":false,"version":1,"kacheln":[{"id":"d1000000-0000-4000-8000-000000000001","titel":"K","art":"Auswertung","layout":{"x":0,"y":0,"b":2,"h":2},"auswertung":{"filter":null}}]}""", "kacheln[0].auswertung.filter")]
    public async Task Ausdrueckliches_null_ergibt_400(string json, string feld)
    {
        var antwort = await fabrik.ErzeugeClient().PostAsync(
            ApiRouten.Dashboards.Liste, new StringContent(json, Encoding.UTF8, "application/json"));

        antwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await FehlerSchluesselAsync(antwort)).ShouldBe([feld]);
    }

    [Fact]
    public async Task Reihenfolge_ohne_ids_ergibt_400()
    {
        var antwort = await fabrik.ErzeugeClient().PutAsync(
            ApiRouten.Dashboards.Reihenfolge, new StringContent("""{"ids":null}""", Encoding.UTF8, "application/json"));

        antwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await FehlerSchluesselAsync(antwort)).ShouldBe(["ids"]);
    }

    [Fact]
    public async Task Kaputte_Kachel_liefert_200_mit_Zaehler()
    {
        var ueberblick = (await ListeAsync())[0];
        await DefinitionSetzenAsync(ueberblick.Id, KaputteDefinition(ueberblick));

        var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).GetAsync(ApiRouten.Dashboards.Liste);

        antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await antwort.Content.LesenAsync<DashboardDefinitionDto[]>())![0].UebersprungeneKacheln.ShouldBe(2);
    }

    [Fact]
    public async Task Kacheldaten_404_und_400()
    {
        var client = fabrik.ErzeugeClient(Rolle.NurLesen);
        var ueberblick = (await ListeAsync())[0];
        var kosten = ueberblick.Kacheln.First(k => k.Titel == "Kosten");
        var skonto = ueberblick.Kacheln.Single(k => k.Fertig == FertigKachel.Skonto);

        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, skonto.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(KachelDatenPfad(Guid.NewGuid(), kosten.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, kosten.Id, "zeitraum=Woche"))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, kosten.Id, "zeitraum=1"))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, kosten.Id, "jahr=1800"))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.GetAsync(KachelDatenPfad(ueberblick.Id, kosten.Id, "zeitraum=quartal&jahr=2026"))).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Ohne_Anmeldung_401()
    {
        var client = fabrik.ErzeugeAnonymenClient();

        (await client.GetAsync(ApiRouten.Dashboards.Liste)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await client.PostJsonAsync(ApiRouten.Dashboards.Liste, new DashboardSpeichernDto("X", false, 0, [])))
            .StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    private static string Pfad(Guid id) =>
        ApiRouten.Dashboards.Einzeln.Replace("{id}", id.ToString(), StringComparison.Ordinal);

    private static string KachelDatenPfad(Guid id, Guid kachelId, string? abfrage = null) =>
        ApiRouten.Dashboards.KachelDaten
            .Replace("{id}", id.ToString(), StringComparison.Ordinal)
            .Replace("{kachelId}", kachelId.ToString(), StringComparison.Ordinal)
        + (abfrage is null ? "" : $"?{abfrage}");

    // Über JsonNode statt Rohtext: ASP.NET maskiert Umlaute im JSON (ä).
    private static async Task<string?> DetailAsync(HttpResponseMessage antwort) =>
        JsonNode.Parse(await antwort.Content.ReadAsStringAsync())!["detail"]?.GetValue<string>();

    private static async Task<string[]> FehlerSchluesselAsync(HttpResponseMessage antwort) =>
        [.. JsonNode.Parse(await antwort.Content.ReadAsStringAsync())!["errors"]!.AsObject().Select(e => e.Key)];
}

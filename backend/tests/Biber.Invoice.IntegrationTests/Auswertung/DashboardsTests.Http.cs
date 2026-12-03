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
        var desktop = liste[0];
        var kachel = desktop.Kacheln.First(k => k.Art == KachelArt.Auswertung);

        var speichern = await client.PutJsonAsync(Pfad(desktop.Id), new DashboardSpeichernDto(desktop.Version, desktop.Kacheln));

        liste.Select(d => d.IstMobil).ShouldBe([false, true]);
        speichern.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await client.GetAsync(KachelDatenPfad(desktop.Id, kachel.Id))).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Admin_speichert()
    {
        var client = fabrik.ErzeugeClient();
        var handy = (await client.GetJsonAsync<DashboardDefinitionDto[]>(ApiRouten.Dashboards.Liste))![1];
        var kachel = new KachelDto(Guid.NewGuid(), "Kosten", KachelArt.Auswertung, new(0, 0, 2, 2), new AuswertungKachelDto(), null);

        var gespeichert = await client.PutJsonAsync(Pfad(handy.Id), new DashboardSpeichernDto(handy.Version, [kachel]));
        var veraltet = await client.PutJsonAsync(Pfad(handy.Id), new DashboardSpeichernDto(handy.Version, [kachel]));
        var fehlt = await client.PutJsonAsync(Pfad(Guid.NewGuid()), new DashboardSpeichernDto(1, [kachel]));

        gespeichert.StatusCode.ShouldBe(HttpStatusCode.OK);
        var neu = (await gespeichert.Content.LesenAsync<DashboardDefinitionDto>())!;
        (neu.Id, neu.IstMobil, neu.Version, neu.Kacheln.Single().Id).ShouldBe((handy.Id, true, handy.Version + 1, kachel.Id));
        veraltet.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await DetailAsync(veraltet)).ShouldBe(DashboardsDienst.Veraltet);
        fehlt.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Anlegen_und_Loeschen_gibt_es_nicht()
    {
        var client = fabrik.ErzeugeClient();
        var desktop = (await ListeAsync())[0];

        var anlegen = await client.PostJsonAsync(ApiRouten.Dashboards.Liste, new DashboardSpeichernDto(0, []));
        var loeschen = await client.DeleteAsync($"{Pfad(desktop.Id)}?version={desktop.Version}");

        // Ohne passende Methode greift der API-Fallback (404).
        anlegen.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        loeschen.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ZaehlenAsync()).ShouldBe(2);
    }

    [Theory]
    [InlineData("null", "")]
    [InlineData("""{"version":1,"kacheln":null}""", "kacheln")]
    [InlineData("""{"version":1,"kacheln":[{"id":"d1000000-0000-4000-8000-000000000001","titel":"K","art":"Auswertung","layout":null,"auswertung":{}}]}""", "kacheln[0].layout")]
    [InlineData("""{"version":1,"kacheln":[{"id":"d1000000-0000-4000-8000-000000000001","titel":"K","art":"Auswertung","layout":{"x":0,"y":0,"b":2,"h":2},"auswertung":{"filter":null}}]}""", "kacheln[0].auswertung.filter")]
    public async Task Ausdrueckliches_null_ergibt_400(string json, string feld)
    {
        var desktop = (await ListeAsync())[0];

        var antwort = await fabrik.ErzeugeClient().PutAsync(
            Pfad(desktop.Id), new StringContent(json, Encoding.UTF8, "application/json"));

        antwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await FehlerSchluesselAsync(antwort)).ShouldBe([feld]);
    }

    [Fact]
    public async Task Kaputte_Kachel_liefert_200_mit_Zaehler()
    {
        var desktop = (await ListeAsync())[0];
        await DefinitionSetzenAsync(desktop.Id, KaputteDefinition(desktop));

        var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).GetAsync(ApiRouten.Dashboards.Liste);

        antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await antwort.Content.LesenAsync<DashboardDefinitionDto[]>())![0].UebersprungeneKacheln.ShouldBe(2);
    }

    [Fact]
    public async Task Kacheldaten_404_und_400()
    {
        var client = fabrik.ErzeugeClient(Rolle.NurLesen);
        var desktop = (await ListeAsync())[0];
        var kosten = desktop.Kacheln.First(k => k.Titel == "Kosten");
        var skonto = desktop.Kacheln.Single(k => k.Fertig == FertigKachel.Skonto);

        (await client.GetAsync(KachelDatenPfad(desktop.Id, skonto.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(KachelDatenPfad(desktop.Id, Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(KachelDatenPfad(Guid.NewGuid(), kosten.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(KachelDatenPfad(desktop.Id, kosten.Id, "zeitraum=Woche"))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.GetAsync(KachelDatenPfad(desktop.Id, kosten.Id, "zeitraum=1"))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.GetAsync(KachelDatenPfad(desktop.Id, kosten.Id, "jahr=1800"))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.GetAsync(KachelDatenPfad(desktop.Id, kosten.Id, "zeitraum=quartal&jahr=2026"))).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Ohne_Anmeldung_401()
    {
        var client = fabrik.ErzeugeAnonymenClient();

        (await client.GetAsync(ApiRouten.Dashboards.Liste)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await client.PutJsonAsync(Pfad(Guid.NewGuid()), new DashboardSpeichernDto(1, [])))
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

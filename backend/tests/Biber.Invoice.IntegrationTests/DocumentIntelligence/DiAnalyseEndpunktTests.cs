using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.DocumentIntelligence;
using Biber.Invoice.IntegrationTests.Infrastruktur;

namespace Biber.Invoice.IntegrationTests.DocumentIntelligence;

/// <summary><c>GET /api/belege/{id}/di-analyse</c>: projizierte Rohantwort, 404 ohne Analyse, 500 bei defekter Datei.</summary>
[Collection("Api")]
public sealed class DiAnalyseEndpunktTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private static readonly DateTimeOffset Jetzt = new(2026, 11, 20, 8, 0, 0, TimeSpan.Zero);

    /// <summary>Das <c>analyzeResult</c> der nachgebildeten Azure-Antwort, so wie der Client es ablegt.</summary>
    private static readonly byte[] Rohantwort =
        Encoding.UTF8.GetBytes(JsonNode.Parse(AzureNachbildung.Antwort)!["analyzeResult"]!.ToJsonString());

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
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private static string Route(Guid id) => ApiRouten.Belege.DiAnalyse.Replace("{id}", id.ToString());

    private async Task<Guid> BelegMitAnalyseAsync()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await fabrik.DiAnalyseAblegenAsync(beleg.Id, Rohantwort);
        return beleg.Id;
    }

    [Fact]
    public async Task Liefert_die_projizierte_Analyse()
    {
        var id = await BelegMitAnalyseAsync();

        var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).GetAsync(Route(id));

        antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
        var analyse = (await antwort.Content.LesenAsync<DiAnalyseDto>()).ShouldNotBeNull();
        analyse.Modell.ShouldBe("prebuilt-invoice");
        analyse.KonfidenzSchwelle.ShouldBe(0.8m);
        analyse.AnalysiertAm.ShouldBe(Jetzt);
        analyse.Seiten.Count.ShouldBe(2);
        analyse.Felder.Single(f => f.Name == "InvoiceId").VerwendetFuer.ShouldBe("Rechnungsnummer");
    }

    [Fact]
    public async Task Ohne_Analyse_oder_ohne_Beleg_404()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        var client = fabrik.ErzeugeClient(Rolle.NurLesen);

        (await client.GetAsync(Route(beleg.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(Route(Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Fehlende_Datei_404()
    {
        var id = await BelegMitAnalyseAsync();
        File.Delete(Path.Combine(fabrik.DatenOrdner, DiAnalyseAblage.RelativerPfad(id)));

        var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).GetAsync(Route(id));

        antwort.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Defekte_Datei_500_als_ProblemDetails()
    {
        var id = await BelegMitAnalyseAsync();
        await File.WriteAllTextAsync(Path.Combine(fabrik.DatenOrdner, DiAnalyseAblage.RelativerPfad(id)), "kein gzip");

        var antwort = await fabrik.ErzeugeClient(Rolle.NurLesen).GetAsync(Route(id));

        antwort.StatusCode.ShouldBe(HttpStatusCode.InternalServerError);
        antwort.Content.Headers.ContentType?.MediaType.ShouldBe("application/problem+json");
    }

    [Fact]
    public async Task Ohne_Anmeldung_401()
    {
        var id = await BelegMitAnalyseAsync();

        var antwort = await fabrik.ErzeugeAnonymenClient().GetAsync(Route(id));

        antwort.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}

using System.Text.Json.Nodes;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Infrastructure.Module.Auswertung;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Auswertung;

/// <summary>Desktop- und Handy-Dashboard ohne Belegbestand: Anlegen der Standards, tolerantes Lesen, Speichern, Endpunkte.</summary>
[Collection("Api")]
public sealed partial class DashboardsTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private static readonly DateTimeOffset Heute = new(2026, 12, 1, 9, 0, 0, TimeSpan.Zero);

    public async Task InitializeAsync()
    {
        fabrik.Zeit.Setze(Heute);
        await fabrik.ZuruecksetzenAsync();
    }

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Erstes_Lesen_legt_Desktop_und_Handy_an()
    {
        var liste = await ListeAsync();

        liste.Select(d => (d.IstMobil, d.Version, d.UebersprungeneKacheln)).ShouldBe([(false, 1, 0), (true, 1, 0)]);
        liste[0].Kacheln.Length.ShouldBe(15);
        liste[1].Kacheln.Length.ShouldBe(6);

        var nochmal = await ListeAsync();

        nochmal.Select(d => d.Id).ShouldBe(liste.Select(d => d.Id));
        (await ZaehlenAsync()).ShouldBe(2);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Fehlendes_Dashboard_wird_beim_Lesen_ergaenzt(bool mobilFehlt)
    {
        var vorher = await ListeAsync();
        var bleibt = vorher.Single(d => d.IstMobil != mobilFehlt);
        await LoeschenAsync(vorher.Single(d => d.IstMobil == mobilFehlt).Id);

        var liste = await ListeAsync();

        liste.Select(d => d.IstMobil).ShouldBe([false, true]);
        liste.Single(d => d.IstMobil != mobilFehlt).Id.ShouldBe(bleibt.Id);
        liste.Single(d => d.IstMobil == mobilFehlt).Kacheln.Length.ShouldBe(mobilFehlt ? 6 : 15);
        (await ZaehlenAsync()).ShouldBe(2);
    }

    [Fact]
    public async Task Gleichzeitige_erste_Aufrufe_legen_nichts_doppelt_an()
    {
        var aufrufe = Enumerable.Range(0, 8).Select(_ => Task.Run(ListeAsync));

        var ergebnisse = await Task.WhenAll(aufrufe);

        (await ZaehlenAsync()).ShouldBe(2);
        var ids = ergebnisse[0].Select(d => d.Id).ToArray();
        ids.Length.ShouldBe(2);
        foreach (var ergebnis in ergebnisse)
        {
            ergebnis.Select(d => d.Id).ShouldBe(ids);
        }
    }

    [Fact]
    public async Task Kaputte_Kacheln_werden_uebersprungen_und_gezaehlt()
    {
        var ueberblick = (await ListeAsync())[0];
        await DefinitionSetzenAsync(ueberblick.Id, KaputteDefinition(ueberblick));

        var gelesen = (await ListeAsync())[0];

        gelesen.UebersprungeneKacheln.ShouldBe(2);
        gelesen.Kacheln.Select(k => k.Id).ShouldBe(ueberblick.Kacheln.Select(k => k.Id));
    }

    [Fact]
    public async Task Auswertung_einer_Kachel_finden()
    {
        var ueberblick = (await ListeAsync())[0];
        var kosten = ueberblick.Kacheln.First(k => k.Titel == "Kosten");
        var skonto = ueberblick.Kacheln.Single(k => k.Fertig == FertigKachel.Skonto);

        var gefunden = await DienstAsync(d => d.AuswertungKachelAsync(ueberblick.Id, kosten.Id, CancellationToken.None));

        gefunden.ShouldNotBeNull().VergleichVorjahr.ShouldBeTrue();
        (await DienstAsync(d => d.AuswertungKachelAsync(ueberblick.Id, skonto.Id, CancellationToken.None))).ShouldBeNull();
        (await DienstAsync(d => d.AuswertungKachelAsync(ueberblick.Id, Guid.NewGuid(), CancellationToken.None))).ShouldBeNull();
        (await DienstAsync(d => d.AuswertungKachelAsync(Guid.NewGuid(), kosten.Id, CancellationToken.None))).ShouldBeNull();
    }

    private Task<DashboardDefinitionDto[]> ListeAsync() => DienstAsync(d => d.ListeAsync(CancellationToken.None));

    private async Task<T> DienstAsync<T>(Func<DashboardsDienst, Task<T>> aufruf)
    {
        using var scope = fabrik.ErzeugeScope();
        return await aufruf(scope.ServiceProvider.GetRequiredService<DashboardsDienst>());
    }

    private async Task<int> ZaehlenAsync()
    {
        using var scope = fabrik.ErzeugeScope();
        return await scope.ServiceProvider.GetRequiredService<BiberDbContext>().Dashboards.CountAsync();
    }

    /// <summary>Die lesbaren Kacheln plus eine mit unbekannter Art und eine ohne Layout.</summary>
    private static string KaputteDefinition(DashboardDefinitionDto dashboard)
    {
        var json = JsonNode.Parse(DashboardDefinition.Schreiben(dashboard.Kacheln))!;
        var kacheln = json["kacheln"]!.AsArray();
        kacheln.Add(JsonNode.Parse("""{"titel":"Kaputt","art":"Unbekannt"}"""));
        kacheln.Add(JsonNode.Parse(
            """{"id":"d1ffffff-0000-4000-8000-000000000001","titel":"Ohne Layout","art":"Fertig","fertig":"Skonto"}"""));
        return json.ToJsonString();
    }

    private async Task LoeschenAsync(Guid id)
    {
        using var scope = fabrik.ErzeugeScope();
        await scope.ServiceProvider.GetRequiredService<BiberDbContext>().Dashboards.Where(d => d.Id == id).ExecuteDeleteAsync();
    }

    private async Task DefinitionSetzenAsync(Guid id, string definition)
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        var dashboard = await db.Dashboards.SingleAsync(d => d.Id == id);
        dashboard.Definition = definition;
        await db.SaveChangesAsync();
    }
}

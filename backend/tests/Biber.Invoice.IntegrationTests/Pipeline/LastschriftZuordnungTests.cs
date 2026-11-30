using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Domain.Regeln;
using Biber.Invoice.Infrastructure.Module.Zuordnung;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Pipeline;

[Collection("Api")]
public sealed class LastschriftZuordnungTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private Tag _lastschrift = null!;

    public async Task InitializeAsync()
    {
        await fabrik.ZuruecksetzenAsync();
        var tag = Testdaten.Tag("Lastschrift", "lila");
        tag.IstLastschriftTag = true;
        tag.Matching = new Matching { Algorithmus = MatchingAlgorithmus.Regex, Muster = LastschriftMuster.Standard };
        _lastschrift = await fabrik.SpeichernAsync(tag);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task E_Rechnung_mit_Lastschrift_bekommt_den_Tag_auch_ohne_Text()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Rechnung Strom November"));

        await SchrittAsync(beleg.Id, lastschrift: true);

        (await TagIdsAsync(beleg.Id)).ShouldBe([_lastschrift.Id]);
    }

    [Fact]
    public async Task Ohne_Kennzeichen_und_ohne_Text_kein_Tag()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Rechnung Strom November"));

        await SchrittAsync(beleg.Id, lastschrift: false);

        (await TagIdsAsync(beleg.Id)).ShouldBeEmpty();
    }

    [Fact]
    public async Task Tag_aus_dem_Text_wird_nicht_doppelt_gesetzt()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Der Betrag wird per SEPA-Lastschrift eingezogen."));

        await SchrittAsync(beleg.Id, lastschrift: true);

        (await TagIdsAsync(beleg.Id)).ShouldBe([_lastschrift.Id]);
    }

    [Fact]
    public async Task Ohne_Lastschrift_Tag_bleibt_der_Beleg_ungetaggt()
    {
        using (var scope = fabrik.ErzeugeScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
            await db.Tags.Where(t => t.Id == _lastschrift.Id).ExecuteDeleteAsync();
        }

        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Rechnung Strom November"));

        await SchrittAsync(beleg.Id, lastschrift: true);

        (await TagIdsAsync(beleg.Id)).ShouldBeEmpty();
    }

    private async Task SchrittAsync(Guid belegId, bool lastschrift)
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        var schritt = scope.ServiceProvider.GetServices<IPipelineSchritt>().OfType<ZuordnungSchritt>().Single();
        var kontext = new VerarbeitungsKontext
        {
            Vorgang = new ImportVorgang(),
            Beleg = await db.Belege.SingleAsync(b => b.Id == belegId),
            DateiPfad = "",
            Dateiname = "",
            Extraktion = new ExtraktionsErgebnis { Lastschrift = lastschrift },
        };

        await schritt.AusfuehrenAsync(kontext, CancellationToken.None);
        await db.SaveChangesAsync();
    }

    private async Task<List<Guid>> TagIdsAsync(Guid belegId)
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        return await db.BelegTags.AsNoTracking().Where(t => t.BelegId == belegId).Select(t => t.TagId).ToListAsync();
    }
}

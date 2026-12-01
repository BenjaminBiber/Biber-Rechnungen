using System.Net;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Zuordnung;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Belege;

[Collection("Api")]
public sealed class SkontoTagTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private static readonly DateTimeOffset Jetzt = new(2026, 11, 26, 10, 0, 0, TimeSpan.Zero);
    private Tag _skonto = null!;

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

        var tag = Testdaten.Tag("Skonto", "gruen");
        tag.IstSkontoTag = true;
        _skonto = await fabrik.SpeichernAsync(tag);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    // ---------- Pipeline ----------

    [Fact]
    public async Task Pipeline_setzt_den_Tag_wenn_Skonto_erkannt_wurde()
    {
        var mit = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Rechnung"));
        var ohne = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Rechnung"));

        await SchrittAsync(mit.Id, skonto: 2m);
        await SchrittAsync(ohne.Id, skonto: null);

        (await TagIdsAsync(mit.Id)).ShouldBe([_skonto.Id]);
        (await TagIdsAsync(ohne.Id)).ShouldBeEmpty();
    }

    [Fact]
    public async Task Pipeline_setzt_den_Tag_nicht_doppelt_und_entfernt_ihn_nicht()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Rechnung"));

        await SchrittAsync(beleg.Id, skonto: 2m);
        await SchrittAsync(beleg.Id, skonto: 2m);
        await SchrittAsync(beleg.Id, skonto: null);

        (await TagIdsAsync(beleg.Id)).ShouldBe([_skonto.Id]);
    }

    [Fact]
    public async Task Ohne_Skonto_Tag_bleibt_der_Beleg_ungetaggt()
    {
        await LoescheSkontoTagAsync();
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg(volltext: "Rechnung"));

        await SchrittAsync(beleg.Id, skonto: 2m);

        (await TagIdsAsync(beleg.Id)).ShouldBeEmpty();
    }

    // ---------- Manuelle Bearbeitung ----------

    [Fact]
    public async Task Skonto_setzen_setzt_den_Tag_und_entfernen_nimmt_ihn_weg()
    {
        var rechnung = await BelegAsync(b => b.Brutto = 100m);
        var client = fabrik.ErzeugeClient(Rolle.Benutzer);

        (await client.PutJsonAsync(Route(ApiRouten.Belege.Skonto, rechnung.Id), new SkontoSetzenDto(2m, null)))
            .StatusCode.ShouldBe(HttpStatusCode.OK);
        (await TagIdsAsync(rechnung.Id)).ShouldBe([_skonto.Id]);

        var antwort = await client.PutJsonAsync(Route(ApiRouten.Belege.Skonto, rechnung.Id), new SkontoSetzenDto(null, null));

        antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await TagIdsAsync(rechnung.Id)).ShouldBeEmpty();
        (await antwort.Content.LesenAsync<BelegDetailDto>())!.Tags.ShouldBeEmpty();
    }

    [Fact]
    public async Task Wechsel_zur_Gutschrift_loescht_Skonto_und_Tag()
    {
        var rechnung = await BelegAsync(b =>
        {
            b.SkontoProzent = 2m;
            b.Tags = [new BelegTag { TagId = _skonto.Id, GesetztAm = Jetzt }];
        });

        var antwort = await fabrik.ErzeugeClient(Rolle.Benutzer)
            .PutJsonAsync(Route(ApiRouten.Belege.Einzeln, rechnung.Id), Aenderung(rechnung) with { Belegart = Belegart.Gutschrift });

        antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await TagIdsAsync(rechnung.Id)).ShouldBeEmpty();
    }

    private async Task SchrittAsync(Guid belegId, decimal? skonto)
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        var schritt = scope.ServiceProvider.GetServices<IPipelineSchritt>().OfType<ZuordnungSchritt>().Single();
        var beleg = await db.Belege.SingleAsync(b => b.Id == belegId);
        beleg.SkontoProzent = skonto;
        var kontext = new VerarbeitungsKontext
        {
            Vorgang = new ImportVorgang(),
            Beleg = beleg,
            DateiPfad = "",
            Dateiname = "",
            Extraktion = new ExtraktionsErgebnis(),
        };

        await schritt.AusfuehrenAsync(kontext, CancellationToken.None);
        await db.SaveChangesAsync();
    }

    private async Task<Beleg> BelegAsync(Action<Beleg> anpassen)
    {
        var beleg = Testdaten.Beleg();
        anpassen(beleg);
        return await fabrik.SpeichernAsync(beleg);
    }

    private async Task LoescheSkontoTagAsync()
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        await db.Tags.Where(t => t.Id == _skonto.Id).ExecuteDeleteAsync();
    }

    private async Task<List<Guid>> TagIdsAsync(Guid belegId)
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        return await db.BelegTags.AsNoTracking().Where(t => t.BelegId == belegId).Select(t => t.TagId).ToListAsync();
    }

    private static BelegAendernDto Aenderung(Beleg b) => new(
        b.KorrespondentId,
        b.Belegart,
        b.Rechnungsnummer,
        b.Titel ?? "",
        b.Rechnungsdatum,
        b.Leistungsdatum,
        b.LeistungVon,
        b.LeistungBis,
        b.Faelligkeitsdatum,
        b.KategorieId,
        b.Waehrung,
        b.Netto,
        b.Steuer,
        b.Brutto,
        []);

    private static string Route(string vorlage, Guid id) => vorlage.Replace("{id}", id.ToString(), StringComparison.Ordinal);
}

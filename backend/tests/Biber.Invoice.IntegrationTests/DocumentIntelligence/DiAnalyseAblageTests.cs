using System.Security.Cryptography;
using System.Text;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.DocumentIntelligence;
using Biber.Invoice.IntegrationTests.Infrastruktur;

namespace Biber.Invoice.IntegrationTests.DocumentIntelligence;

/// <summary>Ablage der DI-Rohantwort als abgeleitete Datei unter <c>Pfade:Daten/di-analyse</c>.</summary>
[Collection("Api")]
public sealed class DiAnalyseAblageTests(ApiFabrik fabrik) : IAsyncLifetime
{
    public Task InitializeAsync() => fabrik.ZuruecksetzenAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Zweiter_Lauf_ueberschreibt_die_Datei()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());

        await fabrik.DiAnalyseAblegenAsync(beleg.Id, Encoding.UTF8.GetBytes("""{"lauf":1}"""));
        await fabrik.DiAnalyseAblegenAsync(beleg.Id, Encoding.UTF8.GetBytes("""{"lauf":2}"""));

        var datei = (await fabrik.DateienAsync(beleg.Id, DateiRolle.DiAnalyse)).ShouldHaveSingleItem();
        datei.Pfad.ShouldBe(DiAnalyseAblage.RelativerPfad(beleg.Id));
        datei.MimeType.ShouldBe("application/gzip");
        var gepackt = File.ReadAllBytes(Path.Combine(fabrik.DatenOrdner, datei.Pfad));
        datei.Groesse.ShouldBe(gepackt.Length);
        datei.Sha256.ShouldBe(Convert.ToHexStringLower(SHA256.HashData(gepackt)));
        Encoding.UTF8.GetString(DiAnalyseAblage.Entpacken(gepackt)).ShouldBe("""{"lauf":2}""");
    }

    [Fact]
    public async Task Ablagefehler_wirft_nicht_und_legt_keine_Datei_an()
    {
        var f = fabrik.MitDatenOrdner(fabrik.BlockierterDatenOrdner());
        var beleg = await f.SpeichernAsync(Testdaten.Beleg());

        await f.DiAnalyseAblegenAsync(beleg.Id, "{}"u8.ToArray());

        (await f.DateienAsync(beleg.Id, DateiRolle.DiAnalyse)).ShouldBeEmpty();
    }
}

using System.Net;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto;
using Biber.Invoice.Contracts.Dto.Korrespondenten;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.Logos;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using NSubstitute;
using SkiaSharp;

namespace Biber.Invoice.IntegrationTests.Logos;

/// <summary>Sofortiger Favicon-Abruf, sobald ein Korrespondent eine neue Domain bekommt.</summary>
[Collection("Api")]
public sealed class FaviconAutomatikTests(ApiFabrik fabrik)
{
    [Fact]
    public async Task Anlegen_mit_Website_plant_den_Abruf_ein()
    {
        var (f, planer) = MitPlaner();
        var client = f.ErzeugeClient(Rolle.Benutzer);

        var antwort = await client.PostJsonAsync(ApiRouten.Korrespondenten.Liste, Eingabe("Mit Website") with { Website = "www.mit-website.de" });

        antwort.StatusCode.ShouldBe(HttpStatusCode.Created);
        var detail = (await antwort.Content.LesenAsync<KorrespondentDetailDto>()).ShouldNotBeNull();
        planer.Received(1).Einplanen(detail.Id);
    }

    [Fact]
    public async Task Anlegen_ohne_Website_plant_nichts_ein()
    {
        var (f, planer) = MitPlaner();

        var antwort = await f.ErzeugeClient(Rolle.Benutzer).PostJsonAsync(ApiRouten.Korrespondenten.Liste, Eingabe("Ohne Website"));

        antwort.StatusCode.ShouldBe(HttpStatusCode.Created);
        planer.DidNotReceive().Einplanen(Arg.Any<Guid>());
    }

    [Fact]
    public async Task Geaenderte_Website_plant_ein_unveraenderte_nicht()
    {
        var (f, planer) = MitPlaner();
        var k = Testdaten.Korrespondent();
        k.Website = "https://alt.de";
        k.Domain = "alt.de";
        await f.SpeichernAsync(k);
        planer.ClearReceivedCalls();
        var client = f.ErzeugeClient(Rolle.Benutzer);

        (await client.PutJsonAsync(Einzeln(k.Id), Eingabe(k.Name) with { Website = "https://www.alt.de/impressum" })).StatusCode.ShouldBe(HttpStatusCode.OK);
        planer.DidNotReceive().Einplanen(Arg.Any<Guid>());

        (await client.PutJsonAsync(Einzeln(k.Id), Eingabe(k.Name) with { Website = "https://neu.de" })).StatusCode.ShouldBe(HttpStatusCode.OK);
        planer.Received(1).Einplanen(k.Id);
    }

    [Fact]
    public async Task Mit_hochgeladenem_Logo_wird_nicht_eingeplant()
    {
        var (f, planer) = MitPlaner();
        var k = Testdaten.Korrespondent();
        k.LogoQuelle = LogoQuelle.Upload;
        k.LogoPfad = "logos/x.png";
        await f.SpeichernAsync(k);

        (await f.ErzeugeClient(Rolle.Benutzer).PutJsonAsync(Einzeln(k.Id), Eingabe(k.Name) with { Website = "https://upload.de" }))
            .StatusCode.ShouldBe(HttpStatusCode.OK);

        planer.DidNotReceive().Einplanen(Arg.Any<Guid>());
    }

    [Fact]
    public async Task Job_setzt_das_Favicon_und_ersetzt_ein_altes()
    {
        var (f, favicons) = MitFavicons(LogoTestbilder.Png(32, 32, SKColors.Orange));
        var k = Testdaten.Korrespondent();
        k.Domain = "neu-favicon.de";
        await f.SpeichernAsync(k);
        await SetzenAsync(f, k.Id, LogoQuelle.Favicon);

        await JobAsync(f, k.Id);

        await favicons.Received(1).AbrufenAsync("neu-favicon.de", Arg.Any<CancellationToken>());
        var gespeichert = await KorrespondentAsync(f, k.Id);
        gespeichert.LogoQuelle.ShouldBe(LogoQuelle.Favicon);
        gespeichert.LogoPfad.ShouldNotBeNull();
    }

    [Fact]
    public async Task Job_laesst_ein_hochgeladenes_Logo_stehen()
    {
        var (f, favicons) = MitFavicons(LogoTestbilder.Png(32, 32, SKColors.Orange));
        var k = Testdaten.Korrespondent();
        k.Domain = "mit-upload-auto.de";
        await f.SpeichernAsync(k);
        await SetzenAsync(f, k.Id, LogoQuelle.Upload);

        await JobAsync(f, k.Id);

        await favicons.DidNotReceive().AbrufenAsync(Arg.Any<string>(), Arg.Any<CancellationToken>());
        (await KorrespondentAsync(f, k.Id)).LogoQuelle.ShouldBe(LogoQuelle.Upload);
    }

    private (ApiFabrik Fabrik, IFaviconPlaner Planer) MitPlaner()
    {
        var planer = Substitute.For<IFaviconPlaner>();
        return (fabrik.MitDiensten(d => d.AddSingleton(planer)), planer);
    }

    private (ApiFabrik Fabrik, IFaviconAbruf Favicons) MitFavicons(byte[]? bild)
    {
        var favicons = Substitute.For<IFaviconAbruf>();
        favicons.AbrufenAsync(Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(bild);
        var planer = Substitute.For<IFaviconPlaner>();
        return (fabrik.MitDiensten(d => d.AddSingleton(favicons).AddSingleton(planer)), favicons);
    }

    private static async Task SetzenAsync(ApiFabrik f, Guid id, LogoQuelle quelle)
    {
        using var scope = f.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        var korrespondent = await db.Korrespondenten.SingleAsync(x => x.Id == id);
        await scope.ServiceProvider.GetRequiredService<ILogoDienst>()
            .SetzenAsync(korrespondent, LogoTestbilder.Png(32, 32, SKColors.Blue), quelle, erzwingen: true, default);
    }

    private static async Task JobAsync(ApiFabrik f, Guid id)
    {
        using var scope = f.ErzeugeScope();
        await scope.ServiceProvider.GetRequiredService<FaviconAbrufJob>().AusfuehrenAsync(id, default);
    }

    private static async Task<Korrespondent> KorrespondentAsync(ApiFabrik f, Guid id)
    {
        using var scope = f.ErzeugeScope();
        return await scope.ServiceProvider.GetRequiredService<BiberDbContext>().Korrespondenten.AsNoTracking().SingleAsync(k => k.Id == id);
    }

    private static string Einzeln(Guid id) => ApiRouten.Korrespondenten.Einzeln.Replace("{id}", id.ToString(), StringComparison.Ordinal);

    private static KorrespondentAendernDto Eingabe(string name) => new(
        name, [], null, null, null, [], null, null, true, false, null, new MatchingDto(MatchingAlgorithmus.Keiner, null, false));
}

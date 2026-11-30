using System.Net;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Kosit;

namespace Biber.Invoice.UnitTests.Kosit;

/// <summary><see cref="KositClient.BegriffeAsync"/>: Antwort lesen, 4xx → null, 5xx und Unlesbares → nicht erreichbar.</summary>
public sealed class KositClientBegriffeTests
{
    private sealed class FesteAntwort(HttpStatusCode status, string inhalt) : HttpMessageHandler
    {
        public string? Pfad { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage anfrage, CancellationToken ct)
        {
            Pfad = anfrage.RequestUri!.AbsolutePath;
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(inhalt) });
        }
    }

    private static (KositClient Client, FesteAntwort Handler) Client(HttpStatusCode status, string inhalt)
    {
        var handler = new FesteAntwort(status, inhalt);
        return (new KositClient(new HttpClient(handler) { BaseAddress = new Uri("http://kosit:8080/") }), handler);
    }

    [Fact]
    public async Task Liest_die_Begriffe_in_der_Reihenfolge_der_Antwort()
    {
        var (client, handler) = Client(HttpStatusCode.OK, """
            <?xml version="1.0" encoding="UTF-8"?>
            <begriffe><begriff id="BT-1" bezeichnung="Rechnungsnummer" src="/a/b"/><begriff id="BG-4" bezeichnung="" src="/a/c[1]"/><begriff id="" bezeichnung="x" src="/a"/></begriffe>
            """);

        var begriffe = await client.BegriffeAsync([1], CancellationToken.None);

        handler.Pfad.ShouldBe("/begriffe");
        begriffe.ShouldNotBeNull().ShouldBe([new KositBegriff("BT-1", "Rechnungsnummer", "/a/b"), new KositBegriff("BG-4", "", "/a/c[1]")]);
    }

    [Theory]
    [InlineData(HttpStatusCode.UnprocessableEntity)]
    [InlineData(HttpStatusCode.RequestEntityTooLarge)]
    [InlineData(HttpStatusCode.BadRequest)]
    public async Task Nicht_darstellbar_liefert_null(HttpStatusCode status)
    {
        var (client, _) = Client(status, "Nicht darstellbar");

        (await client.BegriffeAsync([1], CancellationToken.None)).ShouldBeNull();
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError, "kaputt")]
    [InlineData(HttpStatusCode.OK, "kein xml")]
    public async Task Fehler_des_Dienstes_gelten_als_nicht_erreichbar(HttpStatusCode status, string inhalt)
    {
        var (client, _) = Client(status, inhalt);

        await Should.ThrowAsync<KositNichtErreichbarException>(() => client.BegriffeAsync([1], CancellationToken.None));
    }
}

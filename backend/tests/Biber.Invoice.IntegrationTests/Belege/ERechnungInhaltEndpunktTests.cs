using System.Net;
using System.Security.Cryptography;
using System.Text;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Biber.Invoice.IntegrationTests.Belege;

/// <summary><c>GET /api/belege/{id}/erechnung-inhalt</c>: Dateiwahl, Begriffe vom Sidecar, Fehlerfälle.</summary>
[Collection("Api")]
public sealed class ERechnungInhaltEndpunktTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private static readonly DateTimeOffset Jetzt = new(2026, 11, 30, 8, 0, 0, TimeSpan.Zero);
    private const string PfadNummer = "/rsm:CrossIndustryInvoice/rsm:ExchangedDocument/ram:ID";

    private static string Cii(string nummer) => $"""
        <?xml version="1.0" encoding="UTF-8"?>
        <rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100">
          <rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
          <rsm:ExchangedDocument><ram:ID>{nummer}</ram:ID></rsm:ExchangedDocument>
        </rsm:CrossIndustryInvoice>
        """;

    private readonly FakeKosit _kosit = new();

    // Abgeleitete Fabrik mit dem Fake-Sidecar; sie hat einen eigenen TempOrdner und damit eine eigene Ablage.
    private ApiFabrik _mit = null!;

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

        _mit = fabrik.MitDiensten(d =>
        {
            d.RemoveAll<IKositClient>();
            d.AddSingleton<IKositClient>(_kosit);
        });
    }

    public async Task DisposeAsync() => await _mit.DisposeAsync();

    private static string Route(Guid id) => ApiRouten.Belege.ERechnungInhalt.Replace("{id}", id.ToString());

    private HttpClient Client() => _mit.ErzeugeClient(Rolle.NurLesen);

    private async Task DateiAsync(Guid belegId, DateiRolle rolle, string name, string? inhalt, string mimeType, int minutenFrueher = 0)
    {
        var pfad = $"{belegId}/{name}";
        var bytes = Encoding.UTF8.GetBytes(inhalt ?? "");
        if (inhalt is not null)
        {
            var absolut = Path.Combine(_mit.TempOrdner, "ablage", pfad);
            Directory.CreateDirectory(Path.GetDirectoryName(absolut)!);
            await File.WriteAllBytesAsync(absolut, bytes);
        }

        await fabrik.SpeichernAsync(new BelegDatei
        {
            Id = Guid.NewGuid(),
            BelegId = belegId,
            Rolle = rolle,
            Pfad = pfad,
            Sha256 = Convert.ToHexStringLower(SHA256.HashData(bytes)),
            Groesse = bytes.Length,
            MimeType = mimeType,
            AbgelegtAm = Jetzt.AddMinutes(-minutenFrueher),
        });
    }

    private static IEnumerable<ERechnungKnotenDto> Alle(ERechnungKnotenDto k) => [k, .. k.Kinder.SelectMany(Alle)];

    private async Task<ERechnungInhaltDto> LadenAsync(Guid id)
    {
        var antwort = await Client().GetAsync(Route(id));
        antwort.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await antwort.Content.LesenAsync<ERechnungInhaltDto>()).ShouldNotBeNull();
    }

    [Fact]
    public async Task Liefert_die_eingebettete_XML_mit_Begriffen()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(beleg.Id, DateiRolle.Original, "rechnung.pdf", "%PDF", "application/pdf");
        await DateiAsync(beleg.Id, DateiRolle.EingebettetesXml, "factur-x.xml", Cii("RE-1"), "application/xml");

        var inhalt = await LadenAsync(beleg.Id);

        inhalt.Syntax.ShouldBe(ERechnungSyntax.Cii);
        inhalt.Profil.ShouldBe("urn:cen.eu:en16931:2017");
        inhalt.Rolle.ShouldBe(DateiRolle.EingebettetesXml);
        inhalt.Datei.ShouldBe("factur-x.xml");
        inhalt.Beschriftung.ShouldBe(ERechnungBeschriftung.Vollstaendig);
        inhalt.Elemente.ShouldBe(6);
        var nummer = Alle(inhalt.Wurzel).Single(k => k.Pfad == PfadNummer);
        nummer.Wert.ShouldBe("RE-1");
        nummer.Begriffe.ShouldBe([new ERechnungBegriffDto("BT-1", "Rechnungsnummer")]);
        nummer.VerwendetFuer.ShouldBe("Rechnungsnummer");
    }

    [Fact]
    public async Task Ohne_eingebettete_XML_das_Original_wenn_es_XML_ist()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(beleg.Id, DateiRolle.Original, "xrechnung.xml", Cii("RE-ORIG"), "application/xml");

        var inhalt = await LadenAsync(beleg.Id);

        inhalt.Rolle.ShouldBe(DateiRolle.Original);
        Alle(inhalt.Wurzel).Single(k => k.Pfad == PfadNummer).Wert.ShouldBe("RE-ORIG");
    }

    [Fact]
    public async Task Die_neueste_eingebettete_XML_gilt()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(beleg.Id, DateiRolle.EingebettetesXml, "alt.xml", Cii("RE-ALT"), "application/xml", minutenFrueher: 10);
        await DateiAsync(beleg.Id, DateiRolle.EingebettetesXml, "neu.xml", Cii("RE-NEU"), "application/xml");

        var inhalt = await LadenAsync(beleg.Id);

        Alle(inhalt.Wurzel).Single(k => k.Pfad == PfadNummer).Wert.ShouldBe("RE-NEU");
    }

    [Fact]
    public async Task Ohne_XML_ohne_Beleg_oder_ohne_Datei_404()
    {
        var nurPdf = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(nurPdf.Id, DateiRolle.Original, "rechnung.pdf", "%PDF", "application/pdf");
        var ohneDatei = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(ohneDatei.Id, DateiRolle.EingebettetesXml, "weg.xml", null, "application/xml");
        var client = Client();

        (await client.GetAsync(Route(nurPdf.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(Route(ohneDatei.Id))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await client.GetAsync(Route(Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Kaputte_XML_422()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(beleg.Id, DateiRolle.EingebettetesXml, "kaputt.xml", "<rsm:Cross", "application/xml");

        var antwort = await Client().GetAsync(Route(beleg.Id));

        antwort.StatusCode.ShouldBe(HttpStatusCode.UnprocessableEntity);
        (await antwort.Content.LesenAsync<ProblemDetails>()).ShouldNotBeNull().Title.ShouldBe("Die XML-Datei ist nicht lesbar.");
    }

    [Fact]
    public async Task Pruefdienst_weg_liefert_den_Baum_ohne_Begriffe()
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(beleg.Id, DateiRolle.EingebettetesXml, "factur-x.xml", Cii("RE-1"), "application/xml");
        _kosit.NichtErreichbar = true;

        var inhalt = await LadenAsync(beleg.Id);

        inhalt.Beschriftung.ShouldBe(ERechnungBeschriftung.PruefdienstNichtErreichbar);
        Alle(inhalt.Wurzel).ShouldAllBe(k => k.Begriffe.Count == 0);
        Alle(inhalt.Wurzel).Single(k => k.Pfad == PfadNummer).Wert.ShouldBe("RE-1");
    }

    [Fact]
    public async Task Sidecar_lehnt_ab_oder_Syntax_unbekannt_NichtUnterstuetzt()
    {
        var abgelehnt = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(abgelehnt.Id, DateiRolle.EingebettetesXml, "factur-x.xml", Cii("RE-1"), "application/xml");
        var zugferd1 = await fabrik.SpeichernAsync(Testdaten.Beleg());
        await DateiAsync(
            zugferd1.Id, DateiRolle.EingebettetesXml, "zugferd.xml",
            "<rsm:CrossIndustryDocument xmlns:rsm=\"urn:ferd:CrossIndustryDocument:invoice:1p0\"/>", "application/xml");
        _kosit.Begriffe = null;

        (await LadenAsync(abgelehnt.Id)).Beschriftung.ShouldBe(ERechnungBeschriftung.NichtUnterstuetzt);
        var unbekannt = await LadenAsync(zugferd1.Id);
        unbekannt.Syntax.ShouldBe(ERechnungSyntax.Unbekannt);
        unbekannt.Beschriftung.ShouldBe(ERechnungBeschriftung.NichtUnterstuetzt);
        _kosit.Aufrufe.ShouldBe(1);
    }

    [Fact]
    public async Task Anonym_401() =>
        (await fabrik.ErzeugeAnonymenClient().GetAsync(Route(Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

    private sealed class FakeKosit : IKositClient
    {
        public IReadOnlyList<KositBegriff>? Begriffe { get; set; } = [new("BT-1", "Rechnungsnummer", PfadNummer)];
        public bool NichtErreichbar { get; set; }
        public int Aufrufe { get; private set; }

        public Task<KositErgebnis> ValidierenAsync(byte[] xml, CancellationToken ct) => throw new NotSupportedException();

        public Task<string> VisualisierenAsync(byte[] xml, CancellationToken ct) => throw new NotSupportedException();

        public Task<IReadOnlyList<KositBegriff>?> BegriffeAsync(byte[] xml, CancellationToken ct)
        {
            Aufrufe++;
            return NichtErreichbar ? throw new KositNichtErreichbarException("weg") : Task.FromResult(Begriffe);
        }
    }
}

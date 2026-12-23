using System.Runtime.CompilerServices;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Zusammenfuehren;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.DocumentIntelligence;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using NSubstitute;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Fonts.Standard14Fonts;
using UglyToad.PdfPig.Writer;

namespace Biber.Invoice.IntegrationTests.Pipeline;

/// <summary>E-Rechnung (XML) und PDF derselben Mail werden ein Beleg.</summary>
[Collection("Api")]
public sealed class ZusammenfuehrenTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private const string XmlDatei = "06_XRechnung-UBL_Wolkenwerk-Software_Abo-Rechnung_Lastschrift.xml";

    private static readonly ImportHerkunft Mail =
        new(MailMessageId: "<r1@lieferant.test>", MailAbsender: "r@lieferant.test", MailBetreff: "Ihre Rechnung");

    private readonly FakeDiClient _di = new();
    private readonly IKositClient _kosit = Substitute.For<IKositClient>();
    private ApiFabrik _f = null!;

    public async Task InitializeAsync()
    {
        _kosit.ValidierenAsync(default!, default).ReturnsForAnyArgs(new KositErgebnis(true, []));
        _kosit.VisualisierenAsync(default!, default).ReturnsForAnyArgs("<html/>");
        _f = fabrik.MitSofortVerarbeitung().MitDiensten(d =>
        {
            d.RemoveAll<IDocumentIntelligenceClient>();
            d.AddSingleton<IDocumentIntelligenceClient>(_di);
            d.RemoveAll<IKositClient>();
            d.AddSingleton(_kosit);
        });
        await _f.ZuruecksetzenAsync();
        await _f.DiEinstellenAsync();
    }

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task XML_und_passendes_PDF_werden_ein_Beleg_ohne_Document_Intelligence()
    {
        var xml = await XmlImportierenAsync();
        var pdf = Pdf(await PassenderTextAsync());

        var vorgang = await _f.ImportiereAsync("Rechnung.pdf", pdf, ImportQuelle.Mail, Mail);

        vorgang.Status.ShouldBe(ImportStatus.Fertig);
        vorgang.Ergebnis.ShouldBe(FassungsZusammenfuehrer.Ergebnis);
        vorgang.BelegId.ShouldBe(xml.BelegId);
        vorgang.StagingPfad.ShouldBeNull();
        _di.Aufrufe.ShouldBe(0);
        var beleg = (await BelegeAsync()).ShouldHaveSingleItem();
        beleg.ExtraktionsQuelle.ShouldBe(ExtraktionsQuelle.XRechnung);
        beleg.Seitenanzahl.ShouldBe(2);
        beleg.Dateien.Single(d => d.Rolle == DateiRolle.Original).MimeType.ShouldBe("application/xml");
        beleg.Dateien.ShouldContain(d => d.Rolle == DateiRolle.Vorschau);
        var fassung = beleg.Dateien.Single(d => d.Rolle == DateiRolle.PdfFassung);
        fassung.Sha256.ShouldBe(vorgang.Sha256);
        (await File.ReadAllBytesAsync(Path.Combine(_f.TempOrdner, "ablage", fassung.Pfad))).ShouldBe(pdf);
    }

    [Fact]
    public async Task Erneut_auslesen_behaelt_PDF_Seitenzahl_und_Vorschau()
    {
        var xml = await XmlImportierenAsync();
        await _f.ImportiereAsync("Rechnung.pdf", Pdf(await PassenderTextAsync()), ImportQuelle.Mail, Mail);

        using (var scope = _f.ErzeugeScope())
        {
            await scope.ServiceProvider.GetRequiredService<IVerarbeitungsStarter>()
                .ErneutVerarbeitenAsync(xml.BelegId!.Value, CancellationToken.None);
        }

        var beleg = (await BelegeAsync()).ShouldHaveSingleItem();
        beleg.Seitenanzahl.ShouldBe(2);
        beleg.Dateien.ShouldContain(d => d.Rolle == DateiRolle.PdfFassung);
        var vorschau = beleg.Dateien.Single(d => d.Rolle == DateiRolle.Vorschau);
        File.Exists(Path.Combine(_f.DatenOrdner, vorschau.Pfad)).ShouldBeTrue();
        _di.Aufrufe.ShouldBe(0);
    }

    [Fact]
    public async Task Scan_wird_nach_dem_Auslesen_zusammengefuehrt()
    {
        await XmlImportierenAsync();
        _di.Ergebnis = new ExtraktionsErgebnis
        {
            Quelle = ExtraktionsQuelle.DocumentIntelligence,
            Volltext = string.Join('\n', await PassenderTextAsync()),
            Seiten = 1,
        };

        var vorgang = await _f.ImportiereAsync("Rechnung.pdf", Pdf([]), ImportQuelle.Mail, Mail);

        vorgang.Ergebnis.ShouldBe(FassungsZusammenfuehrer.Ergebnis);
        _di.Aufrufe.ShouldBe(1);
        (await BelegeAsync()).ShouldHaveSingleItem();
    }

    [Fact]
    public async Task Abweichendes_PDF_bleibt_ein_eigener_Beleg()
    {
        await XmlImportierenAsync();
        var text = await PassenderTextAsync();
        text[1] = "Gesamt 1,11 EUR";

        var vorgang = await _f.ImportiereAsync("Rechnung.pdf", Pdf(text), ImportQuelle.Mail, Mail);

        vorgang.Ergebnis.ShouldBe("1 Beleg angelegt");
        (await BelegeAsync()).Count.ShouldBe(2);
    }

    [Fact]
    public async Task PDF_einer_anderen_Mail_wird_nicht_zusammengefuehrt()
    {
        await XmlImportierenAsync();

        await _f.ImportiereAsync(
            "Rechnung.pdf", Pdf(await PassenderTextAsync()), ImportQuelle.Mail, Mail with { MailMessageId = "<r2@lieferant.test>" });

        (await BelegeAsync()).Count.ShouldBe(2);
    }

    [Fact]
    public async Task PDF_wartet_ohne_Versuch_auf_die_laufende_E_Rechnung()
    {
        // KoSIT ist kurz weg: Die E-Rechnung wartet auf ihren zweiten Versuch.
        var erreichbar = false;
        _kosit.ValidierenAsync(default!, default).ReturnsForAnyArgs(
            _ => erreichbar ? new KositErgebnis(true, []) : throw new KositNichtErreichbarException("weg"));
        var xml = await XmlImportierenAsync();
        xml.Status.ShouldBe(ImportStatus.Wartet);
        var text = await PassenderTextAsync();

        var pdf = await _f.ImportiereAsync("Rechnung.pdf", Pdf(text), ImportQuelle.Mail, Mail);

        pdf.Status.ShouldBe(ImportStatus.Angenommen);
        pdf.Versuche.ShouldBe(0);
        _f.Planer().Verzoegert.ShouldContain((pdf.Id, ZusammenfuehrenSchritt.Wartezeit));

        erreichbar = true;
        await _f.Planer().AusfuehrenAsync(xml.Id);
        await _f.Planer().AusfuehrenAsync(pdf.Id);

        (await _f.VorgangAsync(pdf.Id)).Ergebnis.ShouldBe(FassungsZusammenfuehrer.Ergebnis);
        (await BelegeAsync()).ShouldHaveSingleItem();
    }

    [Fact]
    public async Task Dasselbe_PDF_spaeter_noch_einmal_ist_eine_Dublette()
    {
        var xml = await XmlImportierenAsync();
        var pdf = Pdf(await PassenderTextAsync());
        await _f.ImportiereAsync("Rechnung.pdf", pdf, ImportQuelle.Mail, Mail);

        var vorgang = await _f.ImportiereAsync("Rechnung.pdf", pdf);

        vorgang.Status.ShouldBe(ImportStatus.Dublette);
        (await _f.BelegAsync(vorgang.BelegId!.Value)).DuplikatVonId.ShouldBe(xml.BelegId);
    }

    private Task<ImportVorgang> XmlImportierenAsync() =>
        _f.ImportiereAsync("Rechnung.xml", File.ReadAllBytes(Path.Combine(Ordner(), XmlDatei)), ImportQuelle.Mail, Mail);

    /// <summary>Zeilen eines PDFs, das dieselbe Rechnung wie das XML zeigt.</summary>
    private static async Task<string[]> PassenderTextAsync()
    {
        var xml = await File.ReadAllBytesAsync(Path.Combine(Ordner(), XmlDatei));
        var e = new Infrastructure.Module.ERechnung.ERechnungParser().Parsen(xml);
        return
        [
            $"Rechnung Nr. {e.Rechnungsnummer}",
            $"Gesamt {e.Brutto:0.00} EUR",
            $"Netto {e.Netto:0.00} EUR",
            .. e.Positionen.Select(p => $"Position {p.Nr} {p.Gesamt:0.00} EUR"),
        ];
    }

    private async Task<List<Beleg>> BelegeAsync()
    {
        using var scope = _f.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        return await db.Belege.AsNoTracking().Include(b => b.Dateien).ToListAsync();
    }

    /// <summary>Zweiseitiges PDF; ohne Zeilen hat es wie ein Scan keine Textebene.</summary>
    private static byte[] Pdf(string[] zeilen)
    {
        var builder = new PdfDocumentBuilder();
        var schrift = builder.AddStandard14Font(Standard14Font.Helvetica);
        var seite = builder.AddPage(PageSize.A4);
        var y = 800d;
        foreach (var zeile in zeilen)
        {
            seite.AddText(zeile, 11, new PdfPoint(40, y), schrift);
            y -= 16;
        }

        builder.AddPage(PageSize.A4);
        return builder.Build();
    }

    private static string Ordner([CallerFilePath] string quelle = "") =>
        Path.GetFullPath(Path.Combine(Path.GetDirectoryName(quelle)!, "../../../../Beispiel-Rechnungen"));
}

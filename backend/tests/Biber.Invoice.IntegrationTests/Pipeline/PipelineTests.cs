using System.Collections.Concurrent;
using System.Security.Cryptography;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Ablage;
using Biber.Invoice.Infrastructure.Module.AutoMatching;
using Biber.Invoice.Infrastructure.Module.Belege.Schreiben;
using Biber.Invoice.Infrastructure.Module.Formaterkennung;
using Biber.Invoice.Infrastructure.Module.HashDublette;
using Biber.Invoice.Infrastructure.Module.KorrespondentZuordnung;
using Biber.Invoice.Infrastructure.Module.Pipeline;
using Biber.Invoice.Infrastructure.Module.Pruefungen;
using Biber.Invoice.Infrastructure.Module.Zuordnung;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Hangfire;
using Hangfire.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using NSubstitute;

namespace Biber.Invoice.IntegrationTests.Pipeline;

[Collection("Api")]
public sealed class PipelineTests(ApiFabrik fabrik)
{
    private static readonly byte[] Pdf = "%PDF-1.7 Testinhalt"u8.ToArray();

    /// <summary>
    /// Diese Tests prüfen den Orchestrator mit eigenen Test-Schritten; die echte Formaterkennung würde
    /// die Platzhalter-Dateien ablehnen, der echte Dubletten-Check die mehrfach importierten Bytes
    /// (der hat <see cref="HashDubletteTests"/>) – beide werden deshalb entfernt, ebenso die echte Korrespondent-Zuordnung,
    /// die Zuordnung von Kategorie und Tags, die echten Prüfungen und die Ablage (die hat <see cref="AblageTests"/>).
    /// </summary>
    private ApiFabrik NurOrchestrator() =>
        fabrik.MitSofortVerarbeitung().MitDiensten(d =>
        {
            foreach (var eintrag in d.Where(e => e.ServiceType == typeof(IPipelineSchritt)
                && (e.ImplementationType == typeof(FormaterkennungSchritt) || e.ImplementationType == typeof(HashDubletteSchritt)
                    || e.ImplementationType == typeof(KorrespondentZuordnungSchritt) || e.ImplementationType == typeof(ZuordnungSchritt)
                    || e.ImplementationType == typeof(AutoZuordnungSchritt)
                    || e.ImplementationType == typeof(PruefungenSchritt) || e.ImplementationType == typeof(AblageSchritt))).ToList())
            {
                d.Remove(eintrag);
            }
        });

    [Fact]
    public async Task Annahme_legt_Staging_Datei_mit_korrektem_SHA256_an()
    {
        var f = NurOrchestrator();

        var vorgang = await f.ImportiereAsync("Rechnung.PDF", Pdf);

        vorgang.Sha256.ShouldBe(Convert.ToHexStringLower(SHA256.HashData(Pdf)));
        vorgang.Groesse.ShouldBe(Pdf.Length);
        vorgang.StagingPfad.ShouldNotBeNull();
        vorgang.StagingPfad.ShouldStartWith(Path.Combine(f.TempOrdner, "staging", "20260115"));
        Path.GetExtension(vorgang.StagingPfad).ShouldBe(".pdf");
        (await File.ReadAllBytesAsync(vorgang.StagingPfad)).ShouldBe(Pdf);
    }

    [Fact]
    public async Task Ohne_weitere_Schritte_endet_der_Vorgang_Fertig_mit_Beleg_Fertig()
    {
        var f = NurOrchestrator();

        var vorgang = await f.ImportiereAsync("rechnung.pdf", Pdf);

        vorgang.Status.ShouldBe(ImportStatus.Fertig);
        vorgang.Ergebnis.ShouldBe("1 Beleg angelegt");
        vorgang.Versuche.ShouldBe(0);
        vorgang.BeendetAm.ShouldBe(f.Zeit.GetUtcNow());
        vorgang.Schritte.ShouldAllBe(s => s.Status == "ok");
        var beleg = await BelegAsync(f, vorgang.BelegId!.Value);
        beleg.Status.ShouldBe(BelegStatus.Fertig);
        beleg.ImportVorgangId.ShouldBe(vorgang.Id);
        beleg.Quelle.ShouldBe(ImportQuelle.Upload);
        beleg.ExtraktionsQuelle.ShouldBe(ExtraktionsQuelle.Manuell);
    }

    [Fact]
    public async Task Schritte_laufen_in_der_Reihenfolge_ihrer_Konstanten()
    {
        var protokoll = new ConcurrentQueue<string>();
        var f = NurOrchestrator().MitDiensten(d =>
        {
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.Pruefungen, "Prüfungen", protokoll));
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.HashDublette, "Dubletten-Check", protokoll));
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.Korrespondent, "Korrespondent", protokoll));
        });

        var vorgang = await f.ImportiereAsync("rechnung.pdf", Pdf);

        protokoll.ShouldBe(["Dubletten-Check", "Korrespondent", "Prüfungen"]);
        vorgang.Schritte.Select(s => s.Name).ShouldBe(["Dubletten-Check", "Zusammenführen", "E-Rechnung lesen", "KoSIT-Validierung", "Belegprüfung", "Document Intelligence", "Inhalt prüfen", "Zusammenführen nach Auslesen", "Daten übernehmen", "Vorschau", "Korrespondent", "Positionen", "Fachliche Dublette", "Gutschrift zuordnen", "Prüfungen"]);
        vorgang.Status.ShouldBe(ImportStatus.Fertig);
    }

    [Fact]
    public async Task Beendet_stoppt_die_Pipeline_mit_dem_genannten_Status()
    {
        var protokoll = new ConcurrentQueue<string>();
        var f = NurOrchestrator().MitDiensten(d =>
        {
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(
                SchrittReihenfolge.HashDublette, "Dubletten-Check", protokoll, _ => SchrittErgebnis.Beendet(ImportStatus.Dublette, "Dublette von 26-0912")));
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.Formaterkennung, "Format", protokoll));
        });

        var vorgang = await f.ImportiereAsync("rechnung.pdf", Pdf);

        vorgang.Status.ShouldBe(ImportStatus.Dublette);
        vorgang.Ergebnis.ShouldBe("Dublette von 26-0912");
        protokoll.ShouldBe(["Dubletten-Check"]);
        vorgang.Schritte[0].Status.ShouldBe("ok");
        vorgang.Schritte.Skip(1).ShouldAllBe(s => s.Status == "offen");
    }

    [Theory]
    [InlineData(1, 1)]
    [InlineData(2, 4)]
    [InlineData(3, 10)]
    [InlineData(4, 20)]
    [InlineData(5, 30)]
    public void Backoff_wartet_1_4_10_20_30_Minuten(int versuch, int minuten)
    {
        VerarbeitungsJob.Wartezeit(versuch).ShouldBe(TimeSpan.FromMinutes(minuten));
    }

    [Fact]
    public async Task SpaeterErneut_wartet_mit_Backoff_und_endet_nach_5_Versuchen_im_Fehler_mit_Tag_zu_pruefen()
    {
        var meldungen = Substitute.For<IBenachrichtigungsDienst>();
        var protokoll = new ConcurrentQueue<string>();
        var f = NurOrchestrator().MitDiensten(d =>
        {
            d.AddSingleton(meldungen);
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(
                SchrittReihenfolge.DocumentIntelligence, "Document Intelligence", protokoll, _ => SchrittErgebnis.SpaeterErneut("Document Intelligence nicht erreichbar")));
        });

        var vorgang = await f.ImportiereAsync("rechnung.pdf", Pdf);

        int[] erwartet = [1, 4, 10, 20];
        for (var versuch = 1; versuch <= erwartet.Length; versuch++)
        {
            var wartezeit = TimeSpan.FromMinutes(erwartet[versuch - 1]);
            vorgang.Status.ShouldBe(ImportStatus.Wartet);
            vorgang.Versuche.ShouldBe(versuch);
            vorgang.Ergebnis.ShouldBe("Document Intelligence nicht erreichbar");
            vorgang.NaechsterVersuchAm.ShouldBe(f.Zeit.GetUtcNow() + wartezeit);
            f.Planer().Verzoegert[^1].ShouldBe((vorgang.Id, wartezeit));

            f.Zeit.Vorspulen(wartezeit);
            await f.Planer().AusfuehrenAsync(vorgang.Id);
            vorgang = await f.VorgangAsync(vorgang.Id);
        }

        protokoll.Count.ShouldBe(5); // jeder Versuch führt alle Schritte erneut aus
        vorgang.Status.ShouldBe(ImportStatus.Fehler);
        vorgang.Versuche.ShouldBe(VerarbeitungsJob.MaxVersuche);
        vorgang.Fehler.ShouldBe("Document Intelligence nicht erreichbar");
        vorgang.NaechsterVersuchAm.ShouldBeNull();
        f.Planer().Verzoegert.Count.ShouldBe(4);

        var beleg = await BelegAsync(f, vorgang.BelegId!.Value);
        beleg.Status.ShouldBe(BelegStatus.Fehler);
        beleg.Tags.Select(t => t.TagId).ShouldBe([SystemIds.TagZuPruefen]);
        await meldungen.Received(1).MeldenAsync(
            Arg.Is<NeueBenachrichtigung>(m => m.Art == BenachrichtigungArt.ImportFehler && m.Schweregrad == Schweregrad.Fehler),
            Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Exception_eines_Schritts_zaehlt_als_Versuch_und_verwirft_dessen_Aenderungen()
    {
        var protokoll = new ConcurrentQueue<string>();
        var f = NurOrchestrator().MitDiensten(d =>
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.Korrespondent, "Korrespondent", protokoll, k =>
            {
                k.Beleg.Rechnungsnummer = "halbfertig";
                throw new IOException("Datei gesperrt");
            })));

        var vorgang = await f.ImportiereAsync("rechnung.pdf", Pdf);

        vorgang.Status.ShouldBe(ImportStatus.Wartet);
        vorgang.Versuche.ShouldBe(1);
        vorgang.Ergebnis.ShouldBe("Korrespondent: Datei gesperrt");
        vorgang.Schritte.Single(s => s.Name == "Korrespondent").Status.ShouldBe("fehler");
        (await BelegAsync(f, vorgang.BelegId!.Value)).Rechnungsnummer.ShouldBeNull();
    }

    [Fact]
    public async Task Pausiert_zaehlt_nicht_als_Versuch_und_PausierteFortsetzen_plant_neu_ein()
    {
        var pausieren = true;
        var protokoll = new ConcurrentQueue<string>();
        var f = NurOrchestrator().MitDiensten(d =>
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.DocumentIntelligence, "Document Intelligence", protokoll, _ =>
                pausieren ? SchrittErgebnis.Pausiert("DI-Limit erreicht") : SchrittErgebnis.Weiter)));

        var vorgang = await f.ImportiereAsync("rechnung.pdf", Pdf);

        vorgang.Status.ShouldBe(ImportStatus.Pausiert);
        vorgang.Versuche.ShouldBe(0);
        vorgang.Ergebnis.ShouldBe("DI-Limit erreicht");
        f.Planer().Verzoegert.ShouldBeEmpty();

        pausieren = false;
        int fortgesetzt;
        using (var scope = f.ErzeugeScope())
        {
            fortgesetzt = await scope.ServiceProvider.GetRequiredService<IImportDienst>().PausierteFortsetzenAsync(CancellationToken.None);
        }

        fortgesetzt.ShouldBeGreaterThanOrEqualTo(1);
        vorgang = await f.VorgangAsync(vorgang.Id);
        vorgang.Status.ShouldBe(ImportStatus.Fertig);
        vorgang.Versuche.ShouldBe(0);
        protokoll.Count.ShouldBe(2);
    }

    [Theory]
    [InlineData("foto_beleg.heic")]
    [InlineData("rechnung.docx")]
    [InlineData("ohne_endung")]
    public async Task Unzulaessiges_Format_wird_abgelehnt(string dateiname)
    {
        var meldungen = Substitute.For<IBenachrichtigungsDienst>();
        var f = NurOrchestrator().MitDiensten(d => d.AddSingleton(meldungen));

        var vorgang = await f.ImportiereAsync(dateiname, Pdf);

        vorgang.Status.ShouldBe(ImportStatus.Abgelehnt);
        vorgang.Fehler.ShouldBe("Format nicht unterstützt. Erlaubt sind PDF, XML, PNG, JPG und TIFF.");
        vorgang.StagingPfad.ShouldBeNull();
        vorgang.BelegId.ShouldBeNull();
        Directory.Exists(Path.Combine(f.TempOrdner, "staging")).ShouldBeFalse();
        await meldungen.Received(1).MeldenAsync(
            Arg.Is<NeueBenachrichtigung>(m => m.Art == BenachrichtigungArt.ImportFehler),
            Arg.Any<CancellationToken>());
    }

    [Theory]
    [InlineData("a.pdf")]
    [InlineData("a.XML")]
    [InlineData("a.png")]
    [InlineData("a.Jpg")]
    [InlineData("a.jpeg")]
    [InlineData("a.TIF")]
    [InlineData("a.tiff")]
    public async Task Zulaessige_Formate_werden_angenommen(string dateiname)
    {
        var f = NurOrchestrator();

        var vorgang = await f.ImportiereAsync(dateiname, Pdf);

        vorgang.Status.ShouldBe(ImportStatus.Fertig);
    }

    [Fact]
    public async Task ExtraktionUebernehmen_ist_idempotent()
    {
        var protokoll = new ConcurrentQueue<string>();
        var f = NurOrchestrator().MitDiensten(d =>
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.DocumentIntelligence, "Document Intelligence", protokoll, k =>
            {
                k.Extraktion = Extraktion();
                return SchrittErgebnis.Weiter;
            })));
        var vorgang = await f.ImportiereAsync("rechnung.pdf", Pdf);
        vorgang.Status.ShouldBe(ImportStatus.Fertig);

        // Zweimal ausführen, wie bei einer Wiederholung
        for (var i = 0; i < 2; i++)
        {
            using var scope = f.ErzeugeScope();
            var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
            var beleg = await db.Belege.Include(b => b.Positionen).Include(b => b.Steuerzeilen).SingleAsync(b => b.Id == vorgang.BelegId);
            var schritt = scope.ServiceProvider.GetServices<IPipelineSchritt>().OfType<ExtraktionUebernehmenSchritt>().Single();
            var kontext = new VerarbeitungsKontext
            {
                Vorgang = vorgang,
                Beleg = beleg,
                DateiPfad = vorgang.StagingPfad!,
                Dateiname = vorgang.Dateiname,
                Extraktion = Extraktion(),
            };

            (await schritt.AusfuehrenAsync(kontext, CancellationToken.None)).ShouldBe(SchrittErgebnis.Weiter);
            await db.SaveChangesAsync();
        }

        var ergebnis = await BelegAsync(f, vorgang.BelegId!.Value);
        ergebnis.Positionen.Count.ShouldBe(2);
        ergebnis.Steuerzeilen.Count.ShouldBe(1);
        ergebnis.Rechnungsnummer.ShouldBe("RE-2026-0042");
        ergebnis.Brutto.ShouldBe(119.00m);
        ergebnis.ExtraktionsQuelle.ShouldBe(ExtraktionsQuelle.DocumentIntelligence);
        ergebnis.DiKonfidenz.ShouldBe(0.93m);
        ergebnis.ExtrahiertAm.ShouldBe(f.Zeit.GetUtcNow());
        ergebnis.Titel.ShouldBe(new string('W', 80));
    }

    [Fact]
    public async Task ExtraktionUebernehmen_ohne_Seitenzahl_behaelt_die_der_Formaterkennung()
    {
        var beleg = new Beleg { Id = Guid.NewGuid(), Seitenanzahl = 3 };
        var kontext = new VerarbeitungsKontext
        {
            Vorgang = new ImportVorgang { Id = Guid.NewGuid(), Dateiname = "scan.tif", Status = ImportStatus.InVerarbeitung },
            Beleg = beleg,
            DateiPfad = "scan.tif",
            Dateiname = "scan.tif",
            Extraktion = Extraktion() with { Seiten = 0 },
        };

        await new ExtraktionUebernehmenSchritt(TimeProvider.System).AusfuehrenAsync(kontext, CancellationToken.None);

        beleg.Seitenanzahl.ShouldBe(3);
    }

    [Fact]
    public async Task ErneutVerarbeiten_laeuft_ab_Formaterkennung_mit_dem_Original_aus_der_Ablage()
    {
        var protokoll = new ConcurrentQueue<string>();
        var kontexte = new ConcurrentQueue<VerarbeitungsKontext>();
        var f = NurOrchestrator().MitDiensten(d =>
        {
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.HashDublette, "Dubletten-Check", protokoll));
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.Formaterkennung, "Format", protokoll, k =>
            {
                kontexte.Enqueue(k);
                k.Extraktion = Extraktion();
                return SchrittErgebnis.Weiter;
            }));
        });
        var vorgang = await f.ImportiereAsync("rechnung.pdf", Pdf);
        await f.SpeichernAsync(new BelegDatei
        {
            Id = Guid.NewGuid(),
            BelegId = vorgang.BelegId!.Value,
            Rolle = DateiRolle.Original,
            Pfad = Path.Combine("2026", "_Unbekannt", "2026-01-10_RE-2026-0042.pdf"),
            Sha256 = vorgang.Sha256!,
            Groesse = vorgang.Groesse,
            MimeType = "application/pdf",
            AbgelegtAm = f.Zeit.GetUtcNow(),
        });

        using (var scope = f.ErzeugeScope())
        {
            await scope.ServiceProvider.GetRequiredService<IVerarbeitungsStarter>().ErneutVerarbeitenAsync(vorgang.BelegId!.Value, CancellationToken.None);
        }

        protokoll.ShouldBe(["Dubletten-Check", "Format", "Format"]);
        var wiederholung = kontexte.Last();
        wiederholung.IstWiederholung.ShouldBeTrue();
        wiederholung.DateiPfad.ShouldBe(Path.Combine(f.TempOrdner, "ablage", "2026", "_Unbekannt", "2026-01-10_RE-2026-0042.pdf"));
        var beleg = await BelegAsync(f, vorgang.BelegId!.Value);
        beleg.Positionen.Count.ShouldBe(2);
        beleg.Status.ShouldBe(BelegStatus.Fertig);
    }

    [Fact]
    public async Task ErneutVerarbeiten_startet_einen_vor_der_Ablage_gescheiterten_Import_mit_demselben_Beleg_neu()
    {
        var protokoll = new ConcurrentQueue<string>();
        var kontexte = new ConcurrentQueue<VerarbeitungsKontext>();
        var erreichbar = false;
        var f = MitSchaltbaremAuslesen(protokoll, kontexte, () => erreichbar);
        var gescheitert = await GescheiterterImportAsync(f);
        protokoll.Clear();
        erreichbar = true;

        await ErneutVerarbeitenAsync(f, gescheitert.BelegId!.Value);

        protokoll.ShouldBe(["Dubletten-Check", "Document Intelligence"]); // ganzer Import, nicht erst ab Formaterkennung
        var kontext = kontexte.Last();
        kontext.IstWiederholung.ShouldBeFalse(); // sonst entfiele die Ablage
        kontext.DateiPfad.ShouldBe(gescheitert.StagingPfad);
        kontext.Vorgang.AlsBelegBestaetigt.ShouldBeTrue();
        var vorgang = await f.VorgangAsync(gescheitert.Id);
        vorgang.Status.ShouldBe(ImportStatus.Fertig);
        vorgang.BelegId.ShouldBe(gescheitert.BelegId);
        vorgang.Fehler.ShouldBeNull();
        vorgang.Versuche.ShouldBe(0);
        (await BelegAsync(f, gescheitert.BelegId.Value)).Status.ShouldBe(BelegStatus.Fertig);
    }

    [Fact]
    public async Task ErneutVerarbeiten_ohne_Original_und_ohne_Staging_Datei_meldet_einen_Konflikt()
    {
        var f = MitSchaltbaremAuslesen(new(), new(), () => false);
        var gescheitert = await GescheiterterImportAsync(f);
        File.Delete(gescheitert.StagingPfad!);

        var fehler = await Should.ThrowAsync<BelegKonfliktAusnahme>(() => ErneutVerarbeitenAsync(f, gescheitert.BelegId!.Value));

        fehler.Message.ShouldBe(VerarbeitungsStarter.KeineDatei);
        (await f.VorgangAsync(gescheitert.Id)).Status.ShouldBe(ImportStatus.Fehler);
        (await BelegAsync(f, gescheitert.BelegId!.Value)).Status.ShouldBe(BelegStatus.Fehler);
    }

    private ApiFabrik MitSchaltbaremAuslesen(
        ConcurrentQueue<string> protokoll, ConcurrentQueue<VerarbeitungsKontext> kontexte, Func<bool> erreichbar) =>
        NurOrchestrator().MitDiensten(d =>
        {
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.HashDublette, "Dubletten-Check", protokoll));
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.DocumentIntelligence, "Document Intelligence", protokoll, k =>
            {
                kontexte.Enqueue(k);
                return erreichbar() ? SchrittErgebnis.Weiter : SchrittErgebnis.SpaeterErneut("Document Intelligence nicht erreichbar");
            }));
        });

    private static async Task<ImportVorgang> GescheiterterImportAsync(ApiFabrik f)
    {
        var vorgang = await f.ImportiereAsync("rechnung.pdf", Pdf);
        for (var versuch = 1; versuch < VerarbeitungsJob.MaxVersuche; versuch++)
        {
            await f.Planer().AusfuehrenAsync(vorgang.Id);
        }

        vorgang = await f.VorgangAsync(vorgang.Id);
        vorgang.Status.ShouldBe(ImportStatus.Fehler);
        return vorgang;
    }

    private static async Task ErneutVerarbeitenAsync(ApiFabrik f, Guid belegId)
    {
        using var scope = f.ErzeugeScope();
        await scope.ServiceProvider.GetRequiredService<IVerarbeitungsStarter>().ErneutVerarbeitenAsync(belegId, CancellationToken.None);
    }

    [Fact]
    public async Task Erneut_auslesen_ordnet_die_Positionen_ueber_die_Artikelnummer_neu_zu()
    {
        // Vor dem Auslesen der Nummern landeten drei Pressnippel mit verschiedenen Nummern in einem Artikel.
        var k = await fabrik.SpeichernAsync(Testdaten.Korrespondent());
        var stamm = await fabrik.SpeichernAsync(new Stammartikel { Id = Guid.NewGuid(), Name = $"Pressnippel {Guid.NewGuid():N}", Basiseinheit = "Stück" });
        var alt = await fabrik.SpeichernAsync(new Artikel
        {
            Id = Guid.NewGuid(),
            KorrespondentId = k.Id,
            Name = "Pressnippel Megacr.",
            NameNormalisiert = "pressnippel megacr",
            StammartikelId = stamm.Id,
            UmrechnungFaktor = 1,
        });
        var beleg = Testdaten.Beleg(korrespondentId: k.Id);
        beleg.Positionen =
        [
            .. new[] { 23.27m, 10.70m, 12.20m }.Select((preis, i) => new Position
            {
                Id = Guid.NewGuid(),
                Nr = i + 1,
                Text = "Pressnippel Megacr.",
                Menge = 1,
                Einzelpreis = preis,
                Gesamt = preis,
                ArtikelId = alt.Id,
            }),
        ];
        beleg.Dateien =
        [
            new BelegDatei
            {
                Id = Guid.NewGuid(),
                Rolle = DateiRolle.Original,
                Pfad = Path.Combine("2026", "Hefele", $"{Guid.NewGuid():N}.pdf"),
                Sha256 = new string('a', 64),
                Groesse = 1,
                MimeType = "application/pdf",
                AbgelegtAm = fabrik.Zeit.GetUtcNow(),
            },
        ];
        await fabrik.SpeichernAsync(beleg);

        var extraktion = Extraktion() with
        {
            Positionen =
            [
                new ExtrahiertePosition(1, "Pressnippel Megacr.", 1m, null, 23.27m, 23.27m, 19m, "5G12FDLORX45"),
                new ExtrahiertePosition(2, "Pressnippel Megacr.", 1m, null, 10.70m, 10.70m, 19m, "5G8FDLORX"),
                new ExtrahiertePosition(3, "Pressnippel Megacr.", 2m, null, 12.20m, 24.40m, 19m, "4G12FDLORX", [new Merkmal("Größe", "M12")]),
            ],
        };
        var f = NurOrchestrator().MitDiensten(d => d.AddSingleton<IPipelineSchritt>(
            new TestSchritt(SchrittReihenfolge.Formaterkennung, "Format", new ConcurrentQueue<string>(), kontext =>
            {
                kontext.Extraktion = extraktion;
                return SchrittErgebnis.Weiter;
            })));

        using (var scope = f.ErzeugeScope())
        {
            await scope.ServiceProvider.GetRequiredService<IVerarbeitungsStarter>().ErneutVerarbeitenAsync(beleg.Id, CancellationToken.None);
        }

        var positionen = (await BelegAsync(f, beleg.Id)).Positionen.OrderBy(p => p.Nr).ToList();
        positionen.Select(p => (p.Artikelnummer, string.Join(", ", p.Merkmale)))
            .ShouldBe([("5G12FDLORX45", ""), ("5G8FDLORX", ""), ("4G12FDLORX", "Größe: M12")]);
        positionen.Select(p => p.ArtikelId).Distinct().Count().ShouldBe(3);

        using var lesen = f.ErzeugeScope();
        var db = lesen.ServiceProvider.GetRequiredService<BiberDbContext>();
        var artikel = await db.Artikel.AsNoTracking().Where(a => a.KorrespondentId == k.Id).ToListAsync();
        artikel.ShouldNotContain(a => a.Id == alt.Id);
        artikel.Select(a => a.Artikelnummer).Order().ShouldBe(["4G12FDLORX", "5G12FDLORX45", "5G8FDLORX"]);
        artikel.ShouldAllBe(a => a.StammartikelId == stamm.Id);
    }

    [Fact]
    public async Task Vorgang_zeigt_Herkunft_je_Quelle()
    {
        var f = NurOrchestrator();
        var mail = await f.ImportiereAsync("anhang.pdf", Pdf, ImportQuelle.Mail, new ImportHerkunft(MailAbsender: "rechnung@stadtwerke.example", MailBetreff: "Ihre Rechnung 2026-1194"));
        var ordner = await f.ImportiereAsync("Scan_0915.pdf", Pdf, ImportQuelle.Ordner, new ImportHerkunft(Pfad: "/srv/rechnungen/eingang/Scan_0915.pdf"));

        using var scope = f.ErzeugeScope();
        var dienst = scope.ServiceProvider.GetRequiredService<IImportDienst>();
        var mailDto = (await dienst.VorgangAsync(mail.Id, CancellationToken.None))!;
        var ordnerDto = (await dienst.VorgangAsync(ordner.Id, CancellationToken.None))!;
        var liste = await dienst.VorgaengeAsync(ImportQuelle.Mail, 30, 1, CancellationToken.None);

        mailDto.Herkunft.ShouldBe("„Ihre Rechnung 2026-1194“");
        mailDto.HerkunftDetail.ShouldBe("von rechnung@stadtwerke.example");
        mailDto.MaxVersuche.ShouldBe(5);
        mailDto.BelegId.ShouldBe(mail.BelegId);
        ordnerDto.Herkunft.ShouldBe("Scan_0915.pdf");
        ordnerDto.HerkunftDetail.ShouldBe("Rechnungen-Eingang");
        liste.Eintraege.ShouldContain(v => v.Id == mail.Id);
        liste.Eintraege.ShouldAllBe(v => v.Quelle == ImportQuelle.Mail);
        (await dienst.VorgangAsync(Guid.NewGuid(), CancellationToken.None)).ShouldBeNull();
    }

    [Fact]
    public void Hangfire_Planer_reiht_den_Job_in_die_Queue_verarbeitung_ein()
    {
        var planer = fabrik.Services.GetRequiredService<IVerarbeitungsPlaner>();
        var speicher = fabrik.Services.GetRequiredService<JobStorage>();
        var vorher = speicher.GetMonitoringApi().EnqueuedCount(PipelineModul.QueueVerarbeitung);

        planer.ShouldBeOfType<HangfirePlaner>();
        planer.Einplanen(Guid.NewGuid());
        planer.Einplanen(Guid.NewGuid(), TimeSpan.FromMinutes(4));

        speicher.GetMonitoringApi().EnqueuedCount(PipelineModul.QueueVerarbeitung).ShouldBe(vorher + 1);
        speicher.GetMonitoringApi().ScheduledCount().ShouldBeGreaterThanOrEqualTo(1);
    }

    [Fact]
    public void Hangfire_Server_laeuft_in_Tests_nicht()
    {
        fabrik.Services.GetServices<IHostedService>()
            .ShouldNotContain(s => s.GetType().Name == "BackgroundJobServerHostedService");
        fabrik.Services.GetServices<IHostedService>().ShouldContain(s => s is WiederkehrendeJobsEintragen);
    }

    [Fact]
    public async Task Wiederkehrende_Jobs_werden_beim_Start_in_Hangfire_eingetragen()
    {
        var job = Substitute.For<IWiederkehrenderJob>();
        job.Id.Returns("test-job");
        job.Cron.Returns("*/5 * * * *");
        var f = fabrik.MitDiensten(d => d.AddSingleton(job));
        _ = f.Server;

        using var verbindung = f.Services.GetRequiredService<JobStorage>().GetConnection();
        verbindung.GetRecurringJobs(["test-job"]).Single().Cron.ShouldBe("*/5 * * * *");

        using var scope = f.ErzeugeScope();
        await scope.ServiceProvider.GetRequiredService<WiederkehrenderJobAusfuehrer>().AusfuehrenAsync("test-job", CancellationToken.None);
        await job.Received(1).AusfuehrenAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task ExtraktionUebernehmen_leitet_fehlende_Steuerzeile_aus_den_Summen_ab()
    {
        var protokoll = new ConcurrentQueue<string>();
        var f = NurOrchestrator().MitDiensten(d =>
            d.AddSingleton<IPipelineSchritt>(new TestSchritt(SchrittReihenfolge.DocumentIntelligence, "Document Intelligence", protokoll, k =>
            {
                k.Extraktion = Extraktion() with { Steuerzeilen = [] };
                return SchrittErgebnis.Weiter;
            })));
        var vorgang = await f.ImportiereAsync("rechnung.pdf", Pdf);
        vorgang.Status.ShouldBe(ImportStatus.Fertig);

        var zeile = (await BelegAsync(f, vorgang.BelegId!.Value)).Steuerzeilen.ShouldHaveSingleItem();
        zeile.Satz.ShouldBe(19m);
        zeile.Netto.ShouldBe(100.00m);
        zeile.Steuer.ShouldBe(19.00m);
    }

    private static ExtraktionsErgebnis Extraktion() => new()
    {
        Quelle = ExtraktionsQuelle.DocumentIntelligence,
        Belegart = Belegart.Rechnung,
        Rechnungsnummer = "RE-2026-0042",
        Rechnungsdatum = new DateOnly(2026, 1, 10),
        Netto = 100.00m,
        Steuer = 19.00m,
        Brutto = 119.00m,
        Steuerzeilen = [new ExtrahierteSteuerzeile(19m, 100.00m, 19.00m)],
        Positionen =
        [
            new ExtrahiertePosition(1, new string('W', 120), 1m, "Stk", 60.00m, 60.00m, 19m),
            new ExtrahiertePosition(2, "Versand", 1m, null, 40.00m, 40.00m, 19m),
        ],
        Volltext = "Rechnung RE-2026-0042",
        Konfidenz = 0.93m,
        Seiten = 1,
    };

    private static async Task<Beleg> BelegAsync(ApiFabrik f, Guid id)
    {
        using var scope = f.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
        return await db.Belege.AsNoTracking()
            .Include(b => b.Positionen)
            .Include(b => b.Steuerzeilen)
            .Include(b => b.Tags)
            .SingleAsync(b => b.Id == id);
    }

    /// <summary>Schritt für Tests: protokolliert seinen Namen und liefert das Ergebnis von <c>aktion</c> (Standard: Weiter).</summary>
    private sealed class TestSchritt(
        int reihenfolge,
        string name,
        ConcurrentQueue<string> protokoll,
        Func<VerarbeitungsKontext, SchrittErgebnis>? aktion = null) : IPipelineSchritt
    {
        public int Reihenfolge => reihenfolge;

        public string Name => name;

        public Task<SchrittErgebnis> AusfuehrenAsync(VerarbeitungsKontext kontext, CancellationToken ct)
        {
            protokoll.Enqueue(name);
            return Task.FromResult(aktion?.Invoke(kontext) ?? SchrittErgebnis.Weiter);
        }
    }
}

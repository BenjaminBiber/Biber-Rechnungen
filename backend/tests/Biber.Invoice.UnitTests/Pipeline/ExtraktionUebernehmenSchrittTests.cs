using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Pipeline;

namespace Biber.Invoice.UnitTests.Pipeline;

public sealed class ExtraktionUebernehmenSchrittTests
{
    private const string Zahlungsbedingung = "Gesamt 2 478,43\nBitte zahlen Sie innerhalb von 14Tagen auf das angegebene Konto.";

    private static async Task<Beleg> UebernehmenAsync(ExtraktionsErgebnis extraktion)
    {
        var kontext = new VerarbeitungsKontext
        {
            Vorgang = new ImportVorgang { Id = Guid.NewGuid() },
            Beleg = new Beleg(),
            DateiPfad = "beleg.pdf",
            Dateiname = "beleg.pdf",
            Extraktion = extraktion,
        };

        await new ExtraktionUebernehmenSchritt(TimeProvider.System).AusfuehrenAsync(kontext, CancellationToken.None);
        return kontext.Beleg;
    }

    [Fact]
    public async Task Ab_und_Zuschlaege_werden_uebernommen_und_ersetzen_die_bisherigen()
    {
        var rabatt = new AbZuschlag(IstZuschlag: false, 347.03m, Prozent: 3m, Basis: 11567.50m, Grund: "Projektrabatt");
        var fracht = new AbZuschlag(IstZuschlag: true, 25m, Grund: "Fracht");
        var kontext = new VerarbeitungsKontext
        {
            Vorgang = new ImportVorgang { Id = Guid.NewGuid() },
            Beleg = new Beleg { AbZuschlaege = [new AbZuschlag(IstZuschlag: false, 1m)] },
            DateiPfad = "beleg.pdf",
            Dateiname = "beleg.pdf",
            Extraktion = new ExtraktionsErgebnis { Belegart = Belegart.Rechnung, AbZuschlaege = [rabatt, fracht] },
        };

        await new ExtraktionUebernehmenSchritt(TimeProvider.System).AusfuehrenAsync(kontext, CancellationToken.None);

        kontext.Beleg.AbZuschlaege.ShouldBe([rabatt, fracht]);
    }

    [Fact]
    public async Task Ohne_Faelligkeitsdatum_gilt_die_Frist_aus_dem_Volltext()
    {
        var beleg = await UebernehmenAsync(new ExtraktionsErgebnis
        {
            Belegart = Belegart.Rechnung,
            Rechnungsdatum = new DateOnly(2026, 10, 7),
            Volltext = Zahlungsbedingung,
        });

        beleg.Faelligkeitsdatum.ShouldBe(new DateOnly(2026, 10, 21));
    }

    [Fact]
    public async Task Ausgelesenes_Faelligkeitsdatum_hat_Vorrang()
    {
        var beleg = await UebernehmenAsync(new ExtraktionsErgebnis
        {
            Belegart = Belegart.Rechnung,
            Rechnungsdatum = new DateOnly(2026, 10, 7),
            Faelligkeitsdatum = new DateOnly(2026, 11, 1),
            Volltext = Zahlungsbedingung,
        });

        beleg.Faelligkeitsdatum.ShouldBe(new DateOnly(2026, 11, 1));
    }

    [Fact]
    public async Task Gutschrift_bekommt_keine_Frist_aus_dem_Volltext()
    {
        var beleg = await UebernehmenAsync(new ExtraktionsErgebnis
        {
            Belegart = Belegart.Gutschrift,
            Rechnungsdatum = new DateOnly(2026, 10, 7),
            Volltext = Zahlungsbedingung,
        });

        beleg.Faelligkeitsdatum.ShouldBeNull();
    }

    [Fact]
    public async Task Fehlendes_Netto_der_einzigen_Steuerzeile_ist_das_Netto_des_Belegs()
    {
        var beleg = await UebernehmenAsync(new ExtraktionsErgebnis
        {
            Netto = 694.70m,
            Steuer = 131.99m,
            Brutto = 826.69m,
            Steuerzeilen = [new ExtrahierteSteuerzeile(19m, null, 131.99m)],
        });

        beleg.Steuerzeilen.Select(z => (z.Satz, z.Netto, z.Steuer)).ShouldBe([(19m, 694.70m, 131.99m)]);
    }

    [Fact]
    public async Task Fehlendes_Netto_einer_von_mehreren_Steuerzeilen_ist_der_Rest_des_Belegnettos()
    {
        var beleg = await UebernehmenAsync(new ExtraktionsErgebnis
        {
            Netto = 300.00m,
            Steuerzeilen =
            [
                new ExtrahierteSteuerzeile(19m, 200.00m, 38.00m),
                new ExtrahierteSteuerzeile(7m, null, 7.00m),
            ],
        });

        beleg.Steuerzeilen.Select(z => (z.Satz, z.Netto, z.Steuer)).ShouldBe([(19m, 200.00m, 38.00m), (7m, 100.00m, 7.00m)]);
    }

    [Fact]
    public async Task Passt_die_Steuer_nicht_zum_Belegnetto_bleibt_das_fehlende_Netto_0()
    {
        var beleg = await UebernehmenAsync(new ExtraktionsErgebnis
        {
            Netto = 694.70m,
            Steuerzeilen = [new ExtrahierteSteuerzeile(19m, null, 50.00m)],
        });

        beleg.Steuerzeilen.Single().Netto.ShouldBe(0m);
    }

    [Fact]
    public async Task Fehlt_das_Netto_in_mehreren_Steuerzeilen_bleibt_es_0()
    {
        var beleg = await UebernehmenAsync(new ExtraktionsErgebnis
        {
            Netto = 300.00m,
            Steuerzeilen =
            [
                new ExtrahierteSteuerzeile(19m, null, 38.00m),
                new ExtrahierteSteuerzeile(7m, null, 7.00m),
            ],
        });

        beleg.Steuerzeilen.Select(z => z.Netto).ShouldBe([0m, 0m]);
    }

    [Fact]
    public async Task Ohne_Belegnetto_bleibt_das_fehlende_Netto_0()
    {
        var beleg = await UebernehmenAsync(new ExtraktionsErgebnis
        {
            Steuerzeilen = [new ExtrahierteSteuerzeile(19m, null, 131.99m)],
        });

        beleg.Steuerzeilen.Single().Netto.ShouldBe(0m);
    }
}

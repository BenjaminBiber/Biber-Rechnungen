using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Regeln;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Persistenz;

[Collection("Api")]
public sealed class MigrationTests(ApiFabrik fabrik)
{
    [Fact]
    public async Task Migration_laeuft_auf_leerer_Datenbank()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();

        await db.Database.MigrateAsync();

        var angewendet = (await db.Database.GetAppliedMigrationsAsync()).ToList();
        angewendet[0].ShouldEndWith("_Initial");
        angewendet.ShouldContain(m => m.EndsWith("_Bankverbindungen"));
        (await db.Database.GetPendingMigrationsAsync()).ShouldBeEmpty();
        (await db.Tags.AnyAsync(t => t.Id == SystemIds.TagInbox)).ShouldBeTrue();
    }

    [Fact]
    public void Migrationen_bauen_auf_Initial_auf()
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();

        var migrationen = db.Database.GetMigrations().ToList();
        migrationen[0].ShouldEndWith("_Initial");
        migrationen.ShouldContain(m => m.EndsWith("_Bankverbindungen"));
    }

    [Fact]
    public async Task Bankverbindungen_uebernimmt_vorhandene_IBANs_in_ihrer_Reihenfolge()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("Initial");
        var mitIbans = Guid.NewGuid();
        var ohneIbans = Guid.NewGuid();
        const string Einfuegen =
            """
            INSERT INTO korrespondent (id, name, aliase, ibans, logo_quelle, ist_lieferant, ist_kunde,
                matching_algorithmus, matching_gross_klein, erstellt_am, geprueft)
            VALUES ({0}, {1}, '{{}}', {2}, 'Keine', true, false, 'Keiner', false, now(), true)
            """;
        await db.Database.ExecuteSqlRawAsync(Einfuegen, mitIbans, "Mit IBANs", new[] { "DE89370400440532013000", "DE02120300000000202051" });
        await db.Database.ExecuteSqlRawAsync(Einfuegen, ohneIbans, "Ohne IBANs", Array.Empty<string>());

        await migrator.MigrateAsync();

        (await db.Korrespondenten.AsNoTracking().SingleAsync(k => k.Id == mitIbans)).Bankverbindungen
            .ShouldBe([new Bankverbindung("DE89370400440532013000"), new Bankverbindung("DE02120300000000202051")]);
        (await db.Korrespondenten.AsNoTracking().SingleAsync(k => k.Id == ohneIbans)).Bankverbindungen.ShouldBeEmpty();
    }

    [Fact]
    public async Task VerwaisteArtikelEntfernen_loescht_Artikel_ohne_Position_und_leere_Stammartikel()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("BelegBankverbindungen");
        // Per SQL: Das aktuelle Modell hat Spalten, die es in diesem Stand noch nicht gibt.
        var korrespondent = Testdaten.Korrespondent();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO korrespondent (id, name, aliase, bankverbindungen, logo_quelle, ist_lieferant, ist_kunde,
                matching_algorithmus, matching_gross_klein, erstellt_am, geprueft)
            VALUES ({korrespondent.Id}, {korrespondent.Name}, ARRAY[]::text[], '[]'::jsonb, 'Keine', true, false, 'Keiner', false, now(), true)
            """);
        var leer = new Stammartikel { Id = Guid.NewGuid(), Name = "Papier", Basiseinheit = "Blatt" };
        var gemischt = new Stammartikel { Id = Guid.NewGuid(), Name = "Toner", Basiseinheit = "Stk" };
        db.AddRange(leer, gemischt);
        await db.SaveChangesAsync();
        var gekauft = await ArtikelEinfuegenAsync(db, korrespondent.Id, "toner", gemischt.Id);
        await ArtikelEinfuegenAsync(db, korrespondent.Id, "papier", leer.Id);
        await ArtikelEinfuegenAsync(db, korrespondent.Id, "toner alt", gemischt.Id);
        var beleg = await BelegEinfuegenAsync(db, korrespondentId: korrespondent.Id);
        await db.Database.ExecuteSqlAsync(
            $"INSERT INTO position (id, beleg_id, nr, text, artikel_id) VALUES ({Guid.NewGuid()}, {beleg}, 1, 'Toner', {gekauft})");

        await migrator.MigrateAsync();

        (await db.Artikel.AsNoTracking().Select(a => a.Id).ToListAsync()).ShouldBe([gekauft]);
        (await db.Stammartikel.AsNoTracking().Select(s => s.Id).ToListAsync()).ShouldBe([gemischt.Id]);
    }

    [Fact]
    public async Task SteuerzeilenAbleiten_ergaenzt_nur_eindeutige_Belege_ohne_Steuerzeile()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("VerwaisteArtikelEntfernen");
        Task<Guid> Mit(decimal? netto, decimal? steuer, decimal? brutto) => BelegEinfuegenAsync(db, netto, steuer, brutto);

        var neunzehn = await Mit(221.85m, 42.15m, 264.00m);
        var sieben = await Mit(100.00m, 7.00m, 107.00m);
        var ohneSteuer = await Mit(50.00m, 0m, 50.00m);
        await Mit(221.85m, 42.15m, 260.00m); // Summe falsch
        await Mit(100.00m, 12.00m, 112.00m); // kein üblicher Satz
        await Mit(null, null, 119.00m); // nur Brutto
        var schonAufgeteilt = await Mit(100.00m, 19.00m, 119.00m);
        await db.Database.ExecuteSqlAsync(
            $"INSERT INTO steuerzeile (id, beleg_id, satz, netto, steuer) VALUES ({Guid.NewGuid()}, {schonAufgeteilt}, 19, 100.00, 19.00)");

        await migrator.MigrateAsync();

        var zeilen = await db.Set<Steuerzeile>().AsNoTracking().ToListAsync();
        zeilen.Count.ShouldBe(4);
        zeilen.Single(z => z.BelegId == neunzehn).ShouldSatisfyAllConditions(
            z => z.Satz.ShouldBe(19m), z => z.Netto.ShouldBe(221.85m), z => z.Steuer.ShouldBe(42.15m));
        zeilen.Single(z => z.BelegId == sieben).Satz.ShouldBe(7m);
        zeilen.Single(z => z.BelegId == ohneSteuer).Satz.ShouldBe(0m);
        zeilen.Single(z => z.BelegId == schonAufgeteilt).Satz.ShouldBe(19m);
    }

    [Fact]
    public async Task Lastschrift_legt_Tag_an_und_taggt_passende_Belege_nach()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("ImportAlsBelegBestaetigt");
        var lastschrift = await BelegEinfuegenAsync(db, volltext: "Der Betrag wird am\n30.11.2026 von Ihrem Konto eingezogen.");
        var ueberweisung = await BelegEinfuegenAsync(db, volltext: "Bitte überweisen Sie den Betrag.");

        await migrator.MigrateAsync();

        var tag = await db.Tags.AsNoTracking().SingleAsync(t => t.IstLastschriftTag);
        tag.ShouldSatisfyAllConditions(
            t => t.Name.ShouldBe("Lastschrift"),
            t => t.Farbe.ShouldBe("lila"),
            t => t.IstZahlungsTag.ShouldBeFalse(),
            t => t.IstInbox.ShouldBeFalse(),
            t => t.IstSystem.ShouldBeFalse(),
            t => t.Matching.Algorithmus.ShouldBe(MatchingAlgorithmus.Regex),
            t => t.Matching.Muster.ShouldBe(LastschriftMuster.Standard),
            t => t.Matching.GrossKlein.ShouldBeFalse());
        (await TagIdsAsync(db, lastschrift)).ShouldBe([tag.Id]);
        (await TagIdsAsync(db, ueberweisung)).ShouldBeEmpty();
    }

    [Fact]
    public async Task Lastschrift_uebernimmt_vorhandenen_Tag_und_nimmt_ihm_die_Zahlungs_Eigenschaft()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("ImportAlsBelegBestaetigt");
        var vorhanden = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO tag (id, name, farbe, ist_inbox, ist_zahlungs_tag, ist_system,
                matching_algorithmus, matching_muster, matching_gross_klein)
            VALUES ({vorhanden}, 'LASTSCHRIFT', 'rot', false, true, false, 'EinWort', 'sepa', false)
            """);
        var beleg = await BelegEinfuegenAsync(db, volltext: "Zahlung per SEPA-Lastschrift");

        await migrator.MigrateAsync();

        var tag = await db.Tags.AsNoTracking().SingleAsync(t => t.IstLastschriftTag);
        tag.ShouldSatisfyAllConditions(
            t => t.Id.ShouldBe(vorhanden),
            t => t.Name.ShouldBe("LASTSCHRIFT"),
            t => t.Farbe.ShouldBe("rot"),
            t => t.IstZahlungsTag.ShouldBeFalse(),
            t => t.Matching.Muster.ShouldBe("sepa"));
        (await db.Tags.AsNoTracking().CountAsync(t => t.Name.ToLower() == "lastschrift")).ShouldBe(1);
        (await TagIdsAsync(db, beleg)).ShouldBe([vorhanden]);
    }

    [Fact]
    public async Task SkontoTag_legt_Tag_an_und_taggt_Rechnungen_mit_Skonto_nach()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("AbZuschlaege");
        var mitSkonto = await BelegEinfuegenAsync(db);
        await db.Database.ExecuteSqlAsync($"UPDATE beleg SET skonto_prozent = 2 WHERE id = {mitSkonto}");
        var ohneSkonto = await BelegEinfuegenAsync(db);

        await migrator.MigrateAsync();

        var tag = await db.Tags.AsNoTracking().SingleAsync(t => t.IstSkontoTag);
        tag.ShouldSatisfyAllConditions(
            t => t.Name.ShouldBe("Skonto"),
            t => t.Farbe.ShouldBe("gruen"),
            t => t.IstSystem.ShouldBeFalse(),
            t => t.IstZahlungsTag.ShouldBeFalse(),
            t => t.Matching.Algorithmus.ShouldBe(MatchingAlgorithmus.Keiner));
        (await TagIdsAsync(db, mitSkonto)).ShouldBe([tag.Id]);
        (await TagIdsAsync(db, ohneSkonto)).ShouldBeEmpty();
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task SkontoTag_uebernimmt_vorhandenen_Tag_nur_ohne_Sonderform(bool zahlungsTag, bool uebernommen)
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("AbZuschlaege");
        var vorhanden = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO tag (id, name, farbe, ist_inbox, ist_zahlungs_tag, ist_system, ist_lastschrift_tag,
                matching_algorithmus, matching_muster, matching_gross_klein)
            VALUES ({vorhanden}, 'SKONTO', 'rot', false, {zahlungsTag}, false, false, 'Keiner', NULL, false)
            """);

        await migrator.MigrateAsync();

        var tag = await db.Tags.AsNoTracking().SingleAsync(t => t.IstSkontoTag);
        (tag.Id == vorhanden).ShouldBe(uebernommen);
        tag.Name.ShouldBe(uebernommen ? "SKONTO" : "Skonto (automatisch)");
    }

    [Fact]
    public async Task ZweiDashboards_behaelt_Handy_und_das_erste_Desktop_Dashboard()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("Dashboards");
        await AltesDashboardEinfuegenAsync(db, "Bbb", 0, mobil: false);
        var erstes = await AltesDashboardEinfuegenAsync(db, "Aaa", 0, mobil: false);
        var handy = await AltesDashboardEinfuegenAsync(db, "Unterwegs", 1, mobil: true);
        await AltesDashboardEinfuegenAsync(db, "Ccc", 2, mobil: false);

        // Nur bis hierher: „DashboardsNeuesLayout“ danach löscht beide (eigener Test).
        await migrator.MigrateAsync("ZweiDashboards");

        (await db.Dashboards.AsNoTracking().OrderBy(d => d.IstMobil).Select(d => d.Id).ToListAsync())
            .ShouldBe([erstes, handy]);

        // Zurück: Name und Reihenfolge der Standards, die alten Indizes greifen wieder.
        await migrator.MigrateAsync("Dashboards");

        (await db.Database.SqlQueryRaw<string>("SELECT name AS \"Value\" FROM dashboard ORDER BY reihenfolge").ToListAsync())
            .ShouldBe(["Überblick", "Mobil"]);
    }

    [Fact]
    public async Task DashboardsNeuesLayout_entfernt_gespeicherte_Dashboards_genau_einmal()
    {
        await using var datenbank = await FrischeDatenbank.AnlegenAsync(fabrik);
        await using var db = datenbank.Kontext();
        var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
        await migrator.MigrateAsync("ZweiDashboards");
        db.Dashboards.AddRange(
            new Dashboard { Id = Guid.NewGuid(), IstMobil = false, Version = 7, GeaendertAm = DateTimeOffset.UtcNow },
            new Dashboard { Id = Guid.NewGuid(), IstMobil = true, Version = 3, GeaendertAm = DateTimeOffset.UtcNow });
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        await migrator.MigrateAsync();

        (await db.Dashboards.CountAsync()).ShouldBe(0);

        // Danach angelegte oder angepasste Dashboards bleiben: Die Migration läuft kein zweites Mal.
        var spaeter = new Dashboard { Id = Guid.NewGuid(), IstMobil = false, Version = 2, GeaendertAm = DateTimeOffset.UtcNow };
        db.Dashboards.Add(spaeter);
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        await db.Database.MigrateAsync();

        (await db.Dashboards.AsNoTracking().Select(d => d.Id).ToListAsync()).ShouldBe([spaeter.Id]);
    }

    [Fact]
    public void Modell_hat_keine_ausstehenden_Aenderungen()
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();

        db.Database.HasPendingModelChanges().ShouldBeFalse();
    }

    [Fact]
    public async Task Migration_aktiviert_pg_trgm_und_legt_Audit_Trigger_an()
    {
        using var scope = fabrik.ErzeugeScope();
        var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();

        (await db.Database.SqlQueryRaw<int>(
            "SELECT count(*)::int AS \"Value\" FROM pg_extension WHERE extname = 'pg_trgm'").SingleAsync()).ShouldBe(1);
        (await db.Database.SqlQueryRaw<int>(
            "SELECT count(*)::int AS \"Value\" FROM pg_trigger WHERE tgname = 'audit_eintrag_unveraenderlich'").SingleAsync()).ShouldBe(1);
    }

    /// <summary>
    /// Legt einen Beleg per SQL an. Ein Zwischenstand der Migrationen kennt nicht alle Spalten des aktuellen Modells
    /// (z. B. <c>geloescht_am</c>), deshalb nicht über den DbContext speichern.
    /// </summary>
    private static async Task<Guid> BelegEinfuegenAsync(
        BiberDbContext db, decimal? netto = null, decimal? steuer = null, decimal? brutto = null, Guid? korrespondentId = null,
        string? volltext = null)
    {
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO beleg (id, richtung, belegart, status, quelle, korrespondent_erkennung, kategorie_manuell,
                extraktions_quelle, seitenanzahl, erstellt_am, korrespondent_id, netto, steuer, brutto, volltext)
            VALUES ({id}, 'Eingang', 'Rechnung', 'Fertig', 'Upload', 'Keine', false, 'Manuell', 1, now(),
                {korrespondentId}, {netto}, {steuer}, {brutto}, {volltext})
            """);
        return id;
    }

    /// <summary>Per SQL: Im Stand „Dashboards" gibt es noch Name und Reihenfolge, die das aktuelle Modell nicht kennt.</summary>
    private static async Task<Guid> AltesDashboardEinfuegenAsync(BiberDbContext db, string name, int reihenfolge, bool mobil)
    {
        var id = Guid.NewGuid();
        const string Definition = """{"schema":1,"kacheln":[]}""";
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO dashboard (id, name, reihenfolge, ist_mobil, version, definition, geaendert_am)
            VALUES ({id}, {name}, {reihenfolge}, {mobil}, 1, CAST({Definition} AS jsonb), now())
            """);
        return id;
    }

    private static Task<List<Guid>> TagIdsAsync(BiberDbContext db, Guid belegId) =>
        db.BelegTags.AsNoTracking().Where(t => t.BelegId == belegId).Select(t => t.TagId).ToListAsync();

    /// <summary>Per SQL: Das aktuelle Modell hat Spalten (z. B. <c>artikelnummer</c>), die es im alten Stand noch nicht gibt.</summary>
    private static async Task<Guid> ArtikelEinfuegenAsync(BiberDbContext db, Guid korrespondentId, string name, Guid? stammartikelId)
    {
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO artikel (id, korrespondent_id, name, name_normalisiert, stammartikel_id)
            VALUES ({id}, {korrespondentId}, {name}, {name}, {stammartikelId})
            """);
        return id;
    }
}

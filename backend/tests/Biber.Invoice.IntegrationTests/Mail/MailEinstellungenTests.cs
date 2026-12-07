using System.Net;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Contracts.Dto;
using Biber.Invoice.Contracts.Dto.Einstellungen;
using Biber.Invoice.Contracts.Dto.Import;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.Mail;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Mail;

/// <summary>
/// Mail-Einstellungen, Zugang und Rechte – alles, was ohne erreichbaren Mailserver prüfbar ist.
/// Der Import darf in diesen Tests nie aufgerufen werden.
/// </summary>
[Collection("Api")]
public sealed class MailEinstellungenTests(ApiFabrik fabrik) : IAsyncLifetime
{
    private const string Host = "imap.example.test";
    private const int Port = 143;
    private const string Benutzer = "rechnungen";

    private ApiFabrik? _mitEnv;

    /// <summary>Fabrik mit IMAP-Zugang aus der Konfiguration (env); der Host ist nicht erreichbar.</summary>
    private ApiFabrik MitEnv => _mitEnv ??= fabrik.MitDiensten(d =>
    {
        d.PostConfigure<ImapZugang>(z =>
        {
            z.Host = Host;
            z.Port = Port;
            z.Benutzer = Benutzer;
            z.Passwort = "geheim";
            z.Ssl = false;
        });
        d.AddScoped<IImportDienst, KeinImport>();
    });

    public Task InitializeAsync() => fabrik.ZuruecksetzenAsync();

    public async Task DisposeAsync()
    {
        if (_mitEnv is not null)
        {
            await _mitEnv.DisposeAsync();
        }
    }

    [Fact]
    public async Task Job_und_Status_ohne_IMAP_Zugang()
    {
        await using var ohne = OhneEnv();
        using (var scope = ohne.ErzeugeScope())
        {
            await scope.ServiceProvider.GetRequiredService<IEinstellungen>().SpeichernAsync(new MailEinstellungen { Aktiv = true }, default);
        }

        await ohne.Services.GetServices<IWiederkehrenderJob>().OfType<MailAbrufJob>().Single().AusfuehrenAsync(default);

        var eintrag = await StatusQuelle(ohne).LesenAsync(default);
        eintrag.Schweregrad.ShouldBe(Schweregrad.Info);
        eintrag.Titel.ShouldBe("E-Mail-Import nicht eingerichtet");
        var antwort = await ohne.ErzeugeClient().PostAsync(ApiRouten.Einstellungen.MailJetztAbrufen, null);
        (await antwort.Content.LesenAsync<AktionErgebnisDto>())!.Erfolg.ShouldBeFalse();
    }

    [Fact]
    public void Job_hat_feste_Id_und_laeuft_jede_Minute()
    {
        var job = MitEnv.Services.GetServices<IWiederkehrenderJob>().OfType<MailAbrufJob>().ShouldHaveSingleItem();

        job.Id.ShouldBe("mail-abruf");
        job.Cron.ShouldBe("* * * * *");
    }

    [Fact]
    public async Task Alter_Fehler_wird_beim_Speichern_der_Mail_Einstellungen_verworfen()
    {
        using (var scope = MitEnv.ErzeugeScope())
        {
            var vorher = MitEnv.Zeit.GetUtcNow().AddDays(-3);
            await MailStatusSpeicher.SchreibenAsync(
                scope.ServiceProvider.GetRequiredService<BiberDbContext>(),
                new MailAbrufStatus(vorher, "Anmeldung am Postfach fehlgeschlagen – Benutzer oder Passwort falsch.", 0, 0, 0),
                vorher,
                default);
        }

        var admin = MitEnv.ErzeugeClient(Rolle.Admin);

        var antwort = await admin.PutJsonAsync(ApiRouten.Einstellungen.Alle + "/mail", new MailEinstellungen { Aktiv = true });

        antwort.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await admin.GetJsonAsync<MailStatusDto>(ApiRouten.Einstellungen.MailStatus)).ShouldBe(new MailStatusDto(false, null, null));
    }

    [Fact]
    public async Task Zugang_aus_der_env_wird_angezeigt_und_ist_nicht_aenderbar()
    {
        var admin = MitEnv.ErzeugeClient(Rolle.Admin);

        var zugang = (await admin.GetJsonAsync<EinstellungenDto>(ApiRouten.Einstellungen.Alle))!.MailZugang;

        zugang.ShouldBe(new MailZugangDto(true, Host, Port, false, Benutzer, true, true));
        var antwort = await admin.PutJsonAsync(
            ApiRouten.Einstellungen.MailZugang, new MailZugangSpeichernDto("imap.example.de", 993, true, "x", "y"));
        antwort.StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Ohne_Host_in_der_env_gilt_der_in_den_Einstellungen_gepflegte_Zugang()
    {
        const string passwort = "geheim-4711";
        await using var ohneEnv = OhneEnv();
        var admin = ohneEnv.ErzeugeClient(Rolle.Admin);
        (await admin.GetJsonAsync<EinstellungenDto>(ApiRouten.Einstellungen.Alle))!.MailZugang
            .ShouldBe(new MailZugangDto(false, null, 993, true, null, false, false));

        // Solange keins gespeichert ist, ist das Passwort Pflicht.
        var ohnePasswort = await admin.PutJsonAsync(
            ApiRouten.Einstellungen.MailZugang, new MailZugangSpeichernDto(Host, Port, false, Benutzer, null));
        ohnePasswort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        var antwort = await admin.PutJsonAsync(
            ApiRouten.Einstellungen.MailZugang, new MailZugangSpeichernDto($" {Host} ", Port, false, Benutzer, passwort));

        antwort.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await admin.GetJsonAsync<EinstellungenDto>(ApiRouten.Einstellungen.Alle))!.MailZugang
            .ShouldBe(new MailZugangDto(false, Host, Port, false, Benutzer, true, true));

        using (var scope = ohneEnv.ErzeugeScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
            (await db.Einstellungen.SingleAsync(e => e.Schluessel == "imap")).Wert.ShouldNotContain(passwort);
            var audit = await db.AuditEintraege.SingleAsync(a => a.EntitaetId == "imap" && a.Feld == "passwortVerschluesselt");
            audit.AlterWert.ShouldBe("null");
            audit.NeuerWert.ShouldBe("\"***\"");
        }

        // Ohne Passwort gespeichert: Das bisherige bleibt.
        (await admin.PutJsonAsync(ApiRouten.Einstellungen.MailZugang, new MailZugangSpeichernDto(Host, Port, false, Benutzer, null)))
            .StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await admin.GetJsonAsync<EinstellungenDto>(ApiRouten.Einstellungen.Alle))!.MailZugang.PasswortGesetzt.ShouldBeTrue();
    }

    [Fact]
    public async Task Zugang_speichern_prueft_die_Felder_und_ist_nur_fuer_Admin()
    {
        await using var ohneEnv = OhneEnv();
        var zugang = new MailZugangSpeichernDto(" ", 0, true, "", "geheim");

        var antwort = await ohneEnv.ErzeugeClient(Rolle.Admin).PutJsonAsync(ApiRouten.Einstellungen.MailZugang, zugang);

        antwort.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var problem = (await antwort.Content.LesenAsync<ValidierungsProblem>())!;
        problem.Errors.Keys.ShouldBe(["host", "port", "benutzer"], ignoreOrder: true);
        (await ohneEnv.ErzeugeClient(Rolle.Benutzer).PutJsonAsync(ApiRouten.Einstellungen.MailZugang, zugang))
            .StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private sealed record ValidierungsProblem(Dictionary<string, string[]> Errors);

    [Theory]
    [InlineData(ApiRouten.Einstellungen.MailVerbindungTesten)]
    [InlineData(ApiRouten.Einstellungen.MailJetztAbrufen)]
    public async Task Aktionen_nur_fuer_Admin(string route)
    {
        (await MitEnv.ErzeugeClient(Rolle.Benutzer).PostAsync(route, null)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await MitEnv.ErzeugeClient(Rolle.NurLesen).PostAsync(route, null)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await MitEnv.ErzeugeAnonymenClient().PostAsync(route, null)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Status_lesen_ab_NurLesen()
    {
        (await MitEnv.ErzeugeClient(Rolle.NurLesen).GetAsync(ApiRouten.Einstellungen.MailStatus)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await MitEnv.ErzeugeAnonymenClient().GetAsync(ApiRouten.Einstellungen.MailStatus)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    private ApiFabrik OhneEnv() => fabrik.MitDiensten(d => d.AddScoped<IImportDienst, KeinImport>());

    private static ISystemStatusQuelle StatusQuelle(ApiFabrik f) =>
        f.Services.GetServices<ISystemStatusQuelle>().Single(q => q.Schluessel == "postfach");

    /// <summary>Statt der Pipeline: Ohne Mailserver darf hier nichts importiert werden.</summary>
    private sealed class KeinImport : IImportDienst
    {
        public Task<ImportVorgangDto> AnnehmenAsync(Stream inhalt, string dateiname, ImportQuelle quelle, ImportHerkunft herkunft, CancellationToken ct) =>
            throw new InvalidOperationException("In diesen Tests darf nichts importiert werden.");

        public Task<SeiteDto<ImportVorgangDto>> VorgaengeAsync(ImportQuelle? quelle, int tage, int seite, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<ImportVorgangDto?> VorgangAsync(Guid id, CancellationToken ct) => throw new NotSupportedException();

        public Task<int> PausierteFortsetzenAsync(CancellationToken ct) => throw new NotSupportedException();

        public Task<ImportVorgangDto?> AlsBelegUebernehmenAsync(Guid id, Guid? benutzerId, CancellationToken ct) =>
            throw new NotSupportedException();
    }
}

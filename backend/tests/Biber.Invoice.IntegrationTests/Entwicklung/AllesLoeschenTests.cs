using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto.Einstellungen;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Infrastructure.Module.Einstellungen;
using Biber.Invoice.Infrastructure.Module.Pipeline;
using Biber.Invoice.Infrastructure.Persistenz;
using Biber.Invoice.IntegrationTests.Infrastruktur;
using Hangfire;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Hosting.Internal;

namespace Biber.Invoice.IntegrationTests.Entwicklung;

[Collection("Api")]
public sealed class AllesLoeschenTests(ApiFabrik fabrik) : IAsyncLifetime
{
    /// <summary>Dieselbe Anwendung, aber mit <c>IHostEnvironment</c> „Development“ – wie beim Debuggen in Rider.</summary>
    private readonly ApiFabrik _entwicklung = fabrik.MitDiensten(AlsEntwicklungsversion);

    public Task InitializeAsync() => fabrik.ZuruecksetzenAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Ausserhalb_der_Entwicklungsversion_gibt_es_den_Endpunkt_nicht()
    {
        var client = fabrik.ErzeugeClient(Rolle.Admin);

        var antwort = await client.PostAsync(ApiRouten.Entwicklung.AllesLoeschen, null);

        antwort.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await UmgebungAsync(client)).Entwicklungsversion.ShouldBeFalse();
    }

    [Theory]
    [InlineData(Rolle.Benutzer)]
    [InlineData(Rolle.NurLesen)]
    public async Task Nur_Admins_duerfen_alles_loeschen(Rolle rolle)
    {
        var beleg = await fabrik.SpeichernAsync(Testdaten.Beleg());

        var antwort = await _entwicklung.ErzeugeClient(rolle).PostAsync(ApiRouten.Entwicklung.AllesLoeschen, null);

        antwort.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        using var scope = fabrik.ErzeugeScope();
        (await scope.ServiceProvider.GetRequiredService<BiberDbContext>().Belege.AnyAsync(b => b.Id == beleg.Id)).ShouldBeTrue();
    }

    [Fact]
    public async Task Entwicklungsversion_meldet_sich_in_den_Einstellungen()
    {
        (await UmgebungAsync(_entwicklung.ErzeugeClient(Rolle.NurLesen))).Entwicklungsversion.ShouldBeTrue();
    }

    [Fact]
    public async Task Alles_loeschen_setzt_auf_eine_Neuinstallation_zurueck()
    {
        var client = _entwicklung.ErzeugeClient(Rolle.Admin);
        var korrespondent = await fabrik.SpeichernAsync(Testdaten.Korrespondent());
        await fabrik.SpeichernAsync(Testdaten.Beleg(korrespondentId: korrespondent.Id));
        await fabrik.SpeichernAsync(Testdaten.Tag("Eigener Tag"));
        await fabrik.SpeichernAsync(Testdaten.Benutzer());
        var speichern = await client.PutAsJsonAsync(
            ApiRouten.Einstellungen.Gruppe.Replace("{gruppe}", "allgemein"),
            new AllgemeinEinstellungen { Firmenname = "Biber GmbH", Zeitzone = "Europe/Berlin", InboxTagId = SystemIds.TagInbox },
            EinstellungenDienst.Json);
        speichern.StatusCode.ShouldBe(HttpStatusCode.NoContent); // schreibt Einstellung und Änderungsprotokoll

        var dateien = DateienAnlegen();
        var schluessel = Path.Combine(_entwicklung.DatenOrdner, "schluessel", "key-test.xml");
        File.WriteAllText(schluessel, "<key />");
        var jobId = _entwicklung.Services.GetRequiredService<IBackgroundJobClient>()
            .Enqueue<WiederkehrenderJobAusfuehrer>(a => a.AusfuehrenAsync("test", CancellationToken.None));

        var antwort = await client.PostAsync(ApiRouten.Entwicklung.AllesLoeschen, null);

        antwort.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        antwort.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith("biber.sitzung=;", StringComparison.Ordinal));

        using (var scope = fabrik.ErzeugeScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BiberDbContext>();
            (await db.Belege.AnyAsync()).ShouldBeFalse();
            (await db.Korrespondenten.AnyAsync()).ShouldBeFalse();
            (await db.Users.AnyAsync()).ShouldBeFalse();
            (await db.Einstellungen.AnyAsync()).ShouldBeFalse();
            (await db.AuditEintraege.AnyAsync()).ShouldBeFalse();

            // Seed der Migration ist wieder da, eigene Tags nicht.
            (await db.Tags.Select(t => t.Id).ToListAsync()).ShouldBe([SystemIds.TagZuPruefen, SystemIds.TagInbox], ignoreOrder: true);
            (await db.Roles.Select(r => r.Id).ToListAsync())
                .ShouldBe([SystemIds.RolleAdmin, SystemIds.RolleBenutzer, SystemIds.RolleNurLesen], ignoreOrder: true);
        }

        dateien.ShouldAllBe(d => !File.Exists(d));
        foreach (var ordner in new[] { "eingang", "staging", "ablage", "backup" })
        {
            Directory.Exists(Path.Combine(_entwicklung.TempOrdner, ordner)).ShouldBeTrue(); // der Ordner selbst bleibt
        }

        File.Exists(schluessel).ShouldBeTrue();
        using (var hangfire = _entwicklung.Services.GetRequiredService<JobStorage>().GetConnection())
        {
            hangfire.GetJobData(jobId).ShouldNotBeNull().State.ShouldBe("Deleted");
        }

        // Danach steht die Anwendung wieder vor der Ersteinrichtung.
        var status = await _entwicklung.ErzeugeAnonymenClient().GetFromJsonAsync<JsonElement>(ApiRouten.Auth.Status);
        status.GetProperty("eingerichtet").GetBoolean().ShouldBeFalse();
    }

    private List<string> DateienAnlegen()
    {
        var dateien = new List<string>();
        foreach (var (ordner, datei) in new[]
                 {
                     ("eingang", "scan.pdf"),
                     ("staging", "import/datei.pdf"),
                     ("ablage", "2026/01/beleg.pdf"),
                     ("daten", "vorschau/seite-1.webp"),
                     ("backup", "rechnungen.dump"),
                 })
        {
            var pfad = Path.Combine(_entwicklung.TempOrdner, ordner, datei);
            Directory.CreateDirectory(Path.GetDirectoryName(pfad)!);
            File.WriteAllText(pfad, "x");
            dateien.Add(pfad);
        }

        // Die Ablage legt Originale schreibgeschützt ab.
        File.SetAttributes(dateien[2], FileAttributes.ReadOnly);
        return dateien;
    }

    private static async Task<UmgebungDto> UmgebungAsync(HttpClient client)
    {
        var dto = await client.GetFromJsonAsync<EinstellungenDto>(ApiRouten.Einstellungen.Alle, EinstellungenDienst.Json);
        return dto!.Umgebung;
    }

    private static void AlsEntwicklungsversion(IServiceCollection dienste)
    {
        var echt = dienste.LastOrDefault(d => d.ServiceType == typeof(IHostEnvironment))?.ImplementationInstance as IHostEnvironment;
        dienste.RemoveAll<IHostEnvironment>();
        dienste.AddSingleton<IHostEnvironment>(new HostingEnvironment
        {
            EnvironmentName = Environments.Development,
            ApplicationName = echt?.ApplicationName ?? "Biber.Invoice.Api",
            ContentRootPath = echt?.ContentRootPath ?? AppContext.BaseDirectory,
            ContentRootFileProvider = echt?.ContentRootFileProvider ?? new NullFileProvider(),
        });
    }
}

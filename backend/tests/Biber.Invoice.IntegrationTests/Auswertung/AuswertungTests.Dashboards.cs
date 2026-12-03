using System.Text.Json;
using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.IntegrationTests.Infrastruktur;

namespace Biber.Invoice.IntegrationTests.Auswertung;

/// <summary>Die Kacheldaten der Standard-Dashboards sind dieselben wie die der Abfrage mit derselben Definition.</summary>
public sealed partial class AuswertungTests
{
    [Theory]
    [InlineData(DashboardZeitraum.Monat)]
    [InlineData(DashboardZeitraum.Quartal)]
    [InlineData(DashboardZeitraum.Jahr)]
    public async Task Kacheldaten_der_Standard_Dashboards_entsprechen_der_Abfrage(DashboardZeitraum zeitraum)
    {
        var client = fabrik.ErzeugeClient(Rolle.NurLesen);
        var dashboards = (await client.GetJsonAsync<DashboardDefinitionDto[]>(ApiRouten.Dashboards.Liste))!;
        var kacheln = dashboards
            .SelectMany(d => d.Kacheln.Where(k => k.Art == KachelArt.Auswertung).Select(k => (Dashboard: d, Kachel: k)))
            .ToList();

        kacheln.Count.ShouldBe(13);
        foreach (var (dashboard, kachel) in kacheln)
        {
            var ueberKachel = await client.GetJsonAsync<AuswertungErgebnisDto>(
                KachelDaten(dashboard.Id, kachel.Id, $"zeitraum={zeitraum}&jahr=2026"));
            var abfrage = await client.PostJsonAsync(
                ApiRouten.Auswertung.Abfrage,
                new AuswertungAbfrageDto { Kachel = kachel.Auswertung!, Zeitraum = zeitraum, Jahr = 2026 });
            var direkt = await abfrage.Content.LesenAsync<AuswertungErgebnisDto>();

            // Records vergleichen Arrays per Referenz – deshalb Feld für Feld über das serialisierte JSON.
            JsonSerializer.Serialize(ueberKachel).ShouldBe(
                JsonSerializer.Serialize(direkt), $"{(dashboard.IstMobil ? "Handy" : "Desktop")} / {kachel.Titel} ({zeitraum})");
        }
    }

    [Fact]
    public async Task Kosten_Kachel_im_Quartal()
    {
        var client = fabrik.ErzeugeClient(Rolle.NurLesen);
        var ueberblick = (await client.GetJsonAsync<DashboardDefinitionDto[]>(ApiRouten.Dashboards.Liste))![0];
        var kosten = ueberblick.Kacheln.First(k => k.Titel == "Kosten");

        var ergebnis = (await client.GetJsonAsync<AuswertungErgebnisDto>(
            KachelDaten(ueberblick.Id, kosten.Id, "zeitraum=Quartal&jahr=2026")))!;

        ergebnis.Summe.ShouldBe(720.00m);
        ergebnis.Zeitraum.Vergleichsbezeichnung.ShouldBe("Q4 2025");
    }

    private static string KachelDaten(Guid id, Guid kachelId, string abfrage) =>
        ApiRouten.Dashboards.KachelDaten
            .Replace("{id}", id.ToString(), StringComparison.Ordinal)
            .Replace("{kachelId}", kachelId.ToString(), StringComparison.Ordinal)
        + $"?{abfrage}";
}

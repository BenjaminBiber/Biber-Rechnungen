using System.Text.Json.Nodes;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Infrastructure.Module.Auswertung;

namespace Biber.Invoice.UnitTests.Auswertung;

public sealed class DashboardDefinitionTests
{
    private static readonly KachelDto Kosten = new(
        new Guid("d1000000-0000-4000-8000-000000000001"), "Kosten", KachelArt.Auswertung, new(0, 0, 2, 2),
        new AuswertungKachelDto { VergleichVorjahr = true }, null);

    private static readonly KachelDto Skonto = new(
        new Guid("d1000000-0000-4000-8000-000000000002"), "Skonto", KachelArt.Fertig, new(2, 0, 4, 5), null,
        FertigKachel.Skonto);

    [Fact]
    public void Schreiben_und_Lesen_ergeben_dieselben_Kacheln()
    {
        var json = DashboardDefinition.Schreiben([Kosten, Skonto]);

        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(json);

        JsonNode.Parse(json)!["schema"]!.GetValue<int>().ShouldBe(1);
        json.ShouldContain("\"art\":\"Fertig\"");
        uebersprungen.ShouldBe(0);
        kacheln.Select(k => k.Titel).ShouldBe(["Kosten", "Skonto"]);
        // Records vergleichen Arrays (Filterlisten) per Referenz – deshalb über das JSON.
        DashboardDefinition.Schreiben(kacheln).ShouldBe(json);
    }

    [Fact]
    public void Kaputte_Kacheln_werden_uebersprungen_und_gezaehlt()
    {
        var objekt = JsonNode.Parse(DashboardDefinition.Schreiben([Kosten, Skonto]))!.AsObject();
        var liste = objekt["kacheln"]!.AsArray();
        liste.Add(JsonNode.Parse(
            """{"id":"d1000000-0000-4000-8000-000000000003","titel":"Unbekannt","art":"Unbekannt","layout":{"x":0,"y":5,"b":2,"h":2}}"""));
        liste.Add(JsonNode.Parse(
            """{"id":"d1000000-0000-4000-8000-000000000004","titel":"Ohne Filter","art":"Auswertung","layout":{"x":0,"y":5,"b":2,"h":2},"auswertung":{"filter":null}}"""));
        liste.Add(JsonNode.Parse(
            """{"id":"d1000000-0000-4000-8000-000000000005","titel":"Ohne Layout","art":"Fertig","fertig":"Skonto"}"""));
        liste.Add(JsonValue.Create(42));
        liste.Add(null);
        liste.Add(liste[0]!.DeepClone()); // doppelte ID: die erste gewinnt

        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(objekt.ToJsonString());

        uebersprungen.ShouldBe(6);
        kacheln.Select(k => k.Titel).ShouldBe(["Kosten", "Skonto"]);
    }

    [Fact]
    public void Unbekanntes_Schema_ueberspringt_alle_Kacheln()
    {
        var json = DashboardDefinition.Schreiben([Kosten, Skonto])
            .Replace("\"schema\":1", "\"schema\":2", StringComparison.Ordinal);

        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(json);

        kacheln.ShouldBeEmpty();
        uebersprungen.ShouldBe(2);
    }

    [Theory]
    [InlineData("{")]
    [InlineData("[]")]
    [InlineData("""{"schema":1}""")]
    [InlineData("""{"schema":1,"kacheln":{}}""")]
    public void Unlesbare_Definition_zaehlt_als_eine_kaputte_Kachel(string json)
    {
        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(json);

        kacheln.ShouldBeEmpty();
        uebersprungen.ShouldBe(1);
    }

    [Fact]
    public void Ueberlappung_wird_beim_Lesen_nicht_geprueft()
    {
        var darueber = Kosten with { Id = Guid.NewGuid(), Titel = "Darüber" };

        var (kacheln, uebersprungen) = DashboardDefinition.Lesen(DashboardDefinition.Schreiben([Kosten, darueber]));

        (kacheln.Length, uebersprungen).ShouldBe((2, 0));
    }
}

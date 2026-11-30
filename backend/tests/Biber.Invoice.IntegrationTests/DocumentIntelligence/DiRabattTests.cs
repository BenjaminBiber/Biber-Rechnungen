using System.ClientModel.Primitives;
using System.Globalization;
using System.Text.Json.Nodes;
using Azure.AI.DocumentIntelligence;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Pipeline;
using DiClient = Biber.Invoice.Infrastructure.Module.DocumentIntelligence.DocumentIntelligenceClient;

namespace Biber.Invoice.IntegrationTests.DocumentIntelligence;

/// <summary>
/// <c>prebuilt-invoice</c> liefert nur den Gesamtrabatt (<c>TotalDiscount</c>), ohne Prozent und Grund. Er wird nur
/// übernommen, wenn er die Beträge erklärt; ein als Rabatt gelesener Skontobetrag soll nicht durchrutschen.
/// </summary>
public sealed class DiRabattTests
{
    [Fact]
    public void Rabatt_wird_uebernommen_wenn_Positionen_abzueglich_Rabatt_das_Netto_ergeben()
    {
        var e = Abbilden(positionen: [100.00, 50.00], zwischensumme: 135.00, rabatt: 15.00, steuer: 25.65, gesamt: 160.65);

        e.AbZuschlaege.ShouldBe([new AbZuschlag(IstZuschlag: false, 15.00m)]);
        e.Netto.ShouldBe(135.00m);
    }

    [Fact]
    public void Zwischensumme_vor_dem_Rabatt_wird_um_den_Rabatt_gemindert()
    {
        // DI hält die „Zwischensumme“ über der Rabattzeile für SubTotal; Netto ist erst der Betrag danach.
        var e = Abbilden(positionen: [100.00, 50.00], zwischensumme: 150.00, rabatt: 15.00, steuer: 25.65, gesamt: 160.65);

        e.AbZuschlaege.ShouldBe([new AbZuschlag(IstZuschlag: false, 15.00m)]);
        e.Netto.ShouldBe(135.00m);
    }

    [Fact]
    public void Rabatt_der_die_Betraege_nicht_erklaert_faellt_weg()
    {
        // 3 % Skonto auf 178,50 € = 5,36 €, von DI als TotalDiscount gelesen.
        var e = Abbilden(positionen: [100.00, 50.00], zwischensumme: 150.00, rabatt: 5.36, steuer: 28.50, gesamt: 178.50);

        e.AbZuschlaege.ShouldBeEmpty();
        e.Netto.ShouldBe(150.00m);
    }

    [Fact]
    public void Ohne_TotalDiscount_gibt_es_keine_Ab_und_Zuschlaege()
    {
        var e = DiClient.Abbilden(ModelReaderWriter.Read<AnalyzeResult>(
            BinaryData.FromString(JsonNode.Parse(AzureNachbildung.Antwort)!["analyzeResult"]!.ToJsonString()))!);

        e.AbZuschlaege.ShouldBeEmpty();
    }

    private static ExtraktionsErgebnis Abbilden(double[] positionen, double zwischensumme, double rabatt, double steuer, double gesamt)
    {
        var json = JsonNode.Parse(AzureNachbildung.Antwort)!["analyzeResult"]!;
        var felder = json["documents"]![0]!["fields"]!;
        felder["SubTotal"] = Betrag(zwischensumme);
        felder["TotalDiscount"] = Betrag(rabatt);
        felder["TotalTax"] = Betrag(steuer);
        felder["InvoiceTotal"] = Betrag(gesamt);
        felder["Items"] = new JsonObject
        {
            ["type"] = "array",
            ["valueArray"] = new JsonArray([.. positionen.Select((b, i) => (JsonNode)new JsonObject
            {
                ["type"] = "object",
                ["valueObject"] = new JsonObject
                {
                    ["Description"] = new JsonObject { ["type"] = "string", ["valueString"] = $"Artikel {i + 1}" },
                    ["Amount"] = Betrag(b),
                },
            })]),
        };
        json.AsObject().Remove("tables");
        return DiClient.Abbilden(ModelReaderWriter.Read<AnalyzeResult>(BinaryData.FromString(json.ToJsonString()))!);
    }

    private static JsonObject Betrag(double betrag) => new()
    {
        ["type"] = "currency",
        ["valueCurrency"] = new JsonObject { ["amount"] = betrag, ["currencyCode"] = "EUR" },
        ["content"] = betrag.ToString("0.00", CultureInfo.GetCultureInfo("de-DE")),
        ["confidence"] = 0.9,
    };
}

using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Biber.Invoice.Contracts.Dto.Auswertung;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>
/// Gespeicherte Form eines Dashboards: <c>{ "schema": 1, "kacheln": [...] }</c>. Gelesen wird tolerant und je Kachel:
/// was sich nicht lesen lässt, gegen <see cref="KachelRegeln.PruefenKachel"/> verstößt oder eine schon gelesene ID
/// trägt, wird übersprungen und gezählt. Überlappung prüft erst das Speichern; beim Lesen geht so nichts verloren.
/// </summary>
public static class DashboardDefinition
{
    public const int Schema = 1;

    private static readonly JsonSerializerOptions Optionen = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    public static string Schreiben(IEnumerable<KachelDto> kacheln) =>
        JsonSerializer.Serialize(new { Schema, Kacheln = kacheln.ToArray() }, Optionen);

    /// <summary>Unlesbares JSON oder fehlende Kachel-Liste zählt als eine kaputte Kachel; ein fremdes Schema überspringt alle.</summary>
    public static (KachelDto[] Kacheln, int Uebersprungen) Lesen(string json)
    {
        JsonNode? wurzel;
        try
        {
            wurzel = JsonNode.Parse(json);
        }
        catch (JsonException)
        {
            return ([], 1);
        }

        if (wurzel is not JsonObject objekt || objekt["kacheln"] is not JsonArray liste)
        {
            return ([], 1);
        }

        if (objekt["schema"] is not JsonValue schema || !schema.TryGetValue<int>(out var version) || version != Schema)
        {
            return ([], liste.Count);
        }

        var kacheln = new List<KachelDto>();
        var ids = new HashSet<Guid>();
        var uebersprungen = 0;
        foreach (var element in liste)
        {
            var kachel = Einzeln(element);
            if (kachel is null || KachelRegeln.PruefenKachel(kachel).Count > 0 || !ids.Add(kachel.Id))
            {
                uebersprungen++;
                continue;
            }

            kacheln.Add(kachel);
        }

        return ([.. kacheln], uebersprungen);
    }

    private static KachelDto? Einzeln(JsonNode? element)
    {
        try
        {
            return element?.Deserialize<KachelDto>(Optionen);
        }
        catch (JsonException)
        {
            // Unbekannter Enum-Name, falscher Typ, ungültige GUID …
            return null;
        }
    }
}

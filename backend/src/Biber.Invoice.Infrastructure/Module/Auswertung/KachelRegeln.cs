using System.Text.Encodings.Web;
using System.Text.Json;
using Biber.Invoice.Contracts.Dto.Auswertung;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>
/// Die einzige Stelle für zulässige Kombinationen einer Auswertungs-Kachel. <c>docs/api/kachel-regeln.json</c> ist das
/// Abbild fürs Frontend (<see cref="AlsJson"/>).
/// </summary>
public static class KachelRegeln
{
    public const int LimitMinimum = 1;
    public const int LimitMaximum = 50;
    public const int MaxFilterIds = 50;

    private static readonly AuswertungGruppierung[] Zeitachsen =
        [AuswertungGruppierung.Monat, AuswertungGruppierung.Quartal, AuswertungGruppierung.Jahr];

    private static readonly AuswertungKennzahl[] RingOhneKennzahlen = [AuswertungKennzahl.DurchschnittBrutto];

    private static readonly AuswertungAnzeige[] UnterteilungAnzeigen = [AuswertungAnzeige.Balken, AuswertungAnzeige.Tabelle];

    private static readonly AuswertungGruppierung[] UnterteilungOhneGruppierungen =
        [AuswertungGruppierung.Keine, AuswertungGruppierung.Tag];

    private static readonly AuswertungKennzahl[] UnterteilungOhneKennzahlen = [AuswertungKennzahl.DurchschnittBrutto];

    private static readonly AuswertungZeitraum[] OhneVorjahr = [AuswertungZeitraum.Gesamt];

    /// <summary>Erlaubte Gruppierungen je Anzeigeart, beides in Enum-Reihenfolge.</summary>
    private static readonly Dictionary<AuswertungAnzeige, AuswertungGruppierung[]> Anzeigen = new()
    {
        [AuswertungAnzeige.Zahl] = [AuswertungGruppierung.Keine],
        [AuswertungAnzeige.Balken] = [.. Enum.GetValues<AuswertungGruppierung>().Where(g => g != AuswertungGruppierung.Keine)],
        [AuswertungAnzeige.Linie] = Zeitachsen,
        [AuswertungAnzeige.Ring] =
        [
            AuswertungGruppierung.Kategorie, AuswertungGruppierung.Oberkategorie, AuswertungGruppierung.Korrespondent,
            AuswertungGruppierung.Zahlstatus, AuswertungGruppierung.Belegart,
        ],
        [AuswertungAnzeige.Rangliste] =
        [
            AuswertungGruppierung.Kategorie, AuswertungGruppierung.Oberkategorie, AuswertungGruppierung.Korrespondent,
            AuswertungGruppierung.Tag, AuswertungGruppierung.Zahlstatus, AuswertungGruppierung.Belegart,
        ],
        [AuswertungAnzeige.Tabelle] = Enum.GetValues<AuswertungGruppierung>(),
    };

    private static readonly JsonSerializerOptions JsonOptionen = new()
    {
        WriteIndented = true,
        NewLine = "\n",
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    /// <summary>Dimensionen, nach denen eine Zeile weiter unterteilt werden kann.</summary>
    public static IReadOnlyList<AuswertungGruppierung> Unterteilungen { get; } =
    [
        AuswertungGruppierung.Kategorie, AuswertungGruppierung.Oberkategorie, AuswertungGruppierung.Korrespondent,
        AuswertungGruppierung.Zahlstatus, AuswertungGruppierung.Belegart,
    ];

    public static bool IstZeitachse(AuswertungGruppierung gruppierung) => Zeitachsen.Contains(gruppierung);

    /// <summary>Alles außer <see cref="AuswertungKennzahl.Anzahl"/> ist ein Betrag.</summary>
    public static bool IstBetrag(AuswertungKennzahl kennzahl) => kennzahl != AuswertungKennzahl.Anzahl;

    public static IReadOnlyList<AuswertungGruppierung> ErlaubteGruppierungen(AuswertungAnzeige anzeige) =>
        Anzeigen.TryGetValue(anzeige, out var gruppierungen) ? gruppierungen : [];

    /// <summary>Prüft eine Kachel-Definition; leer = gültig. Schlüssel sind die Feldnamen in camelCase.</summary>
    public static Dictionary<string, string[]> Pruefen(AuswertungKachelDto kachel)
    {
        var fehler = new Dictionary<string, string[]>();
        void Melden(string feld, string meldung) => fehler.TryAdd(feld, [meldung]);

        // Ein ausdrückliches null im JSON überschreibt die Vorgabewerte der Records.
        if (kachel.Filter is not { Belegarten: not null, KategorieIds: not null, KorrespondentIds: not null, TagIds: not null })
        {
            Melden("filter", "Der Filter ist unvollständig.");
            return fehler;
        }

        // Unbekannte Werte zuerst: die Kombinationsregeln setzen definierte Werte voraus.
        if (!Enum.IsDefined(kachel.Anzeige))
        {
            Melden("anzeige", "Unbekannte Anzeigeart.");
        }

        if (!Enum.IsDefined(kachel.Kennzahl))
        {
            Melden("kennzahl", "Unbekannte Kennzahl.");
        }

        if (kachel.Nebenkennzahl is { } neben && !Enum.IsDefined(neben))
        {
            Melden("nebenkennzahl", "Unbekannte Nebenkennzahl.");
        }

        if (!Enum.IsDefined(kachel.Gruppierung))
        {
            Melden("gruppierung", "Unbekannte Gruppierung.");
        }

        if (kachel.Unterteilung is { } unbekannt && !Enum.IsDefined(unbekannt))
        {
            Melden("unterteilung", "Unbekannte Unterteilung.");
        }

        if (!Enum.IsDefined(kachel.Zeitraum))
        {
            Melden("zeitraum", "Unbekannter Zeitraum.");
        }

        var filter = kachel.Filter;
        if ((filter.Richtung is { } richtung && !Enum.IsDefined(richtung))
            || !Enum.IsDefined(filter.Ansicht)
            || (filter.Zahlstatus is { } zahlstatus && !Enum.IsDefined(zahlstatus))
            || filter.Belegarten.Any(b => !Enum.IsDefined(b)))
        {
            Melden("filter", "Der Filter enthält einen unbekannten Wert.");
        }

        if (fehler.Count > 0)
        {
            return fehler;
        }

        if (!Anzeigen[kachel.Anzeige].Contains(kachel.Gruppierung))
        {
            Melden("anzeige", $"Die Anzeigeart „{kachel.Anzeige}“ passt nicht zur Gruppierung „{kachel.Gruppierung}“.");
        }
        else if (kachel.Anzeige == AuswertungAnzeige.Ring && RingOhneKennzahlen.Contains(kachel.Kennzahl))
        {
            Melden("anzeige", $"Die Anzeigeart „Ring“ passt nicht zur Kennzahl „{kachel.Kennzahl}“.");
        }

        if (kachel.Unterteilung is { } unterteilung)
        {
            if (!UnterteilungAnzeigen.Contains(kachel.Anzeige))
            {
                Melden("unterteilung", "Eine Unterteilung gibt es nur bei Balken und Tabelle.");
            }
            else if (!Unterteilungen.Contains(unterteilung))
            {
                Melden("unterteilung", $"Nach „{unterteilung}“ kann nicht unterteilt werden.");
            }
            else if (unterteilung == kachel.Gruppierung)
            {
                Melden("unterteilung", "Die Unterteilung muss sich von der Gruppierung unterscheiden.");
            }
            else if (UnterteilungOhneGruppierungen.Contains(kachel.Gruppierung))
            {
                Melden("unterteilung", $"Bei der Gruppierung „{kachel.Gruppierung}“ gibt es keine Unterteilung.");
            }
            else if (UnterteilungOhneKennzahlen.Contains(kachel.Kennzahl))
            {
                Melden("unterteilung", $"Bei der Kennzahl „{kachel.Kennzahl}“ gibt es keine Unterteilung.");
            }
        }

        if (kachel.Nebenkennzahl == kachel.Kennzahl)
        {
            Melden("nebenkennzahl", "Die Nebenkennzahl muss sich von der Kennzahl unterscheiden.");
        }

        if (kachel.VergleichVorjahr && OhneVorjahr.Contains(kachel.Zeitraum))
        {
            Melden("vergleichVorjahr", $"Beim Zeitraum „{kachel.Zeitraum}“ gibt es keinen Vorjahresvergleich.");
        }

        if (kachel.Limit is { } limit)
        {
            if (kachel.Gruppierung == AuswertungGruppierung.Keine || IstZeitachse(kachel.Gruppierung))
            {
                Melden("limit", "Ein Limit gibt es nur bei einer Gruppierung, die keine Zeitachse ist.");
            }
            else if (limit is < LimitMinimum or > LimitMaximum)
            {
                Melden("limit", $"Das Limit muss zwischen {LimitMinimum} und {LimitMaximum} liegen.");
            }
        }

        if (filter.KategorieIds.Length > MaxFilterIds
            || filter.KorrespondentIds.Length > MaxFilterIds
            || filter.TagIds.Length > MaxFilterIds)
        {
            Melden("filter", $"Je Filterliste sind höchstens {MaxFilterIds} Einträge erlaubt.");
        }

        return fehler;
    }

    /// <summary>Inhalt von <c>docs/api/kachel-regeln.json</c>: LF, zwei Leerzeichen Einzug, Zeilenende am Schluss.</summary>
    public static string AlsJson()
    {
        var abbild = new
        {
            Anzeigen = Anzeigen.ToDictionary(e => e.Key.ToString(), e => Namen(e.Value)),
            Zeitachsen = Namen(Zeitachsen),
            RingOhneKennzahlen = Namen(RingOhneKennzahlen),
            Unterteilung = new
            {
                Anzeigen = Namen(UnterteilungAnzeigen),
                Dimensionen = Namen(Unterteilungen),
                OhneGruppierungen = Namen(UnterteilungOhneGruppierungen),
                OhneKennzahlen = Namen(UnterteilungOhneKennzahlen),
            },
            OhneVorjahr = Namen(OhneVorjahr),
            Limit = new { Minimum = LimitMinimum, Maximum = LimitMaximum },
            MaxFilterIds,
        };

        return JsonSerializer.Serialize(abbild, JsonOptionen) + "\n";
    }

    private static string[] Namen<T>(IEnumerable<T> werte)
        where T : struct, Enum => [.. werte.Select(w => w.ToString())];
}

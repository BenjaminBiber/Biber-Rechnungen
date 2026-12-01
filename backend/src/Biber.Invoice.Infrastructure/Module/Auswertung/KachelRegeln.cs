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
    public const int Spalten = 12;
    public const int MaxHoehe = 24;
    public const int MaxY = 999;
    public const int MaxKacheln = 40;
    public const int MaxTitelLaenge = 100;
    public const int MaxNameLaenge = 100;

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

    /// <summary>Kleinste Breite und Höhe je Anzeigeart; darunter ist das Diagramm nicht lesbar.</summary>
    private static readonly Dictionary<AuswertungAnzeige, KachelGroesse> Mindestgroessen = new()
    {
        [AuswertungAnzeige.Zahl] = new(2, 2),
        [AuswertungAnzeige.Balken] = new(4, 3),
        [AuswertungAnzeige.Linie] = new(4, 3),
        [AuswertungAnzeige.Ring] = new(3, 3),
        [AuswertungAnzeige.Rangliste] = new(3, 3),
        [AuswertungAnzeige.Tabelle] = new(3, 3),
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

    /// <summary>Mindestgröße jeder Fertigkachel.</summary>
    public static KachelGroesse FertigMindestgroesse { get; } = new(3, 3);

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

    public static KachelGroesse Mindestgroesse(KachelDto kachel) =>
        kachel is { Art: KachelArt.Auswertung, Auswertung: { } auswertung }
        && Mindestgroessen.TryGetValue(auswertung.Anzeige, out var groesse)
            ? groesse
            : FertigMindestgroesse;

    /// <summary>Zwei Rechtecke überlappen, wenn sie sich in beiden Achsen schneiden (Berühren ist erlaubt).</summary>
    public static bool Ueberlappen(KachelLayoutDto a, KachelLayoutDto b) =>
        a.X < b.X + b.B && b.X < a.X + a.B && a.Y < b.Y + b.H && b.Y < a.Y + a.H;

    /// <summary>
    /// Prüft eine Kachel ohne ihre Nachbarn; leer = gültig. Schlüssel relativ zur Kachel: <c>id</c>, <c>titel</c>,
    /// <c>art</c>, <c>auswertung</c>, <c>auswertung.&lt;feld&gt;</c> (aus <see cref="Pruefen"/>), <c>fertig</c>, <c>layout</c>.
    /// </summary>
    public static Dictionary<string, string[]> PruefenKachel(KachelDto kachel)
    {
        var fehler = new Dictionary<string, string[]>();
        void Melden(string feld, string meldung) => fehler.TryAdd(feld, [meldung]);

        if (kachel.Id == Guid.Empty)
        {
            Melden("id", "Die Kachel braucht eine ID.");
        }

        // Ein ausdrückliches null im JSON landet auch in nicht-nullbaren Feldern.
        if (string.IsNullOrWhiteSpace(kachel.Titel))
        {
            Melden("titel", "Der Titel fehlt.");
        }
        else if (kachel.Titel.Length > MaxTitelLaenge)
        {
            Melden("titel", $"Der Titel darf höchstens {MaxTitelLaenge} Zeichen haben.");
        }

        if (!Enum.IsDefined(kachel.Art))
        {
            Melden("art", "Unbekannte Kachel-Art.");
            return fehler;
        }

        if (kachel.Art == KachelArt.Auswertung)
        {
            if (kachel.Auswertung is null)
            {
                Melden("auswertung", "Die Auswertung fehlt.");
            }
            else
            {
                foreach (var (feld, meldungen) in Pruefen(kachel.Auswertung))
                {
                    fehler.TryAdd($"auswertung.{feld}", meldungen);
                }
            }

            if (kachel.Fertig is not null)
            {
                Melden("fertig", "Eine Auswertungs-Kachel hat keine Fertigkachel.");
            }
        }
        else
        {
            if (kachel.Fertig is not { } fertig || !Enum.IsDefined(fertig))
            {
                Melden("fertig", "Die Fertigkachel fehlt oder ist unbekannt.");
            }

            if (kachel.Auswertung is not null)
            {
                Melden("auswertung", "Eine Fertigkachel hat keine Auswertung.");
            }
        }

        // Mindestgröße nur prüfen, wenn die Anzeigeart feststeht.
        var inhaltFehlerhaft = fehler.Keys.Any(k => k.StartsWith("auswertung", StringComparison.Ordinal));
        if (kachel.Layout is not { } layout)
        {
            Melden("layout", "Position und Größe fehlen.");
        }
        else if (layout.X < 0 || layout.Y < 0 || layout.Y > MaxY || layout.B < 1 || layout.B > Spalten
                 || layout.X > Spalten - layout.B || layout.H < 1 || layout.H > MaxHoehe)
        {
            // X > Spalten − B statt X + B > Spalten: kein Überlauf bei großen Werten.
            Melden("layout", $"Die Kachel liegt außerhalb des Rasters ({Spalten} Spalten, höchstens {MaxHoehe} Zeilen hoch).");
        }
        else if (!inhaltFehlerhaft && Mindestgroesse(kachel) is var mindest && (layout.B < mindest.B || layout.H < mindest.H))
        {
            var art = kachel.Art == KachelArt.Auswertung ? kachel.Auswertung!.Anzeige.ToString() : "Fertigkachel";
            Melden("layout", $"Mindestgröße für „{art}“ ist {mindest.B} × {mindest.H}.");
        }

        return fehler;
    }

    /// <summary>
    /// Prüft ein ganzes Dashboard; leer = gültig. Schlüssel: <c>""</c> (Body fehlt), <c>name</c>, <c>kacheln</c>,
    /// <c>kacheln[i]</c>, <c>kacheln[i].&lt;feld&gt;</c>. Überlappung meldet die spätere Kachel.
    /// </summary>
    public static Dictionary<string, string[]> PruefenDashboard(DashboardSpeichernDto? dashboard)
    {
        var fehler = new Dictionary<string, string[]>();
        void Melden(string feld, string meldung) => fehler.TryAdd(feld, [meldung]);

        if (dashboard is null)
        {
            Melden("", "Die Dashboard-Definition fehlt.");
            return fehler;
        }

        if (string.IsNullOrWhiteSpace(dashboard.Name))
        {
            Melden("name", "Der Name fehlt.");
        }
        else if (dashboard.Name.Trim().Length > MaxNameLaenge)
        {
            Melden("name", $"Der Name darf höchstens {MaxNameLaenge} Zeichen haben.");
        }

        if (dashboard.Kacheln is null)
        {
            Melden("kacheln", "Die Kachel-Liste fehlt.");
            return fehler;
        }

        if (dashboard.Kacheln.Length > MaxKacheln)
        {
            Melden("kacheln", $"Ein Dashboard hat höchstens {MaxKacheln} Kacheln.");
            return fehler;
        }

        var ids = new HashSet<Guid>();
        var platziert = new List<KachelDto>();
        for (var i = 0; i < dashboard.Kacheln.Length; i++)
        {
            var kachel = dashboard.Kacheln[i];
            var praefix = $"kacheln[{i}]";
            if (kachel is null)
            {
                Melden(praefix, "Die Kachel fehlt.");
                continue;
            }

            var eigene = PruefenKachel(kachel);
            foreach (var (feld, meldungen) in eigene)
            {
                fehler.TryAdd($"{praefix}.{feld}", meldungen);
            }

            if (kachel.Id != Guid.Empty && !ids.Add(kachel.Id))
            {
                Melden($"{praefix}.id", "Die ID kommt im Dashboard mehrfach vor.");
            }

            if (eigene.ContainsKey("layout"))
            {
                continue;
            }

            var ueberlappt = platziert.FirstOrDefault(p => Ueberlappen(p.Layout, kachel.Layout));
            if (ueberlappt is null)
            {
                platziert.Add(kachel);
            }
            else
            {
                Melden($"{praefix}.layout", $"Die Kachel überlappt „{ueberlappt.Titel}“.");
            }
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
            Layout = new
            {
                Spalten,
                MaxHoehe,
                MaxY,
                Mindestgroesse = Mindestgroessen.ToDictionary(e => e.Key.ToString(), e => e.Value),
                FertigMindestgroesse,
            },
            Dashboard = new { MaxKacheln, MaxTitelLaenge, MaxNameLaenge },
        };

        return JsonSerializer.Serialize(abbild, JsonOptionen) + "\n";
    }

    private static string[] Namen<T>(IEnumerable<T> werte)
        where T : struct, Enum => [.. werte.Select(w => w.ToString())];
}

/// <summary>Breite und Höhe in Rasterzellen.</summary>
public sealed record KachelGroesse(int B, int H);

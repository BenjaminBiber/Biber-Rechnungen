using Biber.Invoice.Contracts.Dto.Auswertung;

namespace Biber.Invoice.Infrastructure.Module.Auswertung;

/// <summary>Von/Bis sind <c>null</c> bei „Gesamt"; die Vergleichsfelder fehlen, wenn es keinen Vorjahresvergleich gibt.</summary>
public sealed record AufgeloesterZeitraum(
    DateOnly? Von, DateOnly? Bis, string Bezeichnung, DateOnly? VergleichVon, DateOnly? VergleichBis, string? Vergleichsbezeichnung);

/// <summary>
/// Die einzige Stelle für „heute", Stichtag und Zeiträume der Auswertungen. Dashboard, Belegliste und
/// Abfrage-Engine nutzen sie, damit alle dieselben Tage meinen.
/// </summary>
public static class AuswertungsZeit
{
    private static readonly string[] Monatsnamen =
        ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

    private static readonly string[] Monatskurz =
        ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

    /// <summary>Heutiges Datum in der Zeitzone der Einstellungen; unbekannte Zone = UTC.</summary>
    public static DateOnly Heute(TimeProvider zeit, string zeitzone)
    {
        var jetzt = zeit.GetUtcNow();
        if (TimeZoneInfo.TryFindSystemTimeZoneById(zeitzone, out var zone))
        {
            jetzt = TimeZoneInfo.ConvertTime(jetzt, zone);
        }

        return DateOnly.FromDateTime(jetzt.DateTime);
    }

    /// <summary>Heute im laufenden Jahr, sonst das Ende (vergangen) bzw. der Anfang (künftig) des Jahres.</summary>
    public static DateOnly Stichtag(int jahr, DateOnly heute) =>
        jahr == heute.Year ? heute
        : jahr < heute.Year ? new DateOnly(jahr, 12, 31)
        : new DateOnly(jahr, 1, 1);

    /// <summary>
    /// Stichtag der Zeitraumwahl im Seitenkopf: ein ausdrücklicher Bezugszeitpunkt (z. B. der letzte Tag des gewählten
    /// Monats) geht vor dem Jahr, wird aber auf heute begrenzt – künftige Zeiträume gibt es nicht. Ohne beides: heute.
    /// </summary>
    public static DateOnly Stichtag(int? jahr, DateOnly? bezug, DateOnly heute) =>
        bezug is { } tag ? (tag > heute ? heute : tag)
        : jahr is { } j ? Stichtag(j, heute)
        : heute;

    /// <summary>„Dashboard“ folgt dem Umschalter im Seitenkopf; alle anderen Zeiträume bleiben.</summary>
    public static AuswertungZeitraum Wirksam(AuswertungZeitraum zeitraum, DashboardZeitraum dashboard) =>
        zeitraum != AuswertungZeitraum.Dashboard ? zeitraum
        : dashboard switch
        {
            DashboardZeitraum.Quartal => AuswertungZeitraum.Quartal,
            DashboardZeitraum.Jahr => AuswertungZeitraum.Jahr,
            _ => AuswertungZeitraum.Monat,
        };

    /// <summary>
    /// Monate der Verlaufskurve einer Zahl-Kachel, erster bis letzter: bei Zeiträumen ab Jahresbeginn (Jahr, Vorjahr,
    /// Jahr bis Stichtag) vom Januar bis zum Ende des Zeitraums, höchstens bis zum Stichtag-Monat, und aufgelaufen; sonst
    /// die zwölf Monate bis dorthin. <c>null</c> bei „Gesamt“ (kein Zeitbezug).
    /// </summary>
    public static (DateOnly Erster, DateOnly Letzter, bool Aufgelaufen)? VerlaufMonate(
        AuswertungZeitraum wirksam, AufgeloesterZeitraum zeitraum, DateOnly stichtag)
    {
        if (zeitraum.Bis is not { } bis || zeitraum.Von is not { } von)
        {
            return null;
        }

        var ende = bis < stichtag ? bis : stichtag;
        var letzter = new DateOnly(ende.Year, ende.Month, 1);
        var aufgelaufen = wirksam is AuswertungZeitraum.Jahr or AuswertungZeitraum.Vorjahr or AuswertungZeitraum.JahrBisStichtag;
        return aufgelaufen
            ? (new DateOnly(von.Year, 1, 1), letzter, true)
            : (letzter.AddMonths(-11), letzter, false);
    }

    public static AufgeloesterZeitraum Aufloesen(AuswertungZeitraum zeitraum, DashboardZeitraum dashboard, int jahr, DateOnly heute) =>
        Aufloesen(zeitraum, dashboard, Stichtag(jahr, heute));

    /// <summary>Löst den Zeitraum einer Kachel zum <paramref name="stichtag"/> auf.</summary>
    public static AufgeloesterZeitraum Aufloesen(AuswertungZeitraum zeitraum, DashboardZeitraum dashboard, DateOnly stichtag)
    {
        switch (Wirksam(zeitraum, dashboard))
        {
            case AuswertungZeitraum.Monat:
                {
                    var (von, bis) = Monat(stichtag.Year, stichtag.Month);
                    var (vonVorjahr, bisVorjahr) = Monat(stichtag.Year - 1, stichtag.Month);
                    return new(von, bis, MonatName(stichtag.Year, stichtag.Month), vonVorjahr, bisVorjahr,
                        $"{MonatKurz(stichtag.Month)} {stichtag.Year - 1}");
                }

            case AuswertungZeitraum.Quartal:
                {
                    var nummer = (stichtag.Month - 1) / 3 + 1;
                    var von = new DateOnly(stichtag.Year, (nummer - 1) * 3 + 1, 1);
                    return new(von, von.AddMonths(3).AddDays(-1), $"Q{nummer} {stichtag.Year}",
                        von.AddYears(-1), von.AddYears(-1).AddMonths(3).AddDays(-1), $"Q{nummer} {stichtag.Year - 1}");
                }

            case AuswertungZeitraum.Jahr:
                return GanzesJahr(stichtag.Year);

            case AuswertungZeitraum.Vorjahr:
                return GanzesJahr(stichtag.Year - 1);

            case AuswertungZeitraum.JahrBisStichtag:
                {
                    var bereich = stichtag.Month == 1 ? "Jan" : $"Jan–{MonatKurz(stichtag.Month)}";
                    return new(new DateOnly(stichtag.Year, 1, 1), stichtag, $"{bereich} {stichtag.Year}",
                        new DateOnly(stichtag.Year - 1, 1, 1), stichtag.AddYears(-1), $"{bereich} {stichtag.Year - 1}");
                }

            case AuswertungZeitraum.Letzte12Monate:
                {
                    var bis = Monat(stichtag.Year, stichtag.Month).Bis;
                    var von = new DateOnly(stichtag.Year, stichtag.Month, 1).AddMonths(-11);
                    var vonVorjahr = von.AddYears(-1);
                    var bisVorjahr = Monat(stichtag.Year - 1, stichtag.Month).Bis;
                    return new(von, bis, Spanne(von, bis), vonVorjahr, bisVorjahr, Spanne(vonVorjahr, bisVorjahr));
                }

            default:
                return new(null, null, "Gesamt", null, null, null);
        }
    }

    public static string MonatSchluessel(int jahr, int monat) => $"{jahr:D4}-{monat:D2}";

    public static string QuartalSchluessel(int jahr, int monat) => $"{jahr:D4}-Q{(monat - 1) / 3 + 1}";

    public static string MonatName(int jahr, int monat) => $"{Monatsnamen[monat - 1]} {jahr}";

    public static string MonatKurz(int monat) => Monatskurz[monat - 1];

    private static (DateOnly Von, DateOnly Bis) Monat(int jahr, int monat)
    {
        var von = new DateOnly(jahr, monat, 1);
        return (von, von.AddMonths(1).AddDays(-1));
    }

    private static AufgeloesterZeitraum GanzesJahr(int jahr) =>
        new(new DateOnly(jahr, 1, 1), new DateOnly(jahr, 12, 31), $"{jahr}",
            new DateOnly(jahr - 1, 1, 1), new DateOnly(jahr - 1, 12, 31), $"{jahr - 1}");

    private static string Spanne(DateOnly von, DateOnly bis) =>
        $"{MonatKurz(von.Month)} {von.Year} – {MonatKurz(bis.Month)} {bis.Year}";
}

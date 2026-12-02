using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Regeln;

namespace Biber.Invoice.UnitTests.Regeln;

public sealed class ZahlstatusRegelTests
{
    private static readonly DateOnly Heute = new(2026, 11, 30);
    private const LastschriftModus Sofort = LastschriftModus.SofortBezahlt;
    private const LastschriftModus Einzug = LastschriftModus.WirdEingezogen;

    [Theory]
    // Zahlungs-Tag gewinnt immer, auch bei Dubletten
    [InlineData(true, false, 5, false, Einzug, Zahlstatus.Bezahlt)]
    [InlineData(true, true, 5, false, Einzug, Zahlstatus.Bezahlt)]
    [InlineData(true, false, -1, true, Einzug, Zahlstatus.Bezahlt)]
    // Lastschrift
    [InlineData(false, true, 1, false, Sofort, Zahlstatus.Bezahlt)]
    [InlineData(false, true, 1, false, Einzug, Zahlstatus.WirdEingezogen)]
    [InlineData(false, true, 0, false, Einzug, Zahlstatus.Bezahlt)]
    [InlineData(false, true, -1, false, Einzug, Zahlstatus.Bezahlt)]
    [InlineData(false, true, null, false, Einzug, Zahlstatus.Bezahlt)]
    [InlineData(false, true, 1, true, Einzug, Zahlstatus.WirdEingezogen)]
    // weder Zahlungs- noch Lastschrift-Tag
    [InlineData(false, false, 1, false, Einzug, Zahlstatus.Offen)]
    [InlineData(false, false, 0, false, Sofort, Zahlstatus.Offen)]
    [InlineData(false, false, null, false, Einzug, Zahlstatus.Offen)]
    [InlineData(false, false, -1, false, Sofort, Zahlstatus.Ueberfaellig)]
    [InlineData(false, false, -1, true, Einzug, null)]
    public void Ermitteln(
        bool zahlungsTag, bool lastschriftTag, int? faelligInTagen, bool dublette, LastschriftModus modus, Zahlstatus? erwartet)
    {
        ZahlstatusRegel.Ermitteln(zahlungsTag, lastschriftTag, Faellig(faelligInTagen), dublette, modus, Heute).ShouldBe(erwartet);
    }

    public static TheoryData<bool, bool, int?, bool, LastschriftModus> AlleKombinationen()
    {
        var daten = new TheoryData<bool, bool, int?, bool, LastschriftModus>();
        foreach (var z in new[] { false, true })
            foreach (var l in new[] { false, true })
                foreach (var f in new int?[] { -1, 0, 1, null })
                    foreach (var d in new[] { false, true })
                        foreach (var m in Enum.GetValues<LastschriftModus>())
                        {
                            daten.Add(z, l, f, d, m);
                        }

        return daten;
    }

    /// <summary>Die Ausdrücke für die Datenbank und das Mapping im Speicher dürfen nie auseinanderlaufen.</summary>
    [Theory]
    [MemberData(nameof(AlleKombinationen))]
    public void Ausdruecke_stimmen_mit_Ermitteln_ueberein(bool z, bool l, int? f, bool d, LastschriftModus modus)
    {
        var beleg = Beleg(z, l, Faellig(f), d);
        var status = ZahlstatusRegel.Ermitteln(z, l, Faellig(f), d, modus, Heute);
        var offen = status is Zahlstatus.Offen or Zahlstatus.Ueberfaellig;

        beleg.ShouldSatisfyAllConditions(
            b => ZahlstatusRegel.Bezahlt(modus, Heute).Compile()(b).ShouldBe(status == Zahlstatus.Bezahlt),
            b => ZahlstatusRegel.WirdEingezogen(modus, Heute).Compile()(b).ShouldBe(status == Zahlstatus.WirdEingezogen),
            b => ZahlstatusRegel.Offen().Compile()(b).ShouldBe(offen),
            b => ZahlstatusRegel.Ueberfaellig(Heute).Compile()(b).ShouldBe(status == Zahlstatus.Ueberfaellig),
            _ => ZahlstatusRegel.IstOffen(z, l, d).ShouldBe(offen));
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("2026-11-23", true)]
    [InlineData("2026-12-01", true)]
    [InlineData("2026-11-22", false)]
    public void OffenNichtUeberfaellig_schliesst_ueberfaellige_aus(string? faellig, bool erwartet)
    {
        var beleg = new Beleg { Faelligkeitsdatum = faellig is null ? null : DateOnly.Parse(faellig) };

        ZahlstatusRegel.OffenNichtUeberfaellig(new DateOnly(2026, 11, 23)).Compile()(beleg).ShouldBe(erwartet);
    }

    [Fact]
    public void OffenNichtUeberfaellig_gilt_nicht_fuer_Dubletten_und_getaggte_Belege()
    {
        var regel = ZahlstatusRegel.OffenNichtUeberfaellig(new DateOnly(2026, 11, 23)).Compile();

        regel(new Beleg { DuplikatVonId = Guid.NewGuid() }).ShouldBeFalse();
        regel(MitTag(new Tag { IstZahlungsTag = true })).ShouldBeFalse();
        regel(MitTag(new Tag { IstLastschriftTag = true })).ShouldBeFalse();
    }

    private static Beleg MitTag(Tag tag) => new() { Tags = [new BelegTag { Tag = tag }] };

    private static DateOnly? Faellig(int? tage) => tage is { } t ? Heute.AddDays(t) : null;

    private static Beleg Beleg(bool zahlungsTag, bool lastschriftTag, DateOnly? faellig, bool dublette)
    {
        var tags = new List<BelegTag>();
        if (zahlungsTag)
        {
            tags.Add(new BelegTag { Tag = new Tag { Name = "bezahlt", IstZahlungsTag = true } });
        }

        if (lastschriftTag)
        {
            tags.Add(new BelegTag { Tag = new Tag { Name = "Lastschrift", IstLastschriftTag = true } });
        }

        return new Beleg { Faelligkeitsdatum = faellig, DuplikatVonId = dublette ? Guid.NewGuid() : null, Tags = tags };
    }
}

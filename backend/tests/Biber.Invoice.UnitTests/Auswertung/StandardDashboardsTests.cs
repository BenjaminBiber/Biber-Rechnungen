using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Infrastructure.Module.Auswertung;

namespace Biber.Invoice.UnitTests.Auswertung;

public sealed class StandardDashboardsTests
{
    private static readonly DateTimeOffset Jetzt = new(2026, 12, 1, 8, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Desktop_und_Handy_sind_gueltig_Desktop_zuerst()
    {
        var dashboards = StandardDashboards.Erzeugen(Jetzt);

        dashboards.Select(d => (d.IstMobil, d.Version)).ShouldBe([(false, 1), (true, 1)]);
        foreach (var dashboard in dashboards)
        {
            var art = dashboard.IstMobil ? "Handy" : "Desktop";
            var (kacheln, uebersprungen) = DashboardDefinition.Lesen(dashboard.Definition);
            uebersprungen.ShouldBe(0, art);
            KachelRegeln.PruefenDashboard(new DashboardSpeichernDto(1, kacheln)).ShouldBeEmpty(art);
            dashboard.GeaendertAm.ShouldBe(Jetzt);
        }
    }

    [Fact]
    public void Kachelzahlen_und_eindeutige_IDs()
    {
        var dashboards = StandardDashboards.Erzeugen(Jetzt);
        var kacheln = dashboards.Select(d => DashboardDefinition.Lesen(d.Definition).Kacheln).ToArray();

        kacheln[0].Count(k => k.Art == KachelArt.Auswertung).ShouldBe(8);
        kacheln[0].Count(k => k.Art == KachelArt.Fertig).ShouldBe(7);
        kacheln[1].Count(k => k.Art == KachelArt.Auswertung).ShouldBe(5);
        kacheln[1].Count(k => k.Art == KachelArt.Fertig).ShouldBe(1);
        kacheln.SelectMany(k => k).Select(k => k.Id).ShouldBeUnique();
        StandardDashboards.Erzeugen(Jetzt)[0].Id.ShouldNotBe(dashboards[0].Id);
    }

    [Fact]
    public void Desktop_Layout_wie_im_Design()
    {
        var kacheln = DashboardDefinition.Lesen(StandardDashboards.Erzeugen(Jetzt)[0].Definition).Kacheln;

        kacheln.Select(k => (k.Titel, k.Layout)).ShouldBe(
        [
            ("Kosten", new KachelLayoutDto(0, 0, 2, 2)),
            ("Kosten im Jahr", new KachelLayoutDto(2, 0, 2, 2)),
            ("Offen", new KachelLayoutDto(4, 0, 2, 2)),
            ("Überfällig", new KachelLayoutDto(6, 0, 2, 2)),
            ("Inbox", new KachelLayoutDto(8, 0, 2, 2)),
            ("Zu prüfen", new KachelLayoutDto(10, 0, 2, 2)),
            ("Gesamtkosten pro Monat", new KachelLayoutDto(0, 2, 8, 6)),
            ("Top-Korrespondenten", new KachelLayoutDto(8, 2, 4, 6)),
            ("Zu prüfen", new KachelLayoutDto(0, 8, 4, 5)),
            ("Offen und überfällig", new KachelLayoutDto(4, 8, 4, 5)),
            ("Skonto", new KachelLayoutDto(8, 8, 4, 3)),
            ("Preisänderungen", new KachelLayoutDto(0, 13, 4, 4)),
            ("Vorsteuer", new KachelLayoutDto(8, 11, 4, 2)),
            ("Ablage und Sicherung", new KachelLayoutDto(4, 13, 4, 4)),
            ("Document Intelligence", new KachelLayoutDto(8, 13, 4, 4)),
        ]);
    }
}

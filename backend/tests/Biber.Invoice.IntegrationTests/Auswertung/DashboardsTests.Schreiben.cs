using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Infrastructure.Module.Audit;
using Biber.Invoice.Infrastructure.Module.Auswertung;
using Biber.Invoice.Infrastructure.Persistenz;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.IntegrationTests.Auswertung;

public sealed partial class DashboardsTests
{
    [Fact]
    public async Task Anlegen_ohne_vorheriges_Lesen_haengt_hinter_die_Standards()
    {
        var ausgang = await DienstAsync(d => d.AnlegenAsync(Eingabe(" Kosten "), CancellationToken.None));

        var neu = ausgang.ShouldBeOfType<DashboardAusgang.Erfolg>().Dashboard.ShouldNotBeNull();
        (neu.Name, neu.Reihenfolge, neu.IstMobil, neu.Version, neu.Kacheln.Length).ShouldBe(("Kosten", 2, false, 1, 1));
        (await ListeAsync()).Select(d => d.Name)
            .ShouldBe([StandardDashboards.Ueberblick, StandardDashboards.Mobil, "Kosten"]);
    }

    [Fact]
    public async Task Anlegen_prueft_Regeln_Namen_und_Stammdaten()
    {
        await ListeAsync();
        var regeln = await DienstAsync(d => d.AnlegenAsync(
            Eingabe("Regeln", kacheln: [ZahlKachel() with { Layout = new(11, 0, 2, 2) }]), CancellationToken.None));
        var name = await DienstAsync(d => d.AnlegenAsync(Eingabe(StandardDashboards.Mobil), CancellationToken.None));
        var stammdaten = await DienstAsync(d => d.AnlegenAsync(
            Eingabe("Stammdaten", kacheln: [ZahlKachel(new() { KategorieIds = [Guid.NewGuid()] })]), CancellationToken.None));
        var ohne = await DienstAsync(d => d.AnlegenAsync(null, CancellationToken.None));

        regeln.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe(["kacheln[0].layout"]);
        name.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler["name"].ShouldBe([DashboardsDienst.NameVergeben]);
        stammdaten.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe(["kacheln[0].auswertung.filter"]);
        ohne.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe([""]);
        (await ZaehlenAsync()).ShouldBe(2);
    }

    [Fact]
    public async Task Speichern_erhoeht_die_Version_und_lehnt_alte_Versionen_ab()
    {
        var (ueberblick, _) = await StandardsAsync();
        var eingabe = new DashboardSpeichernDto("Neu benannt", false, ueberblick.Version, ueberblick.Kacheln);

        var erstes = await DienstAsync(d => d.SpeichernAsync(ueberblick.Id, eingabe, CancellationToken.None));
        var zweites = await DienstAsync(d => d.SpeichernAsync(ueberblick.Id, eingabe, CancellationToken.None));
        var fehlt = await DienstAsync(d => d.SpeichernAsync(Guid.NewGuid(), eingabe, CancellationToken.None));

        var gespeichert = erstes.ShouldBeOfType<DashboardAusgang.Erfolg>().Dashboard.ShouldNotBeNull();
        (gespeichert.Name, gespeichert.Version).ShouldBe(("Neu benannt", 2));
        zweites.ShouldBe(new DashboardAusgang.Konflikt(DashboardsDienst.Veraltet));
        fehlt.ShouldBeOfType<DashboardAusgang.NichtGefunden>();
    }

    [Fact]
    public async Task Mobil_wandert_und_laesst_sich_nicht_einfach_abwaehlen()
    {
        var (ueberblick, mobil) = await StandardsAsync();

        var setzen = await DienstAsync(d => d.SpeichernAsync(ueberblick.Id,
            new DashboardSpeichernDto(ueberblick.Name, true, ueberblick.Version, ueberblick.Kacheln), CancellationToken.None));

        setzen.ShouldBeOfType<DashboardAusgang.Erfolg>();
        // Der bisherige Halter bekommt eine neue Version: ein offener Editor darauf ist veraltet.
        (await ListeAsync()).Select(d => (d.Name, d.IstMobil, d.Version))
            .ShouldBe([(ueberblick.Name, true, 2), (mobil.Name, false, 2)]);

        var abwaehlen = await DienstAsync(d => d.SpeichernAsync(ueberblick.Id,
            new DashboardSpeichernDto(ueberblick.Name, false, 2, ueberblick.Kacheln), CancellationToken.None));
        var anlegen = await DienstAsync(d => d.AnlegenAsync(Eingabe("Unterwegs", istMobil: true), CancellationToken.None));

        abwaehlen.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe(["istMobil"]);
        anlegen.ShouldBeOfType<DashboardAusgang.Erfolg>();
        (await ListeAsync()).Where(d => d.IstMobil).Select(d => d.Name).ShouldBe(["Unterwegs"]);
    }

    [Fact]
    public async Task Loeschen_prueft_Version_und_letztes_Dashboard_und_gibt_Mobil_weiter()
    {
        var (ueberblick, mobil) = await StandardsAsync();

        var veraltet = await DienstAsync(d => d.LoeschenAsync(mobil.Id, mobil.Version + 1, CancellationToken.None));
        var geloescht = await DienstAsync(d => d.LoeschenAsync(mobil.Id, mobil.Version, CancellationToken.None));
        var rest = (await ListeAsync()).Single();
        var letztes = await DienstAsync(d => d.LoeschenAsync(rest.Id, rest.Version, CancellationToken.None));
        var fehlt = await DienstAsync(d => d.LoeschenAsync(Guid.NewGuid(), 1, CancellationToken.None));

        veraltet.ShouldBe(new DashboardAusgang.Konflikt(DashboardsDienst.Veraltet));
        geloescht.ShouldBe(new DashboardAusgang.Erfolg(null));
        (rest.Id, rest.IstMobil, rest.Version).ShouldBe((ueberblick.Id, true, 2));
        letztes.ShouldBe(new DashboardAusgang.Konflikt(DashboardsDienst.Letztes));
        fehlt.ShouldBeOfType<DashboardAusgang.NichtGefunden>();
    }

    [Fact]
    public async Task Mobil_geht_an_das_erste_verbleibende_Dashboard()
    {
        var (ueberblick, mobil) = await StandardsAsync();
        var aaa = (await DienstAsync(d => d.AnlegenAsync(Eingabe("Aaa"), CancellationToken.None)))
            .ShouldBeOfType<DashboardAusgang.Erfolg>().Dashboard.ShouldNotBeNull();
        await DienstAsync(d => d.ReihenfolgeAsync(new([aaa.Id, mobil.Id, ueberblick.Id]), CancellationToken.None));

        await DienstAsync(d => d.LoeschenAsync(mobil.Id, mobil.Version, CancellationToken.None));

        (await ListeAsync()).Select(d => (d.Name, d.IstMobil)).ShouldBe([("Aaa", true), (ueberblick.Name, false)]);
    }

    [Fact]
    public async Task Reihenfolge_setzen_und_unvollstaendige_Listen_ablehnen()
    {
        var (ueberblick, mobil) = await StandardsAsync();

        var umgedreht = await DienstAsync(d => d.ReihenfolgeAsync(new([mobil.Id, ueberblick.Id]), CancellationToken.None));
        var unvollstaendig = await DienstAsync(d => d.ReihenfolgeAsync(new([mobil.Id]), CancellationToken.None));
        var doppelt = await DienstAsync(d => d.ReihenfolgeAsync(new([mobil.Id, mobil.Id]), CancellationToken.None));
        var fremd = await DienstAsync(d => d.ReihenfolgeAsync(new([mobil.Id, Guid.NewGuid()]), CancellationToken.None));
        var ohne = await DienstAsync(d => d.ReihenfolgeAsync(null, CancellationToken.None));
        var ohneIds = await DienstAsync(d => d.ReihenfolgeAsync(new(null!), CancellationToken.None));

        umgedreht.ShouldBe(new DashboardAusgang.Erfolg(null));
        (await ListeAsync()).Select(d => (d.Name, d.Reihenfolge, d.Version))
            .ShouldBe([(mobil.Name, 0, 1), (ueberblick.Name, 1, 1)]);
        foreach (var ausgang in new[] { unvollstaendig, doppelt, fremd, ohne, ohneIds })
        {
            ausgang.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe(["ids"]);
        }
    }

    [Fact]
    public async Task Jede_Aenderung_schreibt_genau_einen_Audit_Eintrag()
    {
        var (ueberblick, mobil) = await StandardsAsync();
        var neu = (await DienstAsync(d => d.AnlegenAsync(Eingabe("Kosten"), CancellationToken.None)))
            .ShouldBeOfType<DashboardAusgang.Erfolg>().Dashboard.ShouldNotBeNull();
        await DienstAsync(d => d.SpeichernAsync(neu.Id, Eingabe("Kosten 2", version: neu.Version), CancellationToken.None));
        await DienstAsync(d => d.ReihenfolgeAsync(new([neu.Id, ueberblick.Id, mobil.Id]), CancellationToken.None));
        await DienstAsync(d => d.LoeschenAsync(neu.Id, neu.Version + 1, CancellationToken.None));

        // Das Anlegen der Standards ist keine Benutzeränderung und steht nicht im Protokoll.
        (await AuditAsync()).ShouldBe(
        [
            (AuditInterceptor.Angelegt, neu.Id.ToString(), "Kosten"),
            (AuditInterceptor.Geaendert, neu.Id.ToString(), "Kosten 2"),
            (DashboardsDienst.Umsortiert, DashboardsDienst.ReihenfolgeId, "Kosten 2, Überblick, Mobil"),
            (AuditInterceptor.Geloescht, neu.Id.ToString(), "Kosten 2"),
        ], ignoreOrder: true);
    }

    private static KachelDto ZahlKachel(AuswertungFilterDto? filter = null) =>
        new(Guid.NewGuid(), "Kosten", KachelArt.Auswertung, new(0, 0, 2, 2), new AuswertungKachelDto { Filter = filter ?? new() }, null);

    private static DashboardSpeichernDto Eingabe(string name, bool istMobil = false, int version = 1, KachelDto[]? kacheln = null) =>
        new(name, istMobil, version, kacheln ?? [ZahlKachel()]);

    private async Task<(DashboardDefinitionDto Ueberblick, DashboardDefinitionDto Mobil)> StandardsAsync()
    {
        var liste = await ListeAsync();
        return (liste[0], liste[1]);
    }

    private async Task<(string Aktion, string EntitaetId, string? NeuerWert)[]> AuditAsync()
    {
        using var scope = fabrik.ErzeugeScope();
        var eintraege = await scope.ServiceProvider.GetRequiredService<BiberDbContext>().AuditEintraege.AsNoTracking()
            .Where(a => a.Entitaet == DashboardsDienst.AuditEntitaet)
            .ToListAsync();
        return [.. eintraege.Select(a => (a.Aktion, a.EntitaetId, a.NeuerWert))];
    }
}

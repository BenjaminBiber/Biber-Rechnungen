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
    public async Task Speichern_erhoeht_die_Version_und_lehnt_alte_Versionen_ab()
    {
        var (desktop, _) = await StandardsAsync();
        var eingabe = new DashboardSpeichernDto(desktop.Version, [ZahlKachel()]);

        var erstes = await DienstAsync(d => d.SpeichernAsync(desktop.Id, eingabe, CancellationToken.None));
        var zweites = await DienstAsync(d => d.SpeichernAsync(desktop.Id, eingabe, CancellationToken.None));
        var fehlt = await DienstAsync(d => d.SpeichernAsync(Guid.NewGuid(), eingabe, CancellationToken.None));

        var gespeichert = erstes.ShouldBeOfType<DashboardAusgang.Erfolg>().Dashboard;
        (gespeichert.Id, gespeichert.IstMobil, gespeichert.Version, gespeichert.Kacheln.Length).ShouldBe((desktop.Id, false, 2, 1));
        zweites.ShouldBe(new DashboardAusgang.Konflikt(DashboardsDienst.Veraltet));
        fehlt.ShouldBeOfType<DashboardAusgang.NichtGefunden>();
    }

    [Fact]
    public async Task Speichern_des_Handy_Dashboards_laesst_die_Liste_Desktop_dann_Handy()
    {
        var (desktop, handy) = await StandardsAsync();

        var ausgang = await DienstAsync(d => d.SpeichernAsync(
            handy.Id, new DashboardSpeichernDto(handy.Version, [ZahlKachel()]), CancellationToken.None));

        ausgang.ShouldBeOfType<DashboardAusgang.Erfolg>().Dashboard.IstMobil.ShouldBeTrue();
        (await ListeAsync()).Select(d => (d.Id, d.IstMobil, d.Version, d.Kacheln.Length))
            .ShouldBe([(desktop.Id, false, 1, 15), (handy.Id, true, 2, 1)]);
    }

    [Fact]
    public async Task Speichern_prueft_Regeln_und_Stammdaten()
    {
        var (desktop, _) = await StandardsAsync();

        var regeln = await DienstAsync(d => d.SpeichernAsync(desktop.Id,
            new DashboardSpeichernDto(desktop.Version, [ZahlKachel() with { Layout = new(11, 0, 2, 2) }]), CancellationToken.None));
        var stammdaten = await DienstAsync(d => d.SpeichernAsync(desktop.Id,
            new DashboardSpeichernDto(desktop.Version, [ZahlKachel(new() { KategorieIds = [Guid.NewGuid()] })]), CancellationToken.None));
        var ohne = await DienstAsync(d => d.SpeichernAsync(desktop.Id, null, CancellationToken.None));

        regeln.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe(["kacheln[0].layout"]);
        stammdaten.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe(["kacheln[0].auswertung.filter"]);
        ohne.ShouldBeOfType<DashboardAusgang.Ungueltig>().Fehler.Keys.ShouldBe([""]);
        (await ListeAsync())[0].Version.ShouldBe(desktop.Version);
    }

    [Fact]
    public async Task Jedes_Speichern_schreibt_genau_einen_Audit_Eintrag()
    {
        var (desktop, handy) = await StandardsAsync();
        await DienstAsync(d => d.SpeichernAsync(desktop.Id, new(desktop.Version, [ZahlKachel()]), CancellationToken.None));
        await DienstAsync(d => d.SpeichernAsync(handy.Id, new(handy.Version, [ZahlKachel()]), CancellationToken.None));
        await DienstAsync(d => d.SpeichernAsync(handy.Id, new(handy.Version, [ZahlKachel()]), CancellationToken.None));

        // Das Anlegen der Standards ist keine Benutzeränderung und steht nicht im Protokoll; der veraltete Aufruf auch nicht.
        (await AuditAsync()).ShouldBe(
        [
            (AuditInterceptor.Geaendert, desktop.Id.ToString(), DashboardsDienst.Desktop),
            (AuditInterceptor.Geaendert, handy.Id.ToString(), DashboardsDienst.Handy),
        ], ignoreOrder: true);
    }

    private static KachelDto ZahlKachel(AuswertungFilterDto? filter = null) =>
        new(Guid.NewGuid(), "Kosten", KachelArt.Auswertung, new(0, 0, 2, 2), new AuswertungKachelDto { Filter = filter ?? new() }, null);

    private async Task<(DashboardDefinitionDto Desktop, DashboardDefinitionDto Handy)> StandardsAsync()
    {
        var liste = await ListeAsync();
        liste.Length.ShouldBe(2);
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

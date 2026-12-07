using Biber.Invoice.Contracts;
using Biber.Invoice.Contracts.Dienste;
using Biber.Invoice.Contracts.Dto.Auswertung;
using Biber.Invoice.Domain.Module;
using Biber.Invoice.Infrastructure.Module.Auswertung;

namespace Biber.Invoice.Api.Module.Auswertung;

/// <summary>
/// <c>/api/dashboards</c>: das Desktop- und das Handy-Dashboard. Lesen für alle Angemeldeten, Speichern nur für Admins.
/// </summary>
public sealed class DashboardEndpunkte : IEndpunktModul
{
    public void Zuordnen(IEndpointRouteBuilder app)
    {
        app.MapGet(ApiRouten.Dashboards.Liste, ListeAsync).RequireAuthorization(Richtlinien.Lesen);
        app.MapPut(ApiRouten.Dashboards.Einzeln, SpeichernAsync).RequireAuthorization(Richtlinien.Admin);
        app.MapGet(ApiRouten.Dashboards.KachelDaten, KachelDatenAsync).RequireAuthorization(Richtlinien.Lesen);
    }

    private static async Task<IResult> ListeAsync(DashboardsDienst dienst, CancellationToken ct) =>
        TypedResults.Ok(await dienst.ListeAsync(ct));

    // Body nullbar: ein JSON-null soll als 400 aus den Regeln kommen, nicht als Bindungsfehler.
    private static async Task<IResult> SpeichernAsync(
        Guid id, DashboardSpeichernDto? dashboard, DashboardsDienst dienst, CancellationToken ct) =>
        Antwort(await dienst.SpeichernAsync(id, dashboard, ct));

    /// <summary>
    /// Wie <c>POST /api/auswertung/abfrage</c> mit der gespeicherten Kachel. <c>stichtag</c> ist der Bezugszeitpunkt der
    /// Zeitraumwahl (geht vor <c>jahr</c>, höchstens heute). Fehlerschlüssel <c>zeitraum</c>, <c>jahr</c>.
    /// </summary>
    private static async Task<IResult> KachelDatenAsync(
        Guid id,
        Guid kachelId,
        DashboardsDienst dienst,
        IAuswertungsAbfrage abfrage,
        CancellationToken ct,
        string? zeitraum = null,
        int? jahr = null,
        DateOnly? stichtag = null)
    {
        var fehler = new Dictionary<string, string[]>();
        // Namensvergleich statt Enum.TryParse: TryParse nähme auch Zahlen wie "1".
        var name = zeitraum is null
            ? nameof(DashboardZeitraum.Monat)
            : Enum.GetNames<DashboardZeitraum>().FirstOrDefault(n => string.Equals(n, zeitraum, StringComparison.OrdinalIgnoreCase));
        if (name is null)
        {
            fehler["zeitraum"] = [$"Erlaubt sind {string.Join(", ", Enum.GetNames<DashboardZeitraum>())}."];
        }

        if (jahr is < 1900 or > 9998)
        {
            fehler["jahr"] = ["Das Jahr liegt außerhalb des gültigen Bereichs."];
        }

        if (fehler.Count > 0)
        {
            return TypedResults.ValidationProblem(fehler);
        }

        var kachel = await dienst.AuswertungKachelAsync(id, kachelId, ct);
        if (kachel is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Kachel nicht gefunden");
        }

        return TypedResults.Ok(await abfrage.AbfragenAsync(
            new AuswertungAbfrageDto { Kachel = kachel, Zeitraum = Enum.Parse<DashboardZeitraum>(name!), Jahr = jahr, Stichtag = stichtag }, ct));
    }

    private static IResult Antwort(DashboardAusgang ausgang) => ausgang switch
    {
        DashboardAusgang.Erfolg e => TypedResults.Ok(e.Dashboard),
        DashboardAusgang.Ungueltig u => TypedResults.ValidationProblem(u.Fehler),
        DashboardAusgang.Konflikt k => TypedResults.Problem(statusCode: StatusCodes.Status409Conflict, title: "Konflikt", detail: k.Meldung),
        DashboardAusgang.NichtGefunden => TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Dashboard nicht gefunden"),
        _ => throw new ArgumentOutOfRangeException(nameof(ausgang)),
    };
}

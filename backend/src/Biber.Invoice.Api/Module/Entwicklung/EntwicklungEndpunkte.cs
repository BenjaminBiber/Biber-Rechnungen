using Biber.Invoice.Contracts;
using Biber.Invoice.Domain.Module;
using Biber.Invoice.Infrastructure.Module.Entwicklung;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;

namespace Biber.Invoice.Api.Module.Entwicklung;

/// <summary>
/// <c>POST /api/entwicklung/alles-loeschen</c> (Admin): setzt die Entwicklungsversion komplett zurück und meldet ab.
/// Nur in der Umgebung <c>Development</c> zugeordnet; sonst antwortet der Pfad mit 404.
/// </summary>
public sealed class EntwicklungEndpunkte : IEndpunktModul
{
    public void Zuordnen(IEndpointRouteBuilder app)
    {
        if (!app.ServiceProvider.GetRequiredService<IHostEnvironment>().IsDevelopment())
        {
            return;
        }

        app.MapPost(ApiRouten.Entwicklung.AllesLoeschen, AllesLoeschenAsync).RequireAuthorization(Richtlinien.Admin);
    }

    private static async Task<IResult> AllesLoeschenAsync(HttpContext http, AllesLoeschenDienst dienst, CancellationToken ct)
    {
        await dienst.AllesLoeschenAsync(ct);

        // Den Benutzer gibt es nicht mehr; das Cookie wäre nur noch Ballast.
        await http.SignOutAsync(IdentityConstants.ApplicationScheme);
        return TypedResults.NoContent();
    }
}

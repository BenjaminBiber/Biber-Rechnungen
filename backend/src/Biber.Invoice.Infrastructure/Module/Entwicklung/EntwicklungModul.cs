using Biber.Invoice.Domain.Module;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.Infrastructure.Module.Entwicklung;

/// <summary>Werkzeuge der Entwicklungsversion; der Endpunkt dazu existiert nur in der Umgebung <c>Development</c>.</summary>
public sealed class EntwicklungModul : IDienstModul
{
    public void Registrieren(IServiceCollection dienste, IConfiguration konfiguration) =>
        dienste.AddScoped<AllesLoeschenDienst>();
}

using Biber.Invoice.Domain.Module;
using Biber.Invoice.Domain.Pipeline;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Biber.Invoice.Infrastructure.Module.Zusammenfuehren;

/// <summary>Macht aus E-Rechnung (XML) und PDF derselben Mail einen Beleg.</summary>
public sealed class ZusammenfuehrenModul : IDienstModul
{
    public void Registrieren(IServiceCollection dienste, IConfiguration konfiguration)
    {
        dienste.AddScoped<FassungsZusammenfuehrer>();
        dienste.AddScoped<IPipelineSchritt, ZusammenfuehrenSchritt>();
        dienste.AddScoped<IPipelineSchritt, ZusammenfuehrenNachAuslesenSchritt>();
    }
}

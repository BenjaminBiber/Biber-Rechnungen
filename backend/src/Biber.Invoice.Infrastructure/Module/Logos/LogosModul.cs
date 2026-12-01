using Biber.Invoice.Domain.Module;
using Biber.Invoice.Domain.Pipeline;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Biber.Invoice.Infrastructure.Module.Logos;

/// <summary>
/// Registriert Logo-Dienst, Favicon-Abruf, den nächtlichen Favicon-Job und den sofortigen Abruf, sobald ein
/// Korrespondent eine neue Domain bekommt.
/// </summary>
public sealed class LogosModul : IDienstModul
{
    public void Registrieren(IServiceCollection dienste, IConfiguration konfiguration)
    {
        dienste.AddSingleton<IFaviconAbruf>(sp => new FaviconAbruf(sp.GetService<ILogger<FaviconAbruf>>()));
        dienste.AddScoped<ILogoDienst, LogoDienst>();
        dienste.AddScoped<IWiederkehrenderJob, FaviconJob>();
        dienste.AddScoped<FaviconAbrufJob>();
        dienste.AddSingleton<IFaviconPlaner, HangfireFaviconPlaner>();
        dienste.AddScoped<IInterceptor, FaviconInterceptor>();
    }
}

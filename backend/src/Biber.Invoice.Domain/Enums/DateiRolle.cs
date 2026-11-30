namespace Biber.Invoice.Domain.Enums;

public enum DateiRolle
{
    Original,
    EingebettetesXml,
    Visualisierung,
    Vorschau,

    /// <summary>Rohantwort von Document Intelligence (gzip, abgeleitet; Einsicht in die Erkennung).</summary>
    DiAnalyse,
}

namespace Biber.Invoice.Domain.Enums;

public enum DateiRolle
{
    Original,
    EingebettetesXml,
    Visualisierung,
    Vorschau,

    /// <summary>Rohantwort von Document Intelligence (gzip, abgeleitet; Einsicht in die Erkennung).</summary>
    DiAnalyse,

    /// <summary>PDF derselben Rechnung aus derselben Mail; das Original des Belegs ist die E-Rechnung (XML).</summary>
    PdfFassung,
}

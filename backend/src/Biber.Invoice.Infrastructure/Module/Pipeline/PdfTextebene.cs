using Microsoft.Extensions.Logging;
using UglyToad.PdfPig;

namespace Biber.Invoice.Infrastructure.Module.Pipeline;

internal static class PdfTextebene
{
    /// <summary>Text der ersten <paramref name="seiten"/> Seiten; <c>null</c> bei Scans ohne Textebene oder unlesbarem PDF.</summary>
    public static string? Lesen(string pfad, ILogger log, int seiten = int.MaxValue)
    {
        try
        {
            using var dokument = PdfDocument.Open(pfad);
            var woerter = dokument.GetPages().Take(seiten).SelectMany(seite => seite.GetWords()).Select(wort => wort.Text);
            var text = string.Join(' ', woerter);
            return text.Count(char.IsLetter) >= 20 ? text : null;
        }
        catch (Exception ex)
        {
            // PdfPig wirft bei beschädigten Dateien verschiedene Ausnahmetypen; dann entscheidet der Inhalt nach dem Auslesen.
            log.LogDebug(ex, "Textebene von {Pfad} nicht lesbar", pfad);
            return null;
        }
    }
}

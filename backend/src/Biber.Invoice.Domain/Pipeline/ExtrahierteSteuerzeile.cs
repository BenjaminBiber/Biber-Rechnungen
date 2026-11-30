namespace Biber.Invoice.Domain.Pipeline;

/// <param name="Satz">Steuersatz in Prozent, z. B. 19.</param>
/// <param name="Netto">
/// <c>null</c>, wenn die Extraktion zur Zeile nur Satz und Steuer geliefert hat (Document Intelligence lässt
/// <c>NetAmount</c> in <c>TaxDetails</c> mitunter weg); die Übernahme ergänzt es dann aus dem Netto des Belegs.
/// </param>
public sealed record ExtrahierteSteuerzeile(decimal Satz, decimal? Netto, decimal Steuer);

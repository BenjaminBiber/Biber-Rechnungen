namespace Biber.Invoice.Domain.Pipeline;

/// <summary>
/// „Erneut auslesen“: verarbeitet einen bereits abgelegten Beleg ab der Formaterkennung neu. Ist sein Import vor der
/// Ablage gescheitert, wird dieser neu eingeplant.
/// </summary>
public interface IVerarbeitungsStarter
{
    Task ErneutVerarbeitenAsync(Guid belegId, CancellationToken ct);
}

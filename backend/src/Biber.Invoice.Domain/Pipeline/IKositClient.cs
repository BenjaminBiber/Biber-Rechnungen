namespace Biber.Invoice.Domain.Pipeline;

/// <summary>Zugriff auf den KoSIT-Sidecar: Validierung, HTML-Visualisierung und Begriffe von E-Rechnungen.</summary>
public interface IKositClient
{
    /// <exception cref="KositNichtErreichbarException">Verbindungsfehler, Timeout oder 5xx.</exception>
    Task<KositErgebnis> ValidierenAsync(byte[] xml, CancellationToken ct);

    /// <exception cref="KositNichtErreichbarException">Verbindungsfehler, Timeout oder 5xx.</exception>
    Task<string> VisualisierenAsync(byte[] xml, CancellationToken ct);

    /// <summary>Begriffe (BT/BG) der Rechnung mit exaktem Quellpfad aus dem semantischen Modell der KoSIT-Visualisierung.</summary>
    /// <returns><c>null</c>, wenn der Sidecar die Rechnung nicht darstellen kann (422, 413, 400).</returns>
    /// <exception cref="KositNichtErreichbarException">Verbindungsfehler, Timeout, 5xx oder unlesbare Antwort.</exception>
    Task<IReadOnlyList<KositBegriff>?> BegriffeAsync(byte[] xml, CancellationToken ct);
}

/// <summary>
/// Ein Begriff aus EN 16931 (<c>BT-1</c>, <c>BG-4</c>) mit deutscher Bezeichnung (leer, wenn die Visualisierung keine
/// hat) und Quellpfad im Format von <c>xr:src</c>.
/// </summary>
public sealed record KositBegriff(string Id, string Bezeichnung, string Pfad);

/// <summary>Der KoSIT-Sidecar ist vorübergehend nicht erreichbar; der Schritt wird später wiederholt.</summary>
public sealed class KositNichtErreichbarException(string message, Exception? innerException = null)
    : Exception(message, innerException);

namespace Biber.Invoice.Domain.Entitaeten;

/// <summary>
/// Eines der beiden Dashboards: Desktop (<see cref="IstMobil"/> <c>false</c>) oder Handy (<c>true</c>).
/// <see cref="Definition"/> ist jsonb <c>{ "schema": 1, "kacheln": [...] }</c> (Form: <c>DashboardDefinition</c> in
/// der Infrastruktur). <see cref="Version"/> ist das Concurrency-Token; wer ändert, erhöht es.
/// </summary>
public class Dashboard
{
    public Guid Id { get; set; }

    /// <summary>Eindeutig (Unique-Index): höchstens ein Desktop- und ein Handy-Dashboard.</summary>
    public bool IstMobil { get; set; }

    public int Version { get; set; }

    public string Definition { get; set; } = """{"schema":1,"kacheln":[]}""";

    public DateTimeOffset GeaendertAm { get; set; }
}

namespace Biber.Invoice.Domain.Entitaeten;

/// <summary>
/// Benanntes Dashboard. <see cref="Definition"/> ist jsonb <c>{ "schema": 1, "kacheln": [...] }</c>
/// (Form: <c>DashboardDefinition</c> in der Infrastruktur). <see cref="Version"/> ist das Concurrency-Token; wer
/// ändert, erhöht es.
/// </summary>
public class Dashboard
{
    public Guid Id { get; set; }

    public string Name { get; set; } = "";

    public int Reihenfolge { get; set; }

    /// <summary>Genau ein Dashboard ist mobil (Partial-Unique-Index); der Dienst hält das ein.</summary>
    public bool IstMobil { get; set; }

    public int Version { get; set; }

    public string Definition { get; set; } = """{"schema":1,"kacheln":[]}""";

    public DateTimeOffset GeaendertAm { get; set; }
}

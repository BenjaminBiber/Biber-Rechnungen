using Biber.Invoice.Domain.Entitaeten;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Biber.Invoice.Infrastructure.Persistenz.Konfiguration;

public sealed class DashboardKonfiguration : IEntityTypeConfiguration<Dashboard>
{
    /// <summary>Indexname in Kleinbuchstaben, damit <c>SnakeCase</c> ihn unverändert lässt.</summary>
    public const string MobilIndex = "ix_dashboard_ist_mobil";

    public void Configure(EntityTypeBuilder<Dashboard> builder)
    {
        builder.HasKey(d => d.Id);
        builder.Property(d => d.Definition).HasColumnType("jsonb");
        builder.Property(d => d.Version).IsConcurrencyToken();

        // Genau ein Desktop- und ein Handy-Dashboard.
        builder.HasIndex(d => d.IstMobil).IsUnique().HasDatabaseName(MobilIndex);
    }
}

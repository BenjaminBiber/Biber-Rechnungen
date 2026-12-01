using Biber.Invoice.Domain.Entitaeten;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Biber.Invoice.Infrastructure.Persistenz.Konfiguration;

public sealed class DashboardKonfiguration : IEntityTypeConfiguration<Dashboard>
{
    /// <summary>Indexnamen in Kleinbuchstaben, damit <c>SnakeCase</c> sie unverändert lässt.</summary>
    public const string NameIndex = "ix_dashboard_name";
    public const string MobilIndex = "ix_dashboard_ist_mobil";

    public void Configure(EntityTypeBuilder<Dashboard> builder)
    {
        builder.HasKey(d => d.Id);
        builder.Property(d => d.Name).HasMaxLength(100);
        builder.Property(d => d.Definition).HasColumnType("jsonb");
        builder.Property(d => d.Version).IsConcurrencyToken();
        builder.HasIndex(d => d.Name).IsUnique().HasDatabaseName(NameIndex);
        builder.HasIndex(d => d.IstMobil).IsUnique().HasFilter("ist_mobil").HasDatabaseName(MobilIndex);
    }
}

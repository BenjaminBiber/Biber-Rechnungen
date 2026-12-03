using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Biber.Invoice.Infrastructure.Persistenz.Migrationen;

/// <summary>
/// Genau zwei Dashboards: Desktop und Handy. Behält das mobile Dashboard und vom Rest das erste nach (Reihenfolge, Name)
/// als Desktop; alle übrigen werden gelöscht. Danach entfallen Name und Reihenfolge, <c>ist_mobil</c> wird eindeutig.
/// </summary>
public partial class ZweiDashboards : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Gibt es kein Desktop-Dashboard, liefert die Unterabfrage NULL und es wird nichts gelöscht.
        migrationBuilder.Sql(
            """
            DELETE FROM dashboard
            WHERE NOT ist_mobil
              AND id <> (SELECT id FROM dashboard WHERE NOT ist_mobil ORDER BY reihenfolge, name, id LIMIT 1);
            """);

        migrationBuilder.DropIndex(
            name: "ix_dashboard_ist_mobil",
            table: "dashboard");

        migrationBuilder.DropIndex(
            name: "ix_dashboard_name",
            table: "dashboard");

        migrationBuilder.DropColumn(
            name: "name",
            table: "dashboard");

        migrationBuilder.DropColumn(
            name: "reihenfolge",
            table: "dashboard");

        migrationBuilder.CreateIndex(
            name: "ix_dashboard_ist_mobil",
            table: "dashboard",
            column: "ist_mobil",
            unique: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_dashboard_ist_mobil",
            table: "dashboard");

        migrationBuilder.AddColumn<string>(
            name: "name",
            table: "dashboard",
            type: "character varying(100)",
            maxLength: 100,
            nullable: false,
            defaultValue: "");

        migrationBuilder.AddColumn<int>(
            name: "reihenfolge",
            table: "dashboard",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        // Höchstens ein Desktop- und ein Handy-Dashboard: die Namen der Standards sind eindeutig.
        migrationBuilder.Sql(
            """
            UPDATE dashboard
            SET name = CASE WHEN ist_mobil THEN 'Mobil' ELSE 'Überblick' END,
                reihenfolge = CASE WHEN ist_mobil THEN 1 ELSE 0 END;
            """);

        migrationBuilder.CreateIndex(
            name: "ix_dashboard_ist_mobil",
            table: "dashboard",
            column: "ist_mobil",
            unique: true,
            filter: "ist_mobil");

        migrationBuilder.CreateIndex(
            name: "ix_dashboard_name",
            table: "dashboard",
            column: "name",
            unique: true);
    }
}

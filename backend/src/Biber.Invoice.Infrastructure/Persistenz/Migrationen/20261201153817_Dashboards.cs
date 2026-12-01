using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Biber.Invoice.Infrastructure.Persistenz.Migrationen;

/// <inheritdoc />
public partial class Dashboards : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "dashboard",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                reihenfolge = table.Column<int>(type: "integer", nullable: false),
                ist_mobil = table.Column<bool>(type: "boolean", nullable: false),
                version = table.Column<int>(type: "integer", nullable: false),
                definition = table.Column<string>(type: "jsonb", nullable: false),
                geaendert_am = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_dashboard", x => x.id);
            });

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

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "dashboard");
    }
}

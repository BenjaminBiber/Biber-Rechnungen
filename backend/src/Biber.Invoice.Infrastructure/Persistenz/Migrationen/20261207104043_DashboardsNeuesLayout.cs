using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Biber.Invoice.Infrastructure.Persistenz.Migrationen;

/// <summary>
/// „Dashboard – neue Version“: Gespeicherte Dashboards bekommen einmalig das neue Standard-Layout. Die Migration löscht
/// beide Dashboards; <c>DashboardsDienst</c> legt sie beim nächsten Lesen aus <c>StandardDashboards</c> neu an (Version 1,
/// neue IDs). Eigene Anpassungen gehen dabei verloren – so entschieden. Als Migration greift das genau einmal je
/// Datenbank; spätere Anpassungen der Admins bleiben unberührt. Kein Audit, wie beim ersten Anlegen der Standards.
/// </summary>
public partial class DashboardsNeuesLayout : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("DELETE FROM dashboard;");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Der alte Stand lässt sich nicht wiederherstellen; die Standards entstehen ohnehin beim nächsten Lesen.
    }
}

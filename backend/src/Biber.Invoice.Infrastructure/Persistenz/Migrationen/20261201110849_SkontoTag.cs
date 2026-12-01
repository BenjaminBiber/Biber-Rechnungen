using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Biber.Invoice.Infrastructure.Persistenz.Migrationen
{
    /// <inheritdoc />
    public partial class SkontoTag : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "ist_skonto_tag",
                table: "tag",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.UpdateData(
                table: "tag",
                keyColumn: "id",
                keyValue: new Guid("b0000000-0000-0000-0000-000000000001"),
                column: "ist_skonto_tag",
                value: false);

            migrationBuilder.UpdateData(
                table: "tag",
                keyColumn: "id",
                keyValue: new Guid("b0000000-0000-0000-0000-000000000002"),
                column: "ist_skonto_tag",
                value: false);

            // Ein vorhandener einfacher Tag „Skonto“ wird übernommen. Inbox-, Zahlungs- und Lastschrift-Tags nicht: Sie
            // würden Rechnungen mit Skonto als bezahlt bzw. eingegangen markieren. Ist der Name dadurch belegt, bekommt der
            // neue Tag einen Zusatz. Danach tragen alle Rechnungen mit Skonto-Angabe den Tag.
            migrationBuilder.Sql(
                """
                UPDATE tag SET ist_skonto_tag = true
                WHERE id = (SELECT id FROM tag
                            WHERE lower(name) = 'skonto' AND NOT ist_system
                              AND NOT ist_inbox AND NOT ist_zahlungs_tag AND NOT ist_lastschrift_tag
                            ORDER BY id LIMIT 1);

                INSERT INTO tag (id, name, farbe, ist_inbox, ist_zahlungs_tag, ist_system, ist_lastschrift_tag, ist_skonto_tag,
                    matching_algorithmus, matching_muster, matching_gross_klein)
                SELECT gen_random_uuid(),
                    CASE WHEN EXISTS (SELECT 1 FROM tag WHERE lower(name) = 'skonto') THEN 'Skonto (automatisch)' ELSE 'Skonto' END,
                    'gruen', false, false, false, false, true, 'Keiner', NULL, false
                WHERE NOT EXISTS (SELECT 1 FROM tag WHERE ist_skonto_tag);

                INSERT INTO beleg_tag (beleg_id, tag_id, gesetzt_am)
                SELECT b.id, t.id, now()
                FROM beleg b CROSS JOIN tag t
                WHERE t.ist_skonto_tag
                  AND b.geloescht_am IS NULL
                  AND b.skonto_prozent IS NOT NULL
                  AND NOT EXISTS (SELECT 1 FROM beleg_tag bt WHERE bt.beleg_id = b.id AND bt.tag_id = t.id);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ist_skonto_tag",
                table: "tag");
        }
    }
}

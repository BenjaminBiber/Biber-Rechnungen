using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Biber.Invoice.Infrastructure.Persistenz.Migrationen
{
    /// <inheritdoc />
    public partial class Lastschrift : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "ist_lastschrift_tag",
                table: "tag",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.UpdateData(
                table: "tag",
                keyColumn: "id",
                keyValue: new Guid("b0000000-0000-0000-0000-000000000001"),
                column: "ist_lastschrift_tag",
                value: false);

            migrationBuilder.UpdateData(
                table: "tag",
                keyColumn: "id",
                keyValue: new Guid("b0000000-0000-0000-0000-000000000002"),
                column: "ist_lastschrift_tag",
                value: false);

            // Muster als Literal, nicht über LastschriftMuster.Standard: Eine Migration darf sich nachträglich nicht
            // ändern. MigrationTests prüft, dass beide übereinstimmen.
            migrationBuilder.Sql(
                """
                UPDATE tag SET ist_lastschrift_tag = true, ist_zahlungs_tag = false, ist_inbox = false
                WHERE id = (SELECT id FROM tag WHERE lower(name) = 'lastschrift' AND NOT ist_system ORDER BY id LIMIT 1);

                INSERT INTO tag (id, name, farbe, ist_inbox, ist_zahlungs_tag, ist_system, ist_lastschrift_tag,
                    matching_algorithmus, matching_muster, matching_gross_klein)
                SELECT gen_random_uuid(), 'Lastschrift', 'lila', false, false, false, true, 'Regex',
                    'per (sepa-)?lastschrift|lastschrifteinzug|lastschriftverfahren|mandatsreferenz|wird (?:.|\n){0,40}(abgebucht|eingezogen)',
                    false
                WHERE NOT EXISTS (SELECT 1 FROM tag WHERE ist_lastschrift_tag);

                INSERT INTO beleg_tag (beleg_id, tag_id, gesetzt_am)
                SELECT b.id, t.id, now()
                FROM beleg b CROSS JOIN tag t
                WHERE t.ist_lastschrift_tag
                  AND b.geloescht_am IS NULL
                  AND b.volltext ~* 'per (sepa-)?lastschrift|lastschrifteinzug|lastschriftverfahren|mandatsreferenz|wird (?:.|\n){0,40}(abgebucht|eingezogen)'
                  AND NOT EXISTS (SELECT 1 FROM beleg_tag bt WHERE bt.beleg_id = b.id AND bt.tag_id = t.id);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ist_lastschrift_tag",
                table: "tag");
        }
    }
}

using System.Runtime.CompilerServices;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Regeln;
using Biber.Invoice.Infrastructure.Module.ERechnung;
using Biber.Invoice.Infrastructure.Module.Formaterkennung;
using UglyToad.PdfPig;

namespace Biber.Invoice.UnitTests.Regeln;

public sealed class FassungsVergleichTests
{
    private const string Text = "Rechnung Nr. RE 2026/17 Schrauben 10 Stk 1.234,50 Versand 5,00 Montage 5,00 Netto 1.244,50 USt 236,46 Gesamt 1.480,96 €";

    [Fact]
    public void Gleiche_Nummer_Summen_und_Positionen_sind_dieselbe_Rechnung() =>
        FassungsVergleich.Gleich(Rechnung(), Text).ShouldBeTrue();

    [Theory]
    [InlineData("RE 2026/17", "RE 2026/171")] // andere Nummer
    [InlineData("1.480,96", "1.480,97")] // anderes Brutto
    [InlineData("1.480,96", "11.480,96")] // Betrag nur als Teil eines größeren
    [InlineData("Netto 1.244,50", "")] // Netto fehlt
    [InlineData("1.234,50", "1.234,00")] // andere Position
    [InlineData("Montage 5,00", "")] // eine von zwei gleich hohen Positionen fehlt
    public void Jede_Abweichung_ergibt_zwei_Belege(string alt, string neu) =>
        FassungsVergleich.Gleich(Rechnung(), Text.Replace(alt, neu)).ShouldBeFalse();

    [Fact]
    public void Ohne_Text_oder_Positionen_wird_nicht_zusammengefuehrt()
    {
        FassungsVergleich.Gleich(Rechnung(), null).ShouldBeFalse();
        var ohne = Rechnung();
        ohne.Positionen.Clear();
        FassungsVergleich.Gleich(ohne, Text).ShouldBeFalse();
    }

    [Theory]
    [InlineData("1,234.50", "1,244.50", "1,480.96")]
    [InlineData("1234,50", "1244,50", "1480,96")]
    [InlineData("1 234,50", "1 244,50", "1 480,96")]
    public void Andere_Schreibweisen_der_Betraege_zaehlen(string position, string netto, string brutto) =>
        FassungsVergleich.Gleich(
            Rechnung(),
            Text.Replace("1.234,50", position).Replace("1.244,50", netto).Replace("1.480,96", brutto)).ShouldBeTrue();

    [Fact]
    public void Positionen_duerfen_auf_dem_PDF_brutto_stehen() =>
        FassungsVergleich.Gleich(
            Rechnung(), "RE-2026-17 Schrauben 1.469,06 Versand 5,95 Montage 5,95 Netto 1.244,50 Gesamt 1.480,96").ShouldBeTrue();

    public static TheoryData<string> ZugferdBeispiele() =>
        new(Directory.GetFiles(Ordner(), "*ZUGFeRD*.pdf").Select(p => Path.GetFileName(p)));

    /// <summary>Echte Layouts: das eingebettete XML gegen den Text des eigenen PDFs; nur Beispiel 28 weicht absichtlich ab.</summary>
    [Theory]
    [MemberData(nameof(ZugferdBeispiele))]
    public void Beispielrechnungen_passen_zu_ihrem_XML(string datei)
    {
        var inhalt = File.ReadAllBytes(Path.Combine(Ordner(), datei));
        var e = new ERechnungParser().Parsen(new FormatErkenner().Erkennen(new MemoryStream(inhalt), datei).ERechnungXml!);
        var beleg = new Beleg
        {
            Rechnungsnummer = e.Rechnungsnummer,
            Netto = e.Netto,
            Brutto = e.Brutto,
            Positionen = [.. e.Positionen.Select(p => new Position { Gesamt = p.Gesamt, Steuersatz = p.Steuersatz })],
        };
        using var pdf = PdfDocument.Open(inhalt);
        var text = string.Join(' ', pdf.GetPages().SelectMany(s => s.GetWords()).Select(w => w.Text));

        FassungsVergleich.Gleich(beleg, text).ShouldBe(!datei.StartsWith("28_", StringComparison.Ordinal));
    }

    private static string Ordner([CallerFilePath] string quelle = "") =>
        Path.GetFullPath(Path.Combine(Path.GetDirectoryName(quelle)!, "../../../../Beispiel-Rechnungen"));

    private static Beleg Rechnung() => new()
    {
        Rechnungsnummer = "RE-2026-17",
        Netto = 1244.50m,
        Brutto = 1480.96m,
        ExtraktionsQuelle = ExtraktionsQuelle.XRechnung,
        Positionen =
        [
            new Position { Gesamt = 1234.50m, Steuersatz = 19 },
            new Position { Gesamt = 5m, Steuersatz = 19 },
            new Position { Gesamt = 5m, Steuersatz = 19 },
            new Position { Gesamt = 0m, Steuersatz = 19 },
        ],
    };
}

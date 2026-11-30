using System.ClientModel.Primitives;
using System.Globalization;
using System.Text.RegularExpressions;
using Azure;
using Biber.Invoice.Domain.Entitaeten;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Domain.Regeln;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using AzureDi = Azure.AI.DocumentIntelligence;

namespace Biber.Invoice.Infrastructure.Module.DocumentIntelligence;

/// <summary>
/// Azure Document Intelligence mit Modell <c>prebuilt-invoice</c>. Wiederholungen übernimmt die Pipeline
/// (Backoff im Orchestrator); der Client selbst wiederholt nicht, sondern meldet vorübergehende Fehler als
/// <see cref="DiVoruebergehendNichtVerfuegbarException"/>.
/// </summary>
public sealed partial class DocumentIntelligenceClient : IDocumentIntelligenceClient
{
    public const string Modell = "prebuilt-invoice";

    /// <summary>Felder, deren Konfidenz gemittelt wird; fehlende Felder zählen als 0.</summary>
    private static readonly string[] KonfidenzFelder = ["InvoiceId", "InvoiceDate", "InvoiceTotal", "VendorName"];

    /// <summary>Rundungsspielraum, mit dem ein Gesamtrabatt die Beträge erklären muss.</summary>
    private const decimal RabattToleranz = 0.02m;

    private readonly AzureDi.DocumentIntelligenceClient? _client;
    private readonly AzureDi.DocumentIntelligenceAdministrationClient? _verwaltung;
    private readonly TimeSpan _timeout;
    private readonly ILogger<DocumentIntelligenceClient> _log;

    public DocumentIntelligenceClient(IOptions<DocumentIntelligenceOptionen> optionen, ILogger<DocumentIntelligenceClient> log)
    {
        _log = log;
        var o = optionen.Value;
        _timeout = TimeSpan.FromSeconds(Math.Max(o.TimeoutSekunden, 1));
        if (string.IsNullOrWhiteSpace(o.Endpunkt) || string.IsNullOrWhiteSpace(o.Schluessel))
        {
            return;
        }

        var clientOptionen = new AzureDi.DocumentIntelligenceClientOptions();
        clientOptionen.Retry.MaxRetries = 0;
        clientOptionen.Retry.NetworkTimeout = _timeout;
        var endpunkt = new Uri(o.Endpunkt);
        var schluessel = new AzureKeyCredential(o.Schluessel);
        _client = new AzureDi.DocumentIntelligenceClient(endpunkt, schluessel, clientOptionen);
        _verwaltung = new AzureDi.DocumentIntelligenceAdministrationClient(endpunkt, schluessel, clientOptionen);
    }

    public bool IstKonfiguriert => _client is not null;

    public async Task<DiAuslesung> AnalysierenAsync(Stream datei, CancellationToken ct)
    {
        var client = _client ?? throw new InvalidOperationException("Document Intelligence ist nicht konfiguriert.");
        var inhalt = await BinaryData.FromStreamAsync(datei, ct);
        using var zeitlimit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        zeitlimit.CancelAfter(_timeout);

        AzureDi.AnalyzeResult ergebnis;
        try
        {
            var operation = await client.AnalyzeDocumentAsync(WaitUntil.Completed, Modell, inhalt, zeitlimit.Token);
            ergebnis = operation.Value;
        }
        catch (Exception ex) when (IstVoruebergehend(ex, ct))
        {
            _log.LogWarning("Document Intelligence nicht erreichbar: {Fehler}", Beschreiben(ex));
            throw new DiVoruebergehendNichtVerfuegbarException($"Document Intelligence nicht erreichbar ({Beschreiben(ex)}).", ex);
        }

        return new DiAuslesung(Abbilden(ergebnis), ModelReaderWriter.Write(ergebnis).ToArray());
    }

    public async Task<bool> VerbindungTestenAsync(CancellationToken ct)
    {
        if (_verwaltung is null)
        {
            return false;
        }

        using var zeitlimit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        zeitlimit.CancelAfter(_timeout);
        try
        {
            using var antwort = await _verwaltung.GetModelAsync(Modell, new RequestContext { CancellationToken = zeitlimit.Token });
            return !antwort.IsError;
        }
        catch (Exception ex) when (ex is RequestFailedException || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            _log.LogWarning("Verbindungstest zu Document Intelligence fehlgeschlagen: {Fehler}", Beschreiben(ex));
            return false;
        }
    }

    /// <summary>Bildet die Antwort von <c>prebuilt-invoice</c> auf ein <see cref="ExtraktionsErgebnis"/> ab.</summary>
    public static ExtraktionsErgebnis Abbilden(AzureDi.AnalyzeResult ergebnis)
    {
        IReadOnlyDictionary<string, AzureDi.DocumentField>? felder = ergebnis.Documents.FirstOrDefault()?.Fields;

        var konfidenz = KonfidenzFelder.Average(name => (decimal)(Feld(felder, name)?.Confidence ?? 0f));
        var positionen = Positionen(Feld(felder, "Items"), ergebnis.Content ?? "", PositionsSpalten.Aus(ergebnis.Tables));
        var steuer = Betrag(Feld(felder, "TotalTax"));
        var brutto = Betrag(Feld(felder, "InvoiceTotal"));
        var (netto, rabatt) = NettoUndRabatt(
            Betrag(Feld(felder, "SubTotal")), Betrag(Feld(felder, "TotalDiscount")), steuer, brutto, positionen, ergebnis.Content);

        return new ExtraktionsErgebnis
        {
            Quelle = ExtraktionsQuelle.DocumentIntelligence,
            Belegart = Belegart.Rechnung,
            Rechnungsnummer = Text(Feld(felder, "InvoiceId")),
            Rechnungsdatum = Datum(Feld(felder, "InvoiceDate")),
            Faelligkeitsdatum = Datum(Feld(felder, "DueDate")),
            Leistungsdatum = Datum(Feld(felder, "ServiceDate")),
            LeistungVon = Datum(Feld(felder, "ServiceStartDate")),
            LeistungBis = Datum(Feld(felder, "ServiceEndDate")),
            Waehrung = Feld(felder, "InvoiceTotal")?.ValueCurrency?.CurrencyCode
                ?? Feld(felder, "SubTotal")?.ValueCurrency?.CurrencyCode
                ?? "EUR",
            Netto = netto,
            Steuer = steuer,
            Brutto = brutto,
            Steuerzeilen = Steuerzeilen(Feld(felder, "TaxDetails")),
            Positionen = positionen,
            AbZuschlaege = rabatt is { } r ? [r] : [],
            Aussteller = Partei(
                Text(Feld(felder, "VendorName")),
                Feld(felder, "VendorAddress"),
                Text(Feld(felder, "VendorTaxId")),
                Bankverbindungen(Feld(felder, "PaymentDetails"))),
            Empfaenger = Partei(Text(Feld(felder, "CustomerName")), Feld(felder, "CustomerAddress"), null, []),
            Volltext = ergebnis.Content,
            Konfidenz = Math.Round(konfidenz, 4),
            Seiten = ergebnis.Pages?.Count ?? 0,
        };
    }

    /// <summary>
    /// Netto und Gesamtrabatt (<c>TotalDiscount</c>). Der Rabatt zählt nur, wenn er die Beträge erklärt – sonst ist er
    /// meist ein falsch gelesener Skontobetrag und fällt weg:
    /// Positionen − Rabatt = SubTotal (SubTotal ist das Netto) oder SubTotal − Rabatt + Steuer = Brutto (SubTotal ist die
    /// Zwischensumme vor dem Rabatt; das Netto ist dann SubTotal − Rabatt).
    /// Fehlt <c>TotalDiscount</c> (DI lässt ihn oft weg, obwohl die Zeile gedruckt ist), zählt eine Rabattzeile im Text,
    /// die genau die Differenz Positionen − SubTotal nennt, sofern SubTotal + Steuer = Brutto. Grund und Prozentsatz
    /// kommen in beiden Fällen aus dieser Zeile.
    /// </summary>
    private static (decimal? Netto, AbZuschlag? Rabatt) NettoUndRabatt(
        decimal? zwischensumme, decimal? rabatt, decimal? steuer, decimal? brutto, IReadOnlyList<ExtrahiertePosition> positionen, string? volltext)
    {
        if (zwischensumme is not { } z)
        {
            return (null, null);
        }

        var summe = positionen.Count > 0 ? positionen.Sum(p => p.Gesamt ?? 0m) : (decimal?)null;
        if (rabatt is not { } r || r <= 0m)
        {
            return summe is { } differenzBasis && differenzBasis - z > RabattToleranz && ErgibtBrutto(z)
                ? (z, RabattErkenner.AusText(volltext, differenzBasis - z))
                : (z, null);
        }

        if (summe is { } s && Math.Abs(s - r - z) <= RabattToleranz)
        {
            return (z, MitZeile(r));
        }

        return ErgibtBrutto(z - r) ? (z - r, MitZeile(r)) : (z, null);

        bool ErgibtBrutto(decimal netto) =>
            steuer is { } st && brutto is { } b && Math.Abs(netto + st - b) <= RabattToleranz;

        // DI-Betrag behalten, Grund und Prozentsatz aus der Rabattzeile ergänzen, falls es sie gibt.
        AbZuschlag MitZeile(decimal betrag) =>
            RabattErkenner.AusText(volltext, betrag) is { } zeile
                ? zeile with { Betrag = betrag }
                : new AbZuschlag(IstZuschlag: false, betrag);
    }

    private static bool IstVoruebergehend(Exception ex, CancellationToken ct) => ex switch
    {
        RequestFailedException r => r.Status is 0 or 408 or 429 or >= 500,
        OperationCanceledException => !ct.IsCancellationRequested,
        HttpRequestException or TimeoutException => true,
        _ => false,
    };

    private static string Beschreiben(Exception ex) => ex switch
    {
        RequestFailedException { Status: > 0 } r => $"HTTP {r.Status}",
        OperationCanceledException => "Zeitüberschreitung",
        _ => "Netzwerkfehler",
    };

    private static AzureDi.DocumentField? Feld(IReadOnlyDictionary<string, AzureDi.DocumentField>? felder, string name) =>
        felder is not null && felder.TryGetValue(name, out var feld) ? feld : null;

    private static string? Text(AzureDi.DocumentField? feld)
    {
        var text = feld?.ValueString ?? feld?.Content;
        return string.IsNullOrWhiteSpace(text) ? null : text.Trim();
    }

    private static DateOnly? Datum(AzureDi.DocumentField? feld) =>
        feld?.ValueDate is { } datum ? DateOnly.FromDateTime(datum.DateTime) : null;

    private static decimal? Betrag(AzureDi.DocumentField? feld) =>
        feld?.ValueCurrency is { } waehrung ? Math.Round((decimal)waehrung.Amount, 2) : Zahl(feld);

    private static decimal? Zahl(AzureDi.DocumentField? feld) =>
        feld?.ValueDouble is { } zahl ? (decimal)zahl : null;

    /// <summary>Steuersatz aus Texten wie „19%“, „19 %“ oder „7,00%“; Zahlen gelten bereits als Prozent.</summary>
    private static decimal? Satz(AzureDi.DocumentField? feld)
    {
        if (Zahl(feld) is { } zahl)
        {
            return zahl;
        }

        var treffer = SatzMuster().Match(Text(feld) ?? "");
        return treffer.Success
            && decimal.TryParse(treffer.Value.Replace(',', '.'), NumberStyles.Number, CultureInfo.InvariantCulture, out var satz)
            ? satz
            : null;
    }

    private static List<ExtrahierteSteuerzeile> Steuerzeilen(AzureDi.DocumentField? feld) =>
        [.. (feld?.ValueList ?? [])
            .Select(z => z.ValueDictionary)
            .Where(z => z is not null && Satz(Feld(z, "Rate")) is not null)
            .Select(z => new ExtrahierteSteuerzeile(
                Satz(Feld(z, "Rate"))!.Value,
                Betrag(Feld(z, "NetAmount")),
                Betrag(Feld(z, "Amount")) ?? 0m))];

    private static List<ExtrahiertePosition> Positionen(AzureDi.DocumentField? feld, string volltext, PositionsSpalten spalten)
    {
        var positionen = new List<ExtrahiertePosition>();
        var vorigesEnde = 0;
        foreach (var item in feld?.ValueList ?? [])
        {
            var beginn = item.Spans?.Count > 0 ? Math.Min(item.Spans[0].Offset, volltext.Length) : -1;
            var kopf = Text(Feld(item.ValueDictionary, "Description")) is { } beschreibung
                ? new Positionskopf(beschreibung, null)
                : beginn > vorigesEnde ? KopfVorItem(volltext[vorigesEnde..beginn]) : null;
            positionen.AddRange(Aufteilen(item) ?? [Position(item, kopf, spalten)]);
            if (item.Spans?.Count > 0)
            {
                vorigesEnde = Math.Min(item.Spans[^1].Offset + item.Spans[^1].Length, volltext.Length);
            }
        }

        return [.. positionen
            .Select(OhneFuellzeilen)
            .OfType<ExtrahiertePosition>()
            .Select(MengeAusText)
            .Select((p, i) => p with { Nr = i + 1 })];
    }

    /// <summary>
    /// VetStar setzt vor jede Datumszeile einen winzigen, unsichtbaren Strich (1 pt); DI liest ihn als eigene
    /// Tabellenzeile und liefert dann mitunter ein Item „-“ ohne Betrag, manchmal mit dem Datum darunter. Strich- und
    /// Datumszeilen fallen aus dem Text; bleibt nichts übrig und hat die Position keinen Preis, entfällt sie.
    /// </summary>
    private static ExtrahiertePosition? OhneFuellzeilen(ExtrahiertePosition p)
    {
        var zeilen = p.Text.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        var rest = zeilen.Where(z => !IstFuellzeile(z)).ToList();
        if (rest.Count == 0)
        {
            return p.Gesamt is null && p.Einzelpreis is null ? null : p;
        }

        return rest.Count == zeilen.Length ? p : p with { Text = string.Join('\n', rest) };
    }

    private static bool IstFuellzeile(string zeile) => DatumszeileMuster().IsMatch(zeile) || StrichzeileMuster().IsMatch(zeile);

    /// <summary>
    /// Erstreckt sich eine Position über einen Seitenumbruch, erkennt DI oft nur die Betragszeile auf der Folgeseite
    /// als Item – ohne <c>Description</c>; der Inhalt ist dann nur „7 ST 37,00 1 ST 259,00 19“. Bezeichnung und
    /// Artikelnummer stehen davor im Volltext im Positionskopf „Pos.-Nr. / Artikelnummer / Bezeichnung“ (z. B. „0010 /
    /// 0011977388 / AXION 870 …“); gesucht wird der letzte solche Kopf zwischen vorigem Item und diesem.
    /// </summary>
    private static Positionskopf? KopfVorItem(string abschnitt)
    {
        var treffer = PositionskopfMuster().Matches(abschnitt);
        return treffer.Count == 0
            ? null
            : new Positionskopf(treffer[^1].Groups["bezeichnung"].Value.Trim(), treffer[^1].Groups["nummer"].Value);
    }

    /// <summary>
    /// Artikelnummer aus der Tabellenspalte „Artikel-Nr.“, sonst aus <c>ProductCode</c> (außer er ist die
    /// Positionsnummer) bzw. dem Positionskopf; die Merkmale (Größe, Farbe) aus der Tabelle. Hat DI Nummer oder Merkmal
    /// mit in die Bezeichnung gezogen („47 S3 Sicherheitshalbschuhe“), fallen sie dort vorn weg.
    /// </summary>
    private static ExtrahiertePosition Position(AzureDi.DocumentField p, Positionskopf? kopf, PositionsSpalten spalten)
    {
        var felder = p.ValueDictionary;
        var tabelle = spalten.Fuer(p);
        var produktcode = Text(Feld(felder, "ProductCode"));
        if (produktcode is not null && string.Equals(produktcode, tabelle.Positionsnummer?.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            produktcode = null;
        }

        var merkmale = MerkmalNormalisierer.Bereinigen(tabelle.Merkmale);
        var werte = merkmale.Select(m => m.Wert).ToList();
        var nummer = OhneMerkmal(
            ArtikelnummerNormalisierer.Bereinigen(tabelle.Artikelnummer)
                ?? ArtikelnummerNormalisierer.Bereinigen(produktcode)
                ?? ArtikelnummerNormalisierer.Bereinigen(kopf?.Nummer),
            werte);
        return new ExtrahiertePosition(
            0,
            OhneVorspann(kopf?.Bezeichnung ?? p.Content?.Trim() ?? "", [nummer, .. werte]),
            Zahl(Feld(felder, "Quantity")),
            Text(Feld(felder, "Unit")),
            Betrag(Feld(felder, "UnitPrice")),
            Betrag(Feld(felder, "Amount")),
            Satz(Feld(felder, "TaxRate")),
            nummer,
            merkmale.Count > 0 ? merkmale : null);
    }

    /// <summary>„93435 47“ → „93435“, wenn „47“ der Wert eines Merkmals ist.</summary>
    private static string? OhneMerkmal(string? nummer, IReadOnlyList<string> werte)
    {
        foreach (var wert in werte)
        {
            if (nummer is null || !nummer.EndsWith(wert, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var rest = nummer[..^wert.Length];
            if (rest.Length > 0 && char.IsWhiteSpace(rest[^1]))
            {
                return ArtikelnummerNormalisierer.Bereinigen(rest);
            }
        }

        return nummer;
    }

    /// <summary>
    /// Entfernt Artikelnummer und Merkmalwerte vorn aus der Bezeichnung, solange danach Text übrig bleibt. Nur in genau
    /// gleicher Schreibweise: eine von DI hineingezogene Nummer steht wörtlich da, das Wort „Fracht“ ist nicht die
    /// Artikelnummer „FRACHT“.
    /// </summary>
    private static string OhneVorspann(string text, IReadOnlyList<string?> vorspaenne)
    {
        var ergebnis = text.TrimStart();
        var geaendert = true;
        while (geaendert)
        {
            geaendert = false;
            foreach (var vorspann in vorspaenne)
            {
                if (vorspann is not null
                    && ergebnis.Length > vorspann.Length
                    && ergebnis.StartsWith(vorspann, StringComparison.Ordinal)
                    && char.IsWhiteSpace(ergebnis[vorspann.Length])
                    && ergebnis[vorspann.Length..].Trim().Length > 0)
                {
                    ergebnis = ergebnis[vorspann.Length..].TrimStart();
                    geaendert = true;
                }
            }
        }

        return ergebnis;
    }

    private sealed record Positionskopf(string Bezeichnung, string? Nummer);

    /// <summary>
    /// Document Intelligence fasst manchmal mehrere Tabellenzeilen zu einem Item zusammen (gesehen bei
    /// Fortsetzungstabellen auf Folgeseiten); der Inhalt enthält dann mehrere Betragszeilen. Jede Betragszeile
    /// schließt eine Position ab, Datums- und Strichzeilen fallen weg. Liefert <c>null</c>, wenn nichts zu teilen ist
    /// oder der von DI erkannte Betrag nicht zur ersten Teilposition passt.
    /// </summary>
    private static List<ExtrahiertePosition>? Aufteilen(AzureDi.DocumentField p)
    {
        var zeilen = (p.Content ?? "").Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (zeilen.Count(z => BetragszeileMuster().IsMatch(z)) < 2)
        {
            return null;
        }

        var teile = new List<ExtrahiertePosition>();
        var text = new List<string>();
        foreach (var zeile in zeilen)
        {
            if (BetragszeileMuster().IsMatch(zeile))
            {
                if (text.Count == 0)
                {
                    return null; // Betrag ohne Beschreibung – Struktur unklar, lieber DI übernehmen
                }

                teile.Add(new ExtrahiertePosition(0, string.Join(' ', text), null, null, null, BetragAusText(zeile), null));
                text.Clear();
            }
            else if (!IstFuellzeile(zeile))
            {
                text.Add(zeile);
            }
        }

        var diBetrag = Betrag(Feld(p.ValueDictionary, "Amount"));
        return diBetrag is null || teile[0].Gesamt == diBetrag ? teile : null;
    }

    /// <summary>„3 x 1,0 Dos Engemycin“: Menge vorn im Text, wenn DI keine eigene Menge erkannt hat.</summary>
    private static ExtrahiertePosition MengeAusText(ExtrahiertePosition p)
    {
        if (p.Menge is not null)
        {
            return p;
        }

        var treffer = MengeImTextMuster().Match(p.Text);
        if (!treffer.Success || !int.TryParse(treffer.Groups["menge"].Value, CultureInfo.InvariantCulture, out var menge) || menge <= 0)
        {
            return p;
        }

        return p with
        {
            Text = treffer.Groups["text"].Value.Trim(),
            Menge = menge,
            Einzelpreis = p.Einzelpreis ?? (p.Gesamt is { } gesamt ? Math.Round(gesamt / menge, 2) : null),
        };
    }

    /// <summary>Deutscher Betrag wie „1 534,10“, „1.534,10“ oder „-38,22“.</summary>
    private static decimal? BetragAusText(string zeile) =>
        decimal.TryParse(
            zeile.Replace(" ", "", StringComparison.Ordinal).Replace(".", "", StringComparison.Ordinal),
            NumberStyles.Number,
            Deutsch,
            out var betrag)
            ? betrag
            : null;

    private static readonly CultureInfo Deutsch = CultureInfo.GetCultureInfo("de-DE");

    [GeneratedRegex(@"^-?\d{1,3}(?:[ .]?\d{3})*,\d{2}$")]
    private static partial Regex BetragszeileMuster();

    /// <summary>Positionsnummer, Artikelnummer (mit Ziffer) und eine Bezeichnung mit Buchstaben – je eine Zeile.</summary>
    [GeneratedRegex(@"^\d{1,6}\n(?=[^\n]*\d)(?<nummer>[0-9A-Z][0-9A-Z./-]{3,})\n(?<bezeichnung>[^\n]*\p{L}{3}[^\n]*)$", RegexOptions.Multiline)]
    private static partial Regex PositionskopfMuster();

    [GeneratedRegex(@"^\d{1,2}\.\d{1,2}\.\d{2,4}$")]
    private static partial Regex DatumszeileMuster();

    [GeneratedRegex(@"^[-–—]+$")]
    private static partial Regex StrichzeileMuster();

    [GeneratedRegex(@"^(?<menge>\d{1,4})\s*[x×X]\s+(?<text>\S.*)$", RegexOptions.Singleline)]
    private static partial Regex MengeImTextMuster();

    /// <summary>IBAN und – falls erkannt – BIC (Feld <c>SWIFT</c>) je Eintrag von <c>PaymentDetails</c>.</summary>
    private static List<Bankverbindung> Bankverbindungen(AzureDi.DocumentField? feld) =>
        [.. (feld?.ValueList ?? [])
            .Select(z => (Iban: Text(Feld(z.ValueDictionary, "IBAN")), Bic: Text(Feld(z.ValueDictionary, "SWIFT"))))
            .Where(z => z.Iban is not null)
            .Select(z => new Bankverbindung(OhneLeerzeichen(z.Iban!), z.Bic is null ? null : OhneLeerzeichen(z.Bic)))];

    private static string OhneLeerzeichen(string wert) => wert.Replace(" ", "", StringComparison.Ordinal).ToUpperInvariant();

    private static ExtrahiertePartei? Partei(string? name, AzureDi.DocumentField? adresse, string? steuerId, IReadOnlyList<Bankverbindung> bankverbindungen)
    {
        var a = adresse?.ValueAddress;
        if (name is null && a is null && steuerId is null && bankverbindungen.Count == 0)
        {
            return null;
        }

        var strasse = a?.StreetAddress
            ?? (a?.Road is { } road ? $"{road} {a.HouseNumber}".Trim() : null);

        // Beginnt die Steuer-ID mit zwei Buchstaben (Ländercode), ist es eine USt-IdNr., sonst eine Steuernummer.
        var kompakt = steuerId?.Replace(" ", "", StringComparison.Ordinal);
        var istUstIdNr = kompakt is { Length: >= 2 } && char.IsAsciiLetter(kompakt[0]) && char.IsAsciiLetter(kompakt[1]);

        return new ExtrahiertePartei(
            name,
            strasse,
            a?.PostalCode,
            a?.City,
            a?.CountryRegion,
            istUstIdNr ? kompakt!.ToUpperInvariant() : null,
            istUstIdNr ? null : steuerId,
            bankverbindungen,
            Email: null,
            Website: null);
    }

    [GeneratedRegex(@"\d+(?:[.,]\d+)?")]
    private static partial Regex SatzMuster();
}

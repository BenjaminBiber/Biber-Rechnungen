using System.Text;
using System.Xml;
using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;

namespace Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

/// <summary>Ein Element der XML. <see cref="Pfad"/> folgt KoSIT <c>xr:src-path</c> (siehe <see cref="ERechnungBaum"/>).</summary>
public sealed class XmlKnoten
{
    /// <summary>Name wie in der Datei, mit Präfix.</summary>
    public required string Name { get; init; }

    public required string Namespace { get; init; }

    public required string LokalerName { get; init; }

    public string Pfad { get; internal set; } = "";

    /// <summary>Getrimmter Text eines Elements ohne Kindelemente; <c>null</c> bei Elementen mit Kindern und bei Anhängen.</summary>
    public string? Wert { get; internal set; }

    public ERechnungAnhangDto? Anhang { get; internal set; }

    public List<XmlAttribut> Attribute { get; } = [];

    public List<XmlKnoten> Kinder { get; } = [];
}

/// <summary>Ein Attribut mit Namen wie in der Datei; xmlns-Deklarationen gehören nicht dazu.</summary>
public sealed record XmlAttribut(string Name, string Wert);

/// <summary>
/// Liest eine XML 1:1 als Baum: jedes Element, jedes Attribut, Kommentare und Processing Instructions nicht.
/// Pfade wie KoSIT <c>xr:src-path</c>: <c>/Name</c> je Vorfahr und Element, <c>[n]</c> nur bei gleichnamigen
/// Geschwistern. Anhänge (<c>AttachmentBinaryObject</c>, <c>EmbeddedDocumentBinaryObject</c>) tragen statt des
/// Base64-Texts ihre Größe.
/// </summary>
public static class ERechnungBaum
{
    public const int MaxTiefe = 25;

    private const string NsCii = "urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100";
    private const string NsUblRechnung = "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2";
    private const string NsUblGutschrift = "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2";
    private const string NsRam = "urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100";
    private const string NsCbc = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";

    private static readonly XmlReaderSettings Einstellungen = new()
    {
        DtdProcessing = DtdProcessing.Prohibit,
        XmlResolver = null,
        IgnoreComments = true,
        IgnoreProcessingInstructions = true,
    };

    /// <exception cref="XmlException">Kein wohlgeformtes XML, DOCTYPE oder tiefer als <see cref="MaxTiefe"/> Ebenen.</exception>
    public static XmlKnoten Lesen(byte[] xml)
    {
        using var strom = new MemoryStream(xml, writable: false);
        using var leser = XmlReader.Create(strom, Einstellungen);
        var offen = new Stack<(XmlKnoten Knoten, StringBuilder Text)>();
        XmlKnoten? wurzel = null;
        while (leser.Read())
        {
            switch (leser.NodeType)
            {
                case XmlNodeType.Element:
                    if (offen.Count >= MaxTiefe)
                    {
                        throw new XmlException($"Die XML ist tiefer als {MaxTiefe} Ebenen verschachtelt.");
                    }

                    var knoten = new XmlKnoten { Name = leser.Name, Namespace = leser.NamespaceURI, LokalerName = leser.LocalName };
                    AttributeLesen(leser, knoten);
                    if (offen.TryPeek(out var eltern))
                    {
                        eltern.Knoten.Kinder.Add(knoten);
                    }
                    else
                    {
                        wurzel = knoten;
                    }

                    if (leser.IsEmptyElement)
                    {
                        Abschliessen(knoten, "");
                    }
                    else
                    {
                        offen.Push((knoten, new StringBuilder()));
                    }

                    break;
                case XmlNodeType.Text or XmlNodeType.CDATA or XmlNodeType.Whitespace or XmlNodeType.SignificantWhitespace:
                    if (offen.TryPeek(out var aktuell))
                    {
                        aktuell.Text.Append(leser.Value);
                    }

                    break;
                case XmlNodeType.EndElement:
                    var (fertig, text) = offen.Pop();
                    Abschliessen(fertig, text.ToString());
                    break;
            }
        }

        if (wurzel is null)
        {
            throw new XmlException("Die XML hat kein Wurzelelement.");
        }

        PfadeSetzen(wurzel, "/" + wurzel.Name);
        return wurzel;
    }

    public static ERechnungSyntax Syntax(XmlKnoten wurzel) => (wurzel.Namespace, wurzel.LokalerName) switch
    {
        (NsCii, "CrossIndustryInvoice") => ERechnungSyntax.Cii,
        (NsUblRechnung, "Invoice") => ERechnungSyntax.UblRechnung,
        (NsUblGutschrift, "CreditNote") => ERechnungSyntax.UblGutschrift,
        _ => ERechnungSyntax.Unbekannt,
    };

    /// <summary>Spezifikationskennung (BT-24): CII <c>ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID</c>, UBL <c>CustomizationID</c>.</summary>
    public static string? Profil(XmlKnoten wurzel)
    {
        var knoten = Syntax(wurzel) switch
        {
            ERechnungSyntax.Cii => Kind(Kind(Kind(wurzel, NsCii, "ExchangedDocumentContext"), NsRam, "GuidelineSpecifiedDocumentContextParameter"), NsRam, "ID"),
            ERechnungSyntax.UblRechnung or ERechnungSyntax.UblGutschrift => Kind(wurzel, NsCbc, "CustomizationID"),
            _ => null,
        };
        return string.IsNullOrEmpty(knoten?.Wert) ? null : knoten.Wert;
    }

    public static int Elemente(XmlKnoten wurzel) => 1 + wurzel.Kinder.Sum(Elemente);

    /// <summary>Größe der dekodierten Daten aus der Länge des Base64-Texts (ohne Leerraum, abzüglich Padding).</summary>
    internal static long Base64Bytes(string text)
    {
        long zeichen = 0, padding = 0;
        foreach (var c in text)
        {
            if (char.IsWhiteSpace(c))
            {
                continue;
            }

            zeichen++;
            if (c == '=')
            {
                padding++;
            }
        }

        return Math.Max(0, zeichen / 4 * 3 - padding);
    }

    private static void AttributeLesen(XmlReader leser, XmlKnoten knoten)
    {
        if (!leser.MoveToFirstAttribute())
        {
            return;
        }

        do
        {
            if (leser.Prefix != "xmlns" && leser.Name != "xmlns")
            {
                knoten.Attribute.Add(new XmlAttribut(leser.Name, leser.Value));
            }
        }
        while (leser.MoveToNextAttribute());

        leser.MoveToElement();
    }

    private static void Abschliessen(XmlKnoten knoten, string text)
    {
        if (knoten.Kinder.Count > 0)
        {
            return;
        }

        if (knoten.LokalerName is "AttachmentBinaryObject" or "EmbeddedDocumentBinaryObject")
        {
            knoten.Anhang = new ERechnungAnhangDto(Base64Bytes(text), AttributWert(knoten, "filename"), AttributWert(knoten, "mimeCode"));
            return;
        }

        knoten.Wert = text.Trim();
    }

    private static string? AttributWert(XmlKnoten knoten, string name) =>
        knoten.Attribute.FirstOrDefault(a => a.Name == name)?.Wert;

    private static XmlKnoten? Kind(XmlKnoten? knoten, string ns, string lokalerName) =>
        knoten?.Kinder.FirstOrDefault(k => k.Namespace == ns && k.LokalerName == lokalerName);

    private static void PfadeSetzen(XmlKnoten knoten, string pfad)
    {
        knoten.Pfad = pfad;
        var anzahl = knoten.Kinder.CountBy(k => k.Name).ToDictionary();
        var gesehen = new Dictionary<string, int>();
        foreach (var kind in knoten.Kinder)
        {
            var index = gesehen[kind.Name] = gesehen.GetValueOrDefault(kind.Name) + 1;
            PfadeSetzen(kind, anzahl[kind.Name] > 1 ? $"{pfad}/{kind.Name}[{index}]" : $"{pfad}/{kind.Name}");
        }
    }
}

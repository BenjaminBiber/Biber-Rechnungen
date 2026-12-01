using Biber.Invoice.Domain.Pipeline;
using Biber.Invoice.Infrastructure.Module.KorrespondentZuordnung.Domain.Regeln;

namespace Biber.Invoice.UnitTests.Regeln;

public sealed class KontaktErkennerTests
{
    [Fact]
    public void Erkennt_Email_und_Website_im_Fusszeilentext()
    {
        const string text = """
            Bürowelt Krämer KG · Hauptstr. 1 · 12345 Musterstadt
            Rechnung Nr. 2026-0042 vom 12.11.2026
            Tel. 0123/45678 · E-Mail: info@buerowelt-kraemer.de · www.buerowelt-kraemer.de
            """;

        var kontakt = KontaktErkenner.Erkennen(text, "Bürowelt Krämer KG", null);

        kontakt.Email.ShouldBe("info@buerowelt-kraemer.de");
        kontakt.Website.ShouldBe("https://www.buerowelt-kraemer.de");
    }

    [Fact]
    public void Bevorzugt_die_Domain_die_zum_Ausstellernamen_passt()
    {
        const string text = """
            Zahlbar per PayPal an zahlung@paypal.com oder Überweisung.
            Fragen? service@hosting-partner.net
            Bürowelt Krämer KG – buchhaltung@buerowelt-kraemer.de – https://buerowelt-kraemer.de/impressum
            """;

        var kontakt = KontaktErkenner.Erkennen(text, "Bürowelt Krämer KG", null);

        kontakt.Email.ShouldBe("buchhaltung@buerowelt-kraemer.de");
        kontakt.Website.ShouldBe("https://buerowelt-kraemer.de");
    }

    [Fact]
    public void Ignoriert_Adressen_des_Empfaengers()
    {
        const string text = """
            An: Biber Consulting GmbH, einkauf@biber-consulting.de
            Lieferant: Musterbau AG, kontakt@musterbau.de, www.musterbau.de
            """;
        var empfaenger = Partei("Biber Consulting GmbH", email: "einkauf@biber-consulting.de");

        var kontakt = KontaktErkenner.Erkennen(text, null, empfaenger);

        kontakt.Email.ShouldBe("kontakt@musterbau.de");
        kontakt.Website.ShouldBe("https://www.musterbau.de");
    }

    /// <summary>Aufbau einer echten Rechnung (Briefkopf, Positionen mit Maßen, Fußzeile in Spalten), Issue #14.</summary>
    [Fact]
    public void Erkennt_Kontakt_aus_Briefkopf_und_Fusszeile_einer_echten_Rechnung()
    {
        const string text = """
            Lichtkontor Spree GmbH
            Am Lichtpark 8 · 12489 Berlin
            Tel. 030 23125-480
            rechnung@lichtkontor-spree.example
            Leuchten für Büro und Objekt · Großhandel
            www.lichtkontor-spree.example
            Rechnungs-Nr.
            LK-RE-26-1529
            Nordlicht Handelsgesellschaft mbH
            LED-Panel 62,5 x 62,5 cm
            40 Stk.
            74,50
            Mit freundlichen Grüßen
            Lichtkontor Spree GmbH
            Am Lichtpark 8
            rechnung@lichtkontor-spree.example
            IBAN DE 33 1005 0000 0190 4782 63
            12489 Berlin
            www.lichtkontor-spree.example
            USt-IdNr. DE 294618539
            """;

        var kontakt = KontaktErkenner.Erkennen(text, "Lichtkontor Spree GmbH", Partei("Nordlicht Handelsgesellschaft mbH"));

        kontakt.Email.ShouldBe("rechnung@lichtkontor-spree.example");
        kontakt.Website.ShouldBe("https://www.lichtkontor-spree.example");
    }

    [Fact]
    public void Ignoriert_Domains_die_zum_Empfaengernamen_passen()
    {
        const string text = "Kunde: www.biber-consulting.de · Absender: hallo@acme-werkzeuge.de";
        var empfaenger = Partei("Biber Consulting GmbH");

        var kontakt = KontaktErkenner.Erkennen(text, "ACME Werkzeuge GmbH", empfaenger);

        kontakt.Email.ShouldBe("hallo@acme-werkzeuge.de");
        kontakt.Website.ShouldBeNull();
    }

    [Fact]
    public void Leitet_die_Website_nicht_aus_der_Email_ab()
    {
        var kontakt = KontaktErkenner.Erkennen("Kontakt: rechnung@firma-xy.de", "Firma XY", null);

        kontakt.Email.ShouldBe("rechnung@firma-xy.de");
        kontakt.Website.ShouldBeNull();
    }

    [Fact]
    public void Freemail_bleibt_als_Email_aber_nie_als_Website()
    {
        var kontakt = KontaktErkenner.Erkennen("Malerbetrieb Huber · huber.maler@gmx.de · gmx.de", "Malerbetrieb Huber", null);

        kontakt.Email.ShouldBe("huber.maler@gmx.de");
        kontakt.Website.ShouldBeNull();
    }

    [Theory]
    [InlineData("Betrag 19.99 EUR, z.B. Nr.12, Datei rechnung.pdf, Mio.EUR")]
    [InlineData("Siehe auch https://www.w3.org und www.paypal.de")]
    [InlineData("")]
    public void Erkennt_nichts_ohne_echte_Angaben(string text)
    {
        var kontakt = KontaktErkenner.Erkennen(text, "Firma", null);

        kontakt.Email.ShouldBeNull();
        kontakt.Website.ShouldBeNull();
    }

    [Fact]
    public void Erkennt_Host_ohne_www_nur_mit_bekannter_Endung()
    {
        KontaktErkenner.Erkennen("Online bestellen: acme-shop.de", "ACME", null).Website.ShouldBe("https://acme-shop.de");
        KontaktErkenner.Erkennen("Online bestellen: acme-shop.xyz", "ACME", null).Website.ShouldBeNull();
        KontaktErkenner.Erkennen("Online: www.acme-shop.xyz", "ACME", null).Website.ShouldBe("https://www.acme-shop.xyz");
    }

    [Theory]
    [InlineData("shop.firma.de", "firma.de")]
    [InlineData("firma.de", "firma.de")]
    [InlineData("www.firma.co.uk", "firma.co.uk")]
    public void Registrierbare_Domain(string host, string erwartet)
    {
        KontaktErkenner.RegistrierbareDomain(host).ShouldBe(erwartet);
    }

    private static ExtrahiertePartei Partei(string name, string? email = null) =>
        new(name, null, null, null, null, null, null, [], email, null);
}

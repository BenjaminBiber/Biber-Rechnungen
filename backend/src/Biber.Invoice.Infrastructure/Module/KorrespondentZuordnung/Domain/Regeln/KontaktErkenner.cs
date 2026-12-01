using System.Text.RegularExpressions;
using Biber.Invoice.Domain.Pipeline;

namespace Biber.Invoice.Infrastructure.Module.KorrespondentZuordnung.Domain.Regeln;

/// <summary>E-Mail-Adresse und Website des Ausstellers, im Volltext erkannt.</summary>
public sealed record ErkannterKontakt(string? Email, string? Website);

/// <summary>
/// Sucht im Volltext eines Belegs E-Mail-Adressen und Websites und wählt die des Ausstellers: Domains des Empfängers
/// und allgemeine Dienste (Zahlungsdienste, Behörden, Normen) fallen heraus; bevorzugt wird eine Domain, die zum Namen
/// des Ausstellers passt, dann die häufigste, dann die zuerst genannte. Websites werden nur aus ausdrücklichen Angaben
/// (<c>https://…</c>, <c>www.…</c> oder ein Host mit bekannter Endung) übernommen, nicht aus der Domain einer E-Mail.
/// </summary>
public static partial class KontaktErkenner
{
    /// <summary>Domains, die auf Belegen häufig stehen, aber nicht zum Aussteller gehören.</summary>
    private static readonly HashSet<string> Fremddomains =
    [
        "paypal.com", "paypal.de", "paypal.me", "klarna.com", "klarna.de", "stripe.com", "sofort.com", "giropay.de",
        "amazon.de", "amazon.com", "google.com", "google.de", "apple.com", "microsoft.com", "adobe.com",
        "w3.org", "schema.org", "xrechnung.de", "xoev.de", "zugferd.de", "ferd-net.de", "elster.de", "bzst.de",
        "bundesfinanzministerium.de", "europa.eu", "ec.europa.eu", "bundesbank.de", "handelsregister.de",
        "unternehmensregister.de", "bfdi.bund.de", "ihk.de", "dhl.de", "dhl.com", "dpd.de", "hermesworld.com",
        "ups.com", "gls-group.eu", "deutschepost.de", "facebook.com", "instagram.com", "linkedin.com", "xing.com",
        "twitter.com", "x.com", "youtube.com", "tiktok.com", "trustedshops.de", "trustedshops.com",
    ];

    /// <summary>Freemail-Anbieter: als E-Mail zulässig, aber ohne Aussage über den Aussteller.</summary>
    public static readonly HashSet<string> FreemailDomains =
    [
        "gmail.com", "googlemail.com", "gmx.de", "gmx.net", "gmx.at", "web.de", "outlook.com", "outlook.de",
        "hotmail.com", "hotmail.de", "live.com", "live.de", "t-online.de", "yahoo.com", "yahoo.de", "icloud.com",
        "me.com", "aol.com", "freenet.de", "posteo.de", "mailbox.org", "proton.me", "protonmail.com",
    ];

    private static readonly HashSet<string> NamensFuellwoerter =
        ["und", "the", "der", "die", "das", "von", "fuer", "for", "service", "services", "shop", "online", "group", "gruppe", "deutschland", "germany"];

    /// <param name="volltext">Text des Belegs.</param>
    /// <param name="ausstellerName">Name des Ausstellers, falls erkannt – passende Domains werden bevorzugt.</param>
    /// <param name="empfaenger">Empfänger, falls erkannt – seine Domains und Namens-Domains fallen heraus.</param>
    public static ErkannterKontakt Erkennen(string? volltext, string? ausstellerName, ExtrahiertePartei? empfaenger)
    {
        if (string.IsNullOrWhiteSpace(volltext))
        {
            return new ErkannterKontakt(null, null);
        }

        var emails = new List<(string Adresse, string Domain, int Position)>();
        foreach (Match m in EmailMuster().Matches(volltext))
        {
            var adresse = m.Value.TrimEnd('.', '-').ToLowerInvariant();
            var domain = adresse[(adresse.LastIndexOf('@') + 1)..];
            if (adresse.Length <= 254 && HatGueltigeEndung(domain))
            {
                emails.Add((adresse, domain, m.Index));
            }
        }

        // E-Mail-Adressen ausblenden, damit ihr Domain-Teil nicht als Website erkannt wird.
        var ohneEmails = EmailMuster().Replace(volltext, m => new string(' ', m.Length));
        var websites = new List<(string Adresse, string Domain, int Position)>();
        foreach (Match m in WebsiteMuster().Matches(ohneEmails))
        {
            var roh = m.Value.TrimEnd('.', ',', ';', ':', ')', '/', '-');
            var ausdruecklich = roh.Contains("://", StringComparison.Ordinal) || roh.StartsWith("www.", StringComparison.OrdinalIgnoreCase);
            var host = Host(roh);
            if (host is null || (!ausdruecklich && !BekannteEndung(host)) || !HatGueltigeEndung(host))
            {
                continue;
            }

            websites.Add((Website(roh), RegistrierbareDomain(host), m.Index));
        }

        var ausgeschlossen = EmpfaengerDomains(empfaenger);
        var empfaengerWoerter = Woerter(empfaenger?.Name);
        var ausstellerWoerter = Woerter(ausstellerName);

        bool Zulaessig(string domain) =>
            !Fremddomains.Contains(domain)
            && !Fremddomains.Contains(RegistrierbareDomain(domain))
            && !ausgeschlossen.Contains(RegistrierbareDomain(domain))
            && !(empfaengerWoerter.Count > 0 && PasstZuName(domain, empfaengerWoerter) && !PasstZuName(domain, ausstellerWoerter));

        // Gewicht je registrierbarer Domain: Nennungen, Name passt, als E-Mail und Website genannt.
        var nennungen = emails.Select(e => RegistrierbareDomain(e.Domain))
            .Concat(websites.Select(w => w.Domain))
            .GroupBy(d => d)
            .ToDictionary(g => g.Key, g => g.Count());
        int Gewicht(string domain)
        {
            var registrierbar = RegistrierbareDomain(domain);
            var gewicht = nennungen.GetValueOrDefault(registrierbar);
            if (!FreemailDomains.Contains(registrierbar) && PasstZuName(registrierbar, ausstellerWoerter))
            {
                gewicht += 10;
            }

            if (emails.Any(e => RegistrierbareDomain(e.Domain) == registrierbar) && websites.Any(w => w.Domain == registrierbar))
            {
                gewicht += 2;
            }

            return gewicht;
        }

        var email = emails.Where(e => Zulaessig(e.Domain))
            .OrderByDescending(e => Gewicht(e.Domain) - (FreemailDomains.Contains(e.Domain) ? 1 : 0))
            .ThenBy(e => e.Position)
            .Select(e => e.Adresse)
            .FirstOrDefault();
        var website = websites.Where(w => Zulaessig(w.Domain) && !FreemailDomains.Contains(w.Domain))
            .OrderByDescending(w => Gewicht(w.Domain))
            .ThenBy(w => w.Position)
            .Select(w => w.Adresse)
            .FirstOrDefault();
        return new ErkannterKontakt(email, website);
    }

    /// <summary>„shop.firma.de“ → „firma.de“, „firma.co.uk“ bleibt.</summary>
    public static string RegistrierbareDomain(string host)
    {
        var teile = host.Split('.');
        if (teile.Length <= 2)
        {
            return host;
        }

        var zweistufig = teile[^2] is "co" or "com" or "org" or "net" or "gv" or "ac" && teile[^1].Length == 2;
        return string.Join('.', teile[^(zweistufig ? 3 : 2)..]);
    }

    private static HashSet<string> EmpfaengerDomains(ExtrahiertePartei? empfaenger)
    {
        var domains = new HashSet<string>();
        if (empfaenger?.Email is { } mail && mail.LastIndexOf('@') is var at and >= 0)
        {
            var domain = mail[(at + 1)..].Trim().ToLowerInvariant();
            if (!FreemailDomains.Contains(domain))
            {
                domains.Add(RegistrierbareDomain(domain));
            }
        }

        if (Host(empfaenger?.Website) is { } host)
        {
            domains.Add(RegistrierbareDomain(host));
        }

        return domains;
    }

    /// <summary>Wörter des Namens ab vier Zeichen, ohne Rechtsform und Füllwörter.</summary>
    private static List<string> Woerter(string? name) =>
        string.IsNullOrWhiteSpace(name)
            ? []
            : [.. KennungNormalisierer.Name(name).Split(' ').Where(w => w.Length >= 4 && !NamensFuellwoerter.Contains(w))];

    /// <summary>Kommt ein Namenswort im Domain-Namen vor (ohne Endung, Bindestriche ignoriert)?</summary>
    private static bool PasstZuName(string domain, List<string> woerter)
    {
        if (woerter.Count == 0)
        {
            return false;
        }

        var punkt = domain.LastIndexOf('.');
        var label = (punkt > 0 ? domain[..punkt] : domain).Replace("-", "", StringComparison.Ordinal).Replace(".", "", StringComparison.Ordinal);
        return woerter.Any(w => label.Contains(w, StringComparison.Ordinal))
            || (label.Length >= 4 && string.Concat(woerter).Contains(label, StringComparison.Ordinal));
    }

    private static string? Host(string? website)
    {
        if (string.IsNullOrWhiteSpace(website))
        {
            return null;
        }

        var text = website.Trim();
        if (!text.Contains("://", StringComparison.Ordinal))
        {
            text = "https://" + text;
        }

        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri) || string.IsNullOrEmpty(uri.Host) || !uri.Host.Contains('.'))
        {
            return null;
        }

        var host = uri.Host.ToLowerInvariant();
        return host.StartsWith("www.", StringComparison.Ordinal) ? host[4..] : host;
    }

    /// <summary>Website ohne Pfad: <c>https://www.firma.de</c>; „http://“ bleibt, ohne Schema wird „https://“ ergänzt.</summary>
    private static string Website(string roh)
    {
        var text = roh.Contains("://", StringComparison.Ordinal) ? roh : "https://" + roh;
        return Uri.TryCreate(text, UriKind.Absolute, out var uri)
            ? $"{uri.Scheme}://{uri.Host.ToLowerInvariant()}"
            : text.ToLowerInvariant();
    }

    private static bool HatGueltigeEndung(string domain)
    {
        var punkt = domain.LastIndexOf('.');
        return punkt > 0 && domain.Length - punkt - 1 is >= 2 and <= 12 && domain[(punkt + 1)..].All(char.IsAsciiLetterLower);
    }

    private static bool BekannteEndung(string host) =>
        host[(host.LastIndexOf('.') + 1)..] is "de" or "com" or "net" or "org" or "eu" or "at" or "ch" or "io" or "info"
            or "biz" or "shop" or "online" or "store" or "app" or "nl" or "fr" or "it" or "es" or "uk" or "dk" or "pl" or "be" or "lu";

    [GeneratedRegex(@"(?<![\w.+-])[a-z0-9][a-z0-9._%+-]*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+", RegexOptions.IgnoreCase)]
    private static partial Regex EmailMuster();

    // https://…, www.… oder ein Host wie „firma-shop.de“ (ohne Schema nur mit bekannter Endung, siehe oben).
    [GeneratedRegex(@"(?<![\w@.-])(?:https?://[^\s<>""']+|(?:www\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,12}(?:/[^\s<>""']*)?)(?![\w@-])", RegexOptions.IgnoreCase)]
    private static partial Regex WebsiteMuster();
}

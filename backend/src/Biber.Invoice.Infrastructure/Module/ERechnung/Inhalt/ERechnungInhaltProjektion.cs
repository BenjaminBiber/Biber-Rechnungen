using Biber.Invoice.Contracts.Dto.Belege;
using Biber.Invoice.Domain.Enums;
using Biber.Invoice.Domain.Pipeline;

namespace Biber.Invoice.Infrastructure.Module.ERechnung.Inhalt;

/// <summary>
/// Baum + Begriffe des Sidecars → <see cref="ERechnungInhaltDto"/>. Ein Begriff hängt am Element oder Attribut mit
/// genau seinem Pfad; doppelte Ids zählen einmal, Begriffe an der Wurzel werden verworfen (UBL hängt dort
/// Sammelbegriffe an). Leere Bezeichnungen von Gruppen kommen aus <see cref="ERechnungGruppen"/>.
/// </summary>
public static class ERechnungInhaltProjektion
{
    public static ERechnungInhaltDto Projizieren(
        XmlKnoten wurzel, IReadOnlyList<KositBegriff>? begriffe, ERechnungBeschriftung beschriftung, string datei, DateiRolle rolle)
    {
        var nachPfad = (begriffe ?? [])
            .Where(b => b.Pfad != wurzel.Pfad)
            .GroupBy(b => b.Pfad)
            .ToDictionary(
                g => g.Key,
                g => (IReadOnlyList<ERechnungBegriffDto>)g.DistinctBy(b => b.Id).Select(b => new ERechnungBegriffDto(b.Id, Bezeichnung(b))).ToList());
        return new ERechnungInhaltDto(
            ERechnungBaum.Syntax(wurzel),
            ERechnungBaum.Profil(wurzel),
            datei,
            rolle,
            beschriftung,
            ERechnungBaum.Elemente(wurzel),
            Knoten(wurzel, nachPfad));
    }

    private static string Bezeichnung(KositBegriff begriff) =>
        string.IsNullOrWhiteSpace(begriff.Bezeichnung) ? ERechnungGruppen.Bezeichnung(begriff.Id) ?? "" : begriff.Bezeichnung;

    private static ERechnungKnotenDto Knoten(XmlKnoten knoten, Dictionary<string, IReadOnlyList<ERechnungBegriffDto>> nachPfad)
    {
        var begriffe = nachPfad.GetValueOrDefault(knoten.Pfad) ?? [];
        return new ERechnungKnotenDto(
            knoten.Pfad,
            knoten.Name,
            knoten.Wert,
            knoten.Attribute
                .Select(a => new ERechnungAttributDto(a.Name, a.Wert, nachPfad.GetValueOrDefault($"{knoten.Pfad}/@{a.Name}") ?? []))
                .ToList(),
            begriffe,
            ERechnungVerwendung.Fuer(begriffe.Select(b => b.Id), knoten.Namespace, knoten.LokalerName),
            knoten.Anhang,
            knoten.Kinder.Select(k => Knoten(k, nachPfad)).ToList());
    }
}

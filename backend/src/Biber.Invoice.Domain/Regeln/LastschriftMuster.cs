namespace Biber.Invoice.Domain.Regeln;

/// <summary>
/// Regex-Muster des Tags „Lastschrift“, das die Migration <c>Lastschrift</c> anlegt und mit dem sie den Bestand
/// nachtaggt. <c>(?:.|\n)</c> statt <c>.</c>, damit der Satz über einen Zeilenumbruch gehen darf; das verhält sich in
/// .NET und in Postgres (<c>~*</c>) gleich. Die Migration enthält das Muster als Literal; ein Migrationstest prüft,
/// dass beide übereinstimmen.
/// </summary>
public static class LastschriftMuster
{
    public const string Standard =
        @"per (sepa-)?lastschrift|lastschrifteinzug|lastschriftverfahren|mandatsreferenz|wird (?:.|\n){0,40}(abgebucht|eingezogen)";
}

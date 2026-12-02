import { Link } from '@tanstack/react-router'
import { zeilenSuche } from '../links'
import { formatWert, kennzahlText } from '../texte'
import { reihenAus, teilWerte, type AnzeigeProps } from './typen'

/** Sichtbare Tabelle: je Zeile Wert, Nebenwert, Vorjahr und bei Unterteilung je Teil eine Spalte; unten die Summe. */
export function TabelleAnzeige({ titel, kachel, ergebnis }: AnzeigeProps) {
  const { zeilen } = ergebnis
  const reihen = reihenAus(zeilen)
  const neben = kachel.nebenkennzahl
  const mitVorjahr = zeilen.some((z) => z.vorjahr != null)
  const zelle = 'border-t border-[var(--color-linie)] px-2 py-1.5'
  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          {titel} {ergebnis.zeitraum.bezeichnung}
        </caption>
        <thead className="gedaempft text-left text-xs">
          <tr>
            <th scope="col" className="px-2 py-1 font-medium">
              Gruppe
            </th>
            {reihen.map((r) => (
              <th key={r.schluessel} scope="col" className="px-2 py-1 text-right font-medium">
                {r.bezeichnung}
              </th>
            ))}
            <th scope="col" className="px-2 py-1 text-right font-medium">
              {kennzahlText[kachel.kennzahl]}
            </th>
            {neben && (
              <th scope="col" className="px-2 py-1 text-right font-medium">
                {kennzahlText[neben]}
              </th>
            )}
            {mitVorjahr && (
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Vorjahr
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => {
            const suche = zeilenSuche(kachel, ergebnis.zeitraum, z)
            const teile = teilWerte(z, reihen)
            return (
              <tr key={z.schluessel}>
                <th scope="row" className={`${zelle} text-left font-normal`}>
                  {suche ? (
                    <Link to="/belege" search={suche as never}>
                      {z.bezeichnung}
                    </Link>
                  ) : (
                    z.bezeichnung
                  )}
                </th>
                {reihen.map((r) => (
                  <td key={r.schluessel} className={`${zelle} num text-right`}>
                    {teile.has(r.schluessel) ? formatWert(kachel.kennzahl, teile.get(r.schluessel)!) : '–'}
                  </td>
                ))}
                <td className={`${zelle} num text-right font-medium`}>{formatWert(kachel.kennzahl, z.wert)}</td>
                {neben && (
                  <td className={`${zelle} num text-right`}>
                    {z.nebenwert != null ? formatWert(neben, z.nebenwert) : '–'}
                  </td>
                )}
                {mitVorjahr && (
                  <td className={`${zelle} num text-right`}>
                    {z.vorjahr != null ? formatWert(kachel.kennzahl, z.vorjahr) : '–'}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
        {!ergebnis.mehrfachzuordnung && (
          <tfoot>
            <tr className="font-semibold">
              <th scope="row" className="border-t border-[var(--color-rand)] px-2 py-1.5 text-left">
                Summe
              </th>
              <td
                colSpan={reihen.length + 1}
                className="num border-t border-[var(--color-rand)] px-2 py-1.5 text-right"
              >
                {formatWert(kachel.kennzahl, ergebnis.summe)}
              </td>
              {neben && <td className="border-t border-[var(--color-rand)]" />}
              {mitVorjahr && (
                <td className="num border-t border-[var(--color-rand)] px-2 py-1.5 text-right">
                  {ergebnis.summeVorjahr != null ? formatWert(kachel.kennzahl, ergebnis.summeVorjahr) : '–'}
                </td>
              )}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

import { kennzahlText, formatWert } from '../texte'
import type { AnzeigeProps } from './typen'

/** Werte eines Diagramms als Tabelle für Screenreader: je Zeile Wert, Nebenwert und Vorjahr, darunter die Summe. */
export function SrTabelle({ titel, kachel, ergebnis }: AnzeigeProps) {
  const { zeilen } = ergebnis
  const mitVorjahr = zeilen.some((z) => z.vorjahr != null)
  const neben = kachel.nebenkennzahl
  return (
    <table className="sr-only">
      <caption>
        {titel} {ergebnis.zeitraum.bezeichnung}
      </caption>
      <thead>
        <tr>
          <th scope="col">Gruppe</th>
          <th scope="col">{kennzahlText[kachel.kennzahl]}</th>
          {neben && <th scope="col">{kennzahlText[neben]}</th>}
          {mitVorjahr && <th scope="col">Vorjahr</th>}
        </tr>
      </thead>
      <tbody>
        {zeilen.map((z) => (
          <tr key={z.schluessel}>
            <th scope="row">{z.bezeichnung}</th>
            <td>{formatWert(kachel.kennzahl, z.wert)}</td>
            {neben && <td>{z.nebenwert != null ? formatWert(neben, z.nebenwert) : '–'}</td>}
            {mitVorjahr && <td>{z.vorjahr != null ? formatWert(kachel.kennzahl, z.vorjahr) : '–'}</td>}
          </tr>
        ))}
      </tbody>
      {!ergebnis.mehrfachzuordnung && (
        <tfoot>
          <tr>
            <th scope="row">Summe</th>
            <td>{formatWert(kachel.kennzahl, ergebnis.summe)}</td>
          </tr>
        </tfoot>
      )}
    </table>
  )
}

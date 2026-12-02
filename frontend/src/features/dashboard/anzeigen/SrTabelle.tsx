import { formatWert, kennzahlText } from '../texte'
import { gesamtText, MEHRFACH_HINWEIS, reihenAus, teilWerte, type AnzeigeProps } from './typen'

/**
 * Werte eines Diagramms als Tabelle für Screenreader: je Zeile die Teile der Unterteilung (dieselben Reihen wie im
 * Diagramm, samt „Weitere“), Wert, Nebenwert und Vorjahr; darunter Summe bzw. Durchschnitt mit allen Zellen.
 */
export function SrTabelle({ titel, kachel, ergebnis }: AnzeigeProps) {
  const { zeilen } = ergebnis
  const reihen = reihenAus(zeilen)
  const mitVorjahr = zeilen.some((z) => z.vorjahr != null)
  const neben = kachel.nebenkennzahl
  const spalten = 2 + reihen.length + (neben ? 1 : 0) + (mitVorjahr ? 1 : 0)
  return (
    // Tabellen ignorieren `width: 1px`; erst die umgebende Box mit `overflow: hidden` hält sie aus dem Bildlaufbereich.
    <div className="sr-only">
      <table>
        <caption>
          {titel} {ergebnis.zeitraum.bezeichnung}
        </caption>
        <thead>
          <tr>
            <th scope="col">Gruppe</th>
            {reihen.map((r) => (
              <th key={r.schluessel} scope="col">
                {r.bezeichnung}
              </th>
            ))}
            <th scope="col">{kennzahlText[kachel.kennzahl]}</th>
            {neben && <th scope="col">{kennzahlText[neben]}</th>}
            {mitVorjahr && <th scope="col">Vorjahr</th>}
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => {
            const teile = teilWerte(z, reihen)
            return (
              <tr key={z.schluessel}>
                <th scope="row">{z.bezeichnung}</th>
                {reihen.map((r) => (
                  <td key={r.schluessel}>
                    {teile.has(r.schluessel) ? formatWert(kachel.kennzahl, teile.get(r.schluessel)!) : '–'}
                  </td>
                ))}
                <td>{formatWert(kachel.kennzahl, z.wert)}</td>
                {neben && <td>{z.nebenwert != null ? formatWert(neben, z.nebenwert) : '–'}</td>}
                {mitVorjahr && <td>{z.vorjahr != null ? formatWert(kachel.kennzahl, z.vorjahr) : '–'}</td>}
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          {ergebnis.mehrfachzuordnung ? (
            <tr>
              <td colSpan={spalten}>{MEHRFACH_HINWEIS}</td>
            </tr>
          ) : (
            <tr>
              <th scope="row">{gesamtText(kachel.kennzahl)}</th>
              {reihen.map((r) => (
                <td key={r.schluessel} />
              ))}
              <td>{formatWert(kachel.kennzahl, ergebnis.summe)}</td>
              {neben && <td />}
              {mitVorjahr && (
                <td>{ergebnis.summeVorjahr != null ? formatWert(kachel.kennzahl, ergebnis.summeVorjahr) : '–'}</td>
              )}
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  )
}

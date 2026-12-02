import { Link } from '@tanstack/react-router'
import { kachelSuche } from '../links'
import { belegeText, formatWert, vergleichText } from '../texte'
import type { AnzeigeProps } from './typen'

/** Eine Zahl groß, darunter Nebenkennzahl bzw. Belegzahl und der Vorjahresvergleich; die Zahl führt in die Belegliste. */
export function ZahlAnzeige({ titel, kachel, ergebnis }: AnzeigeProps) {
  const zeile = ergebnis.zeilen[0]
  const neben = kachel.nebenkennzahl
  const unterzeile =
    neben && zeile?.nebenwert != null
      ? neben === 'Anzahl'
        ? belegeText(zeile.nebenwert)
        : formatWert(neben, zeile.nebenwert)
      : kachel.kennzahl === 'Anzahl'
        ? ''
        : belegeText(ergebnis.anzahlBelege)
  const vergleich = vergleichText(ergebnis)
  const wert = formatWert(kachel.kennzahl, ergebnis.summe)
  return (
    <Link
      to="/belege"
      search={kachelSuche(kachel, ergebnis.zeitraum) as never}
      className="flex min-w-0 flex-1 flex-col justify-end gap-0.5 text-text no-underline @container hover:text-text"
    >
      <span className="sr-only">{titel}: </span>
      {/* Schriftgröße folgt der Kachelbreite (cqi), damit „999.999,99 €“ auch in schmalen Kacheln ganz passt;
          `truncate` bleibt nur als letzte Sicherung, dann mit dem vollen Wert im Tooltip. 14.5cqi statt des
          rechnerischen Maximums (~16cqi): Linux rundet jede Glyphenbreite auf ganze Pixel, das kostet bis zu 6 px. */}
      <span
        className="num truncate text-left leading-tight font-semibold [font-size:clamp(15px,14.5cqi,1.5rem)]"
        title={wert}
        data-zahl
      >
        {wert}
      </span>
      {unterzeile && <span className="gedaempft text-xs">{unterzeile}</span>}
      {vergleich && <span className="gedaempft text-xs">{vergleich}</span>}
    </Link>
  )
}

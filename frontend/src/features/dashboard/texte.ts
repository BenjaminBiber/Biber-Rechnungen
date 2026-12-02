import type { AuswertungErgebnis, AuswertungKennzahl } from '@/api/typen'
import { formatEuro, formatProzent, formatZahl } from '@/lib/format'

export const kennzahlText: Record<AuswertungKennzahl, string> = {
  Brutto: 'Brutto',
  Netto: 'Netto',
  Steuer: 'Steuer',
  Anzahl: 'Anzahl',
  DurchschnittBrutto: 'Durchschnitt brutto',
}

/** Wert einer Kennzahl: Anzahl als ganze Zahl, alles andere in Euro. */
export function formatWert(kennzahl: AuswertungKennzahl, wert: number): string {
  return kennzahl === 'Anzahl' ? formatZahl(wert, 0) : formatEuro(wert)
}

/** „+5,8 % ggü. November 2025“ oder leer, wenn es keinen Vergleich gibt. */
export function vergleichText(ergebnis: AuswertungErgebnis): string {
  const { aenderungProzent } = ergebnis
  const gegen = ergebnis.zeitraum.vergleichsbezeichnung
  if (aenderungProzent == null || !gegen) return ''
  return `${formatProzent(aenderungProzent / 100, true)} ggü. ${gegen}`
}

export function belegeText(anzahl: number): string {
  return anzahl === 1 ? '1 Beleg' : `${formatZahl(anzahl, 0)} Belege`
}

/** Farbe der n-ten Reihe ohne eigene Farbe (`--color-diagramm-1…8`, danach von vorn). */
export function diagrammFarbe(index: number): string {
  return `var(--color-diagramm-${(index % 8) + 1})`
}

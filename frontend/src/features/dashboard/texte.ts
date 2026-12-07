import type { AuswertungErgebnis, AuswertungKennzahl } from '@/api/typen'
import { formatDatum, formatEuro, formatProzent, formatZahl } from '@/lib/format'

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

/** „28.10.“ aus „2026-10-28“: kurzes Datum für Listenzeilen, das Jahr steht im Tooltip. */
export function kurzDatum(iso: string): string {
  return formatDatum(iso).slice(0, 6)
}

/** Tage von `heute` (lokales Datum) bis zum Datum „JJJJ-MM-TT“. */
export function tageBis(iso: string, heute: Date): number {
  const [j, m, t] = iso.split('-').map(Number)
  const von = Date.UTC(heute.getFullYear(), heute.getMonth(), heute.getDate())
  return Math.round((Date.UTC(j, m - 1, t) - von) / 86_400_000)
}

/** Beträge und Rechnungsnummer für Tooltips: „Rechnung 2026-48817 · 264,00 €“. */
export function belegKurz(e: { rechnungsnummer?: string | null; brutto?: number | null }): string {
  return [e.rechnungsnummer ? `Rechnung ${e.rechnungsnummer}` : null, e.brutto != null ? formatEuro(e.brutto) : null]
    .filter(Boolean)
    .join(' · ')
}

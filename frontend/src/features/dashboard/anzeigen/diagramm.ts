import { useState } from 'react'
import type { AuswertungKennzahl } from '@/api/typen'
import { formatZahl } from '@/lib/format'

/** Länger als das darf ein Diagramm nicht animieren. */
export const ANIMATION_MS = 300

/** Breite der Y-Achse; die Legende unter dem Balkendiagramm rückt um genau so viel ein. */
export const ACHSE_BREITE = 56

/** Beschriftung der Y-Achse: Belegzahlen ohne, Beträge mit „€“ („1.500 €“). */
export function achsenWert(kennzahl: AuswertungKennzahl): (wert: number) => string {
  return kennzahl === 'Anzahl' ? (w) => formatZahl(w, 0) : (w) => `${formatZahl(w, 0)} €`
}

const animiert = new Set<string>()

function bewegungReduziert(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/**
 * Animiert ein Diagramm nur beim ersten Erscheinen in der Sitzung (je `schluessel`), nicht bei jedem Neuladen,
 * Zeitraumwechsel oder Umschalten der Ansicht – und nie bei „Bewegung reduzieren“.
 */
export function useErsteAnimation(schluessel: string): boolean {
  const [aktiv] = useState(() => {
    if (animiert.has(schluessel) || bewegungReduziert()) return false
    animiert.add(schluessel)
    return true
  })
  return aktiv
}

/**
 * Runde Achsenschritte (1, 2, 2,5 oder 5 mal einer Zehnerpotenz) für höchstens vier Abschnitte über 0, z. B. bis
 * 3.400 → 0, 1.000, 2.000, 3.000, 4.000. Mit negativen Werten (Gutschriften) `undefined`: dann rechnet recharts selbst.
 */
export function runderAchse(
  werte: readonly number[],
  ganzzahlig = false,
): { domain: [number, number]; ticks: number[] } | undefined {
  if (werte.some((w) => w < 0)) return undefined
  const max = Math.max(0, ...werte)
  if (max === 0) return { domain: [0, 1], ticks: [0, 1] }
  const roh = max / 4
  const potenz = 10 ** Math.floor(Math.log10(roh))
  let schritt = [1, 2, 2.5, 5, 10].map((f) => f * potenz).find((s) => s >= roh) ?? 10 * potenz
  if (ganzzahlig) schritt = Math.max(1, Math.ceil(schritt))
  const oben = Math.ceil(max / schritt) * schritt
  const ticks = Array.from({ length: Math.round(oben / schritt) + 1 }, (_, i) => Math.round(i * schritt * 100) / 100)
  return { domain: [0, oben], ticks }
}

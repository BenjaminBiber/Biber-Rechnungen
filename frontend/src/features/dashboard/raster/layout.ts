import type { CSSProperties } from 'react'
import type { Kachel, KachelLayout } from '@/api/typen'
import { kachelRegeln } from '../regeln'

/** Kacheln in Lesereihenfolge: zeilenweise von oben nach unten, innerhalb einer Zeile von links nach rechts. */
export function lesereihenfolge(kacheln: readonly Kachel[]): Kachel[] {
  return [...kacheln].sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x)
}

/** Maße des 12er-Rasters am Desktop in Pixeln: Zeilenhöhe und Abstand (lesend per CSS, im Editor per Raster-Bibliothek). */
export const RASTER_ZEILE = 56
export const RASTER_ABSTAND = 16

/** Größe einer Kachel in Pixeln, wenn das Raster `rasterBreite` breit ist. */
export function kachelGroesse({ b, h }: KachelLayout, rasterBreite: number): { breite: number; hoehe: number } {
  const { spalten } = kachelRegeln.layout
  const spalte = (rasterBreite - (spalten - 1) * RASTER_ABSTAND) / spalten
  return {
    breite: Math.round(b * spalte + (b - 1) * RASTER_ABSTAND),
    hoehe: h * RASTER_ZEILE + (h - 1) * RASTER_ABSTAND,
  }
}

/** Platz im 12er-Raster als CSS-Grid-Linien (Layout zählt ab 0, CSS ab 1). */
export function rasterPosition({ x, y, b, h }: KachelLayout): CSSProperties {
  return { gridColumn: `${x + 1} / span ${b}`, gridRow: `${y + 1} / span ${h}` }
}

/** Spalten des kompakten Rasters (schmaler Raster-Container). */
export const KOMPAKT_SPALTEN = 6

/**
 * Breite einer Kachel im kompakten 6er-Raster aus ihrer gespeicherten Breite im 12er-Raster: bis 3 ein Drittel,
 * 4–6 die Hälfte, ab 7 die volle Breite. So stehen schmale Kennzahlen zu dritt in einer Reihe statt gekürzt zu sechst.
 */
export function kompaktSpalten(b: number): number {
  if (b <= 3) return 2
  if (b <= 6) return 3
  return KOMPAKT_SPALTEN
}

/** Platz im kompakten Raster: nur Spannweite und gespeicherte Höhe; die Kacheln fließen in Lesereihenfolge. */
export function kompaktPosition({ b, h }: KachelLayout): CSSProperties {
  return { gridColumn: `span ${kompaktSpalten(b)}`, gridRow: `span ${h}` }
}

/**
 * Beide Plätze als CSS-Variablen. Inline-Styles lassen sich von einer Container-Query nicht überschreiben;
 * das Stylesheet (`.dashboard-raster`) wählt deshalb je nach Breite des Raster-Containers die passende Variable.
 */
export function rasterVariablen(layout: KachelLayout): Record<`--${string}`, string> {
  const raster = rasterPosition(layout)
  const kompakt = kompaktPosition(layout)
  return {
    '--raster-spalte': String(raster.gridColumn),
    '--raster-zeile': String(raster.gridRow),
    '--kompakt-spalte': String(kompakt.gridColumn),
    '--kompakt-zeile': String(kompakt.gridRow),
  }
}

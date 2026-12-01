import type { CSSProperties } from 'react'
import type { Kachel, KachelLayout } from '@/api/typen'

/** Kacheln in Lesereihenfolge: zeilenweise von oben nach unten, innerhalb einer Zeile von links nach rechts. */
export function lesereihenfolge(kacheln: readonly Kachel[]): Kachel[] {
  return [...kacheln].sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x)
}

/** Platz im 12er-Raster als CSS-Grid-Linien (Layout zählt ab 0, CSS ab 1). */
export function rasterPosition({ x, y, b, h }: KachelLayout): CSSProperties {
  return { gridColumn: `${x + 1} / span ${b}`, gridRow: `${y + 1} / span ${h}` }
}

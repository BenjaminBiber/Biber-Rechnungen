import type { Kachel } from '@/api/typen'
import { lesereihenfolge } from '../raster/layout'

/**
 * Reihenfolge des Handy-Dashboards. Das Handy zeigt die Kacheln einspaltig in Lesereihenfolge (`lesereihenfolge`);
 * umsortiert wird deshalb in dieser Liste, und das Layout wird danach als Stapel geschrieben: jede Kachel links
 * (x = 0), eine unter der anderen. Breite und Höhe bleiben, damit nichts verloren geht, falls das Dashboard später
 * wieder am Desktop erscheint.
 */
export function stapeln(reihenfolge: readonly Kachel[]): Kachel[] {
  let y = 0
  return reihenfolge.map((k) => {
    const layout = { ...k.layout, x: 0, y }
    y += k.layout.h
    return { ...k, layout }
  })
}

/** Platz der Kachel `id` in der Lesereihenfolge (ab 0); -1, wenn es sie nicht gibt. */
export function platzVon(kacheln: readonly Kachel[], id: string): number {
  return lesereihenfolge(kacheln).findIndex((k) => k.id === id)
}

/**
 * Setzt die Kachel `id` in der Lesereihenfolge auf Platz `ziel` (ab 0, auf die Liste begrenzt) und stapelt neu.
 * Ändert sich ihr Platz nicht, kommen die Kacheln unverändert zurück – der Entwurf gilt dann nicht als geändert.
 */
export function umsortieren(kacheln: Kachel[], id: string, ziel: number): Kachel[] {
  const liste = lesereihenfolge(kacheln)
  const alt = liste.findIndex((k) => k.id === id)
  const neu = Math.min(Math.max(ziel, 0), liste.length - 1)
  if (alt < 0 || alt === neu) return kacheln
  const [kachel] = liste.splice(alt, 1)
  liste.splice(neu, 0, kachel)
  return stapeln(liste)
}

/** Text der Ansage nach dem Umsortieren auf dem Handy, z. B. „Platz 2 von 6“. */
export function platzText(kacheln: readonly Kachel[], id: string): string {
  return `Platz ${platzVon(kacheln, id) + 1} von ${kacheln.length}`
}

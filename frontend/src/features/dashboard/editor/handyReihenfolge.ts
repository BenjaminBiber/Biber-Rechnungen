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

/** Platz einer Kachel in der Liste des Handys: Oberkante und Höhe in Pixeln. */
export type Kasten = { oben: number; hoehe: number }

/**
 * Stelle (0 … Anzahl), vor der eine gezogene Kachel eingefügt würde: vor der ersten Kachel, deren Mitte unter dem
 * Zeiger liegt, sonst am Ende. `kaesten` sind die Plätze der Kacheln in Lesereihenfolge, in denselben Koordinaten
 * wie `y`.
 */
export function einfuegestelle(kaesten: readonly Kasten[], y: number): number {
  const stelle = kaesten.findIndex(({ oben, hoehe }) => y < oben + hoehe / 2)
  return stelle < 0 ? kaesten.length : stelle
}

/** Platz (ab 0), den die Kachel von Platz `alt` einnimmt, wenn sie vor der Stelle `einfuegen` abgelegt wird. */
export function platzNachEinfuegen(alt: number, einfuegen: number): number {
  return einfuegen > alt ? einfuegen - 1 : einfuegen
}

/**
 * Wohin die Kachel auf Platz `platz` ausweicht, während eine andere von Platz `von` auf Platz `nach` gezogen wird:
 * −1 um deren Höhe nach oben (sie rückt in die Lücke), +1 nach unten (sie macht Platz), 0 gar nicht.
 */
export function ausweichen(platz: number, von: number, nach: number): -1 | 0 | 1 {
  if (von < platz && platz <= nach) return -1
  if (nach <= platz && platz < von) return 1
  return 0
}

/**
 * Oberkante des Platzes, auf dem eine Kachel landet, die von Platz `von` auf Platz `nach` gezogen wird: Die Kacheln
 * dazwischen rücken um ihre Höhe samt `abstand` in die Lücke, die Kachel selbst an ihnen vorbei.
 */
export function zielOberkante(kaesten: readonly Kasten[], abstand: number, von: number, nach: number): number {
  let oben = kaesten[von].oben
  for (let i = von + 1; i <= nach; i++) oben += kaesten[i].hoehe + abstand
  for (let i = nach; i < von; i++) oben -= kaesten[i].hoehe + abstand
  return oben
}

/** Text der Ansage nach dem Umsortieren auf dem Handy, z. B. „Platz 2 von 6“. */
export function platzText(kacheln: readonly Kachel[], id: string): string {
  return `Platz ${platzVon(kacheln, id) + 1} von ${kacheln.length}`
}

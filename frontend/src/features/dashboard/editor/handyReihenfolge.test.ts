import { describe, expect, it } from 'vitest'
import type { Kachel } from '@/api/typen'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { lesereihenfolge } from '../raster/layout'
import {
  ausweichen,
  einfuegestelle,
  platzNachEinfuegen,
  platzText,
  platzVon,
  stapeln,
  umsortieren,
  zielOberkante,
} from './handyReihenfolge'

const mobil = (): Kachel[] => structuredClone(dashboards.find((d) => d.istMobil)!.kacheln)
const titel = (kacheln: Kachel[]) => lesereihenfolge(kacheln).map((k) => k.titel)

describe('Reihenfolge auf dem Handy', () => {
  it('stapeln: links, eine unter der anderen; Breite und Höhe bleiben', () => {
    const k = mobil()
    const gestapelt = stapeln(lesereihenfolge(k))
    let y = 0
    for (const kachel of gestapelt) {
      const vorher = k.find((v) => v.id === kachel.id)!
      expect(kachel.layout).toEqual({ x: 0, y, b: vorher.layout.b, h: vorher.layout.h })
      y += vorher.layout.h
    }
    expect(titel(gestapelt)).toEqual(titel(k))
  })

  it('umsortieren setzt eine Kachel auf einen neuen Platz, die anderen rücken nach', () => {
    const k = mobil()
    const vorher = titel(k)
    const erste = lesereihenfolge(k)[0]
    const nachher = umsortieren(k, erste.id, 2)
    expect(titel(nachher)).toEqual([vorher[1], vorher[2], vorher[0], ...vorher.slice(3)])
    expect(platzVon(nachher, erste.id)).toBe(2)
    expect(platzText(nachher, erste.id)).toBe(`Platz 3 von ${k.length}`)
    // Die Eingabe bleibt unverändert.
    expect(titel(k)).toEqual(vorher)
  })

  it('umsortieren begrenzt den Platz; derselbe Platz ändert nichts', () => {
    const k = mobil()
    const letzte = lesereihenfolge(k).at(-1)!
    expect(umsortieren(k, letzte.id, k.length + 3)).toBe(k)
    expect(umsortieren(k, letzte.id, k.length - 1)).toBe(k)
    expect(platzVon(umsortieren(k, letzte.id, -5), letzte.id)).toBe(0)
    expect(umsortieren(k, 'gibt-es-nicht', 0)).toBe(k)
  })

  it('Einfügestelle beim Ziehen: vor der ersten Kachel, deren Mitte unter dem Zeiger liegt', () => {
    // Drei Kacheln zu 100 px mit 14 px Abstand, die erste beginnt bei 200.
    const kaesten = [200, 314, 428].map((oben) => ({ oben, hoehe: 100 }))
    expect(einfuegestelle(kaesten, 0)).toBe(0)
    expect(einfuegestelle(kaesten, 249)).toBe(0)
    expect(einfuegestelle(kaesten, 250)).toBe(1)
    expect(einfuegestelle(kaesten, 363)).toBe(1)
    expect(einfuegestelle(kaesten, 364)).toBe(2)
    // Unter der Mitte der letzten Kachel: ans Ende.
    expect(einfuegestelle(kaesten, 478)).toBe(3)
    expect(einfuegestelle(kaesten, 9999)).toBe(3)
    expect(einfuegestelle([], 10)).toBe(0)
  })

  it('Ablegen direkt vor oder hinter dem alten Platz ändert nichts; sonst rückt die Kachel an die Einfügestelle', () => {
    const k = mobil()
    const dritte = lesereihenfolge(k)[2]
    // Die Stellen 2 (vor ihr) und 3 (hinter ihr) sind ihr eigener Platz.
    expect(platzNachEinfuegen(2, 2)).toBe(2)
    expect(platzNachEinfuegen(2, 3)).toBe(2)
    expect(umsortieren(k, dritte.id, platzNachEinfuegen(2, 3))).toBe(k)
    // Nach oben: die Stelle ist der neue Platz. Nach unten: einer weniger, weil die Kachel selbst wegfällt.
    expect(platzNachEinfuegen(2, 0)).toBe(0)
    expect(platzNachEinfuegen(2, 5)).toBe(4)
    expect(platzVon(umsortieren(k, dritte.id, platzNachEinfuegen(2, k.length)), dritte.id)).toBe(k.length - 1)
  })

  it('beim Ziehen weichen die Kacheln dazwischen aus; der Platzhalter steht dort, wo die Kachel landet', () => {
    // Vier Kacheln mit 14 px Abstand: 100, 60, 200 und 80 px hoch.
    const kaesten = [
      { oben: 16, hoehe: 100 },
      { oben: 130, hoehe: 60 },
      { oben: 204, hoehe: 200 },
      { oben: 418, hoehe: 80 },
    ]
    // Die erste nach ganz unten: alle anderen rücken nach oben, sie landet bündig mit der alten Unterkante.
    expect([0, 1, 2, 3].map((platz) => ausweichen(platz, 0, 3))).toEqual([0, -1, -1, -1])
    expect(zielOberkante(kaesten, 14, 0, 3)).toBe(418 + 80 - 100)
    // Die letzte auf den zweiten Platz: die zweite und dritte machen nach unten Platz.
    expect([0, 1, 2, 3].map((platz) => ausweichen(platz, 3, 1))).toEqual([0, 1, 1, 0])
    expect(zielOberkante(kaesten, 14, 3, 1)).toBe(130)
    // Am alten Platz bewegt sich nichts.
    expect([0, 1, 2, 3].map((platz) => ausweichen(platz, 2, 2))).toEqual([0, 0, 0, 0])
    expect(zielOberkante(kaesten, 14, 2, 2)).toBe(204)
  })
})

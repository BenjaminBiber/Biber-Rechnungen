import { describe, expect, it } from 'vitest'
import type { Kachel } from '@/api/typen'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { lesereihenfolge } from '../raster/layout'
import { platzText, platzVon, stapeln, umsortieren } from './handyReihenfolge'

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
})

import { describe, expect, it } from 'vitest'
import type { AuswertungAnzeige, Kachel, KachelLayout } from '@/api/typen'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { kachelRegeln } from '../regeln'
import {
  bewegen,
  groesseAendern,
  layoutUebernehmen,
  mindestgroesse,
  platzieren,
  rasterLayout,
  unten,
  verdichten,
} from './layoutBearbeiten'

const { spalten, maxHoehe } = kachelRegeln.layout

const fertig = (id: string, [x, y, b, h]: [number, number, number, number]): Kachel => ({
  id,
  titel: id,
  art: 'Fertig',
  layout: { x, y, b, h },
  auswertung: null,
  fertig: 'Skonto',
})

const auswertung = (
  id: string,
  anzeige: AuswertungAnzeige,
  [x, y, b, h]: [number, number, number, number],
): Kachel => ({
  ...structuredClone(dashboards[0].kacheln[0]),
  id,
  titel: id,
  layout: { x, y, b, h },
  auswertung: { ...dashboards[0].kacheln[0].auswertung!, anzeige },
})

const lage = (kacheln: readonly Kachel[]) => Object.fromEntries(kacheln.map((k) => [k.id, k.layout]))
const von = (kacheln: readonly Kachel[], id: string): KachelLayout => kacheln.find((k) => k.id === id)!.layout

function ueberlappen(a: KachelLayout, b: KachelLayout) {
  return a.x < b.x + b.b && b.x < a.x + a.b && a.y < b.y + b.h && b.y < a.y + a.h
}

/** Gültig im Sinne von `KachelRegeln`: im Raster, nicht kleiner als erlaubt, keine zwei Kacheln überlappend. */
function pruefeGueltig(kacheln: readonly Kachel[]) {
  for (const k of kacheln) {
    const min = mindestgroesse(k)
    const { x, y, b, h } = k.layout
    expect(x, k.id).toBeGreaterThanOrEqual(0)
    expect(y, k.id).toBeGreaterThanOrEqual(0)
    expect(x + b, k.id).toBeLessThanOrEqual(spalten)
    expect(b, k.id).toBeGreaterThanOrEqual(min.b)
    expect(h, k.id).toBeGreaterThanOrEqual(min.h)
    expect(h, k.id).toBeLessThanOrEqual(maxHoehe)
  }
  for (const [i, a] of kacheln.entries())
    for (const b of kacheln.slice(i + 1))
      expect(ueberlappen(a.layout, b.layout), `${a.id} überlappt ${b.id}`).toBe(false)
}

/** Einfacher, reproduzierbarer Zufall (mulberry32). */
function zufall(saat: number) {
  return () => {
    saat = (saat + 0x6d2b79f5) | 0
    let t = Math.imul(saat ^ (saat >>> 15), 1 | saat)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('layoutBearbeiten', () => {
  it('mindestgroesse: Fertigkacheln und je Anzeigeart aus den Regeln', () => {
    expect(mindestgroesse(fertig('f', [0, 0, 4, 4]))).toEqual({ b: 3, h: 3 })
    expect(mindestgroesse(auswertung('z', 'Zahl', [0, 0, 2, 2]))).toEqual({ b: 2, h: 2 })
    expect(mindestgroesse(auswertung('b', 'Balken', [0, 0, 4, 3]))).toEqual({ b: 4, h: 3 })
  })

  it('verdichten schließt Lücken nach oben, behält die Reihenfolge und ändert die Eingabe nicht', () => {
    const kacheln = [fertig('unten', [0, 9, 4, 3]), fertig('oben', [4, 2, 4, 3])]
    const vorher = structuredClone(kacheln)
    const ergebnis = verdichten(kacheln)
    expect(ergebnis.map((k) => k.id)).toEqual(['unten', 'oben'])
    expect(lage(ergebnis)).toEqual({ unten: { x: 0, y: 0, b: 4, h: 3 }, oben: { x: 4, y: 0, b: 4, h: 3 } })
    expect(kacheln).toEqual(vorher)
  })

  it('verdichten ändert eine schon dichte Anordnung nicht', () => {
    const ueberblick = dashboards[0].kacheln
    expect(verdichten(ueberblick)).toEqual(ueberblick)
  })

  it('unten: erste freie Zeile', () => {
    expect(unten([])).toBe(0)
    expect(unten([fertig('a', [0, 0, 4, 3]), fertig('b', [4, 2, 4, 5])])).toBe(7)
  })

  it('rasterLayout: Mindestgröße und Höchsthöhe je Kachel', () => {
    expect(rasterLayout([auswertung('z', 'Zahl', [1, 2, 3, 4])])).toEqual([
      { i: 'z', x: 1, y: 2, w: 3, h: 4, minW: 2, minH: 2, maxH: maxHoehe },
    ])
  })

  it('layoutUebernehmen übernimmt Lage und Größe aus dem Raster und verdichtet', () => {
    const kacheln = [fertig('a', [0, 0, 4, 3]), fertig('b', [4, 0, 4, 3])]
    const ergebnis = layoutUebernehmen(kacheln, [
      { i: 'a', x: 0, y: 3, w: 4, h: 3 },
      { i: 'b', x: 6, y: 0, w: 6, h: 4 },
      { i: 'unbekannt', x: 0, y: 0, w: 1, h: 1 },
    ])
    expect(lage(ergebnis)).toEqual({ a: { x: 0, y: 0, b: 4, h: 3 }, b: { x: 6, y: 0, b: 6, h: 4 } })
  })

  describe('bewegen', () => {
    const kacheln = [fertig('a', [0, 0, 4, 3]), fertig('b', [4, 0, 4, 3]), fertig('c', [0, 3, 4, 3])]

    it('verschiebt nach rechts in freien Platz und ändert die Eingabe nicht', () => {
      const vorher = structuredClone(kacheln)
      const ergebnis = bewegen(kacheln, 'b', 2, 0)
      expect(von(ergebnis, 'b')).toEqual({ x: 6, y: 0, b: 4, h: 3 })
      expect(kacheln).toEqual(vorher)
    })

    it('an der Grenze bleibt die Anordnung gleich', () => {
      expect(bewegen(kacheln, 'a', -1, 0)).toEqual(kacheln)
      expect(bewegen(kacheln, 'a', 0, -1)).toEqual(kacheln)
      const rechts = [fertig('r', [8, 0, 4, 3])]
      expect(bewegen(rechts, 'r', 1, 0)).toEqual(rechts)
    })

    it('nach unten tauscht mit der Kachel darunter', () => {
      const ergebnis = bewegen(kacheln, 'a', 0, 1)
      expect(von(ergebnis, 'c')).toEqual({ x: 0, y: 0, b: 4, h: 3 })
      expect(von(ergebnis, 'a')).toEqual({ x: 0, y: 3, b: 4, h: 3 })
    })

    it('an einer breiteren Kachel vorbei: die Kachel landet darunter, die übrigen behalten ihre Plätze', () => {
      const ueberblick = verdichten(dashboards[0].kacheln)
      const lage = (ks: Kachel[], titel: string) => ks.find((k) => k.titel === titel)!.layout
      // „Kosten“ (0, 0) steht über dem breiten Diagramm (0, 3, Breite 8, Höhe 6).
      const runter = bewegen(ueberblick, ueberblick[0].id, 0, 1)
      expect(runter[0].layout).toEqual({ x: 0, y: 9, b: 2, h: 3 })
      // Das Diagramm und die Liste daneben tauschen dabei nicht die Plätze.
      for (const titel of ['Gesamtkosten pro Monat', 'Top-Korrespondenten', 'Offen und überfällig', 'Skonto'])
        expect(lage(runter, titel), titel).toEqual(lage(ueberblick, titel))
    })

    it('hin und zurück ergibt dieselbe Anordnung', () => {
      const ueberblick = verdichten(dashboards[0].kacheln)
      let bewegt = 0
      for (const k of ueberblick) {
        const runter = bewegen(ueberblick, k.id, 0, 1)
        // Die unterste Kachel einer Spalte kann nicht tiefer; dann ist „hoch“ kein Rückweg.
        if (JSON.stringify(runter) === JSON.stringify(ueberblick)) continue
        bewegt++
        expect(bewegen(runter, k.id, 0, -1), k.titel).toEqual(ueberblick)
      }
      expect(bewegt).toBeGreaterThan(5)
      const rechts = bewegen(ueberblick, ueberblick[0].id, 1, 0)
      expect(rechts).not.toEqual(ueberblick)
      expect(bewegen(rechts, ueberblick[0].id, -1, 0)).toEqual(ueberblick)
    })

    it('unbekannte ID ändert nichts', () => {
      expect(bewegen(kacheln, 'gibt-es-nicht', 1, 0)).toEqual(kacheln)
    })
  })

  describe('groesseAendern', () => {
    it('breiter schiebt die Kachel daneben nach unten', () => {
      const kacheln = [fertig('a', [0, 0, 4, 3]), fertig('b', [4, 0, 4, 3])]
      const ergebnis = groesseAendern(kacheln, 'a', 2, 0)
      expect(von(ergebnis, 'a')).toEqual({ x: 0, y: 0, b: 6, h: 3 })
      expect(von(ergebnis, 'b')).toEqual({ x: 4, y: 3, b: 4, h: 3 })
    })

    it('höher schiebt die Kachel darunter nach unten', () => {
      const kacheln = [fertig('a', [0, 0, 4, 3]), fertig('c', [0, 3, 4, 3])]
      const ergebnis = groesseAendern(kacheln, 'a', 0, 2)
      expect(von(ergebnis, 'a')).toEqual({ x: 0, y: 0, b: 4, h: 5 })
      expect(von(ergebnis, 'c')).toEqual({ x: 0, y: 5, b: 4, h: 3 })
    })

    it('Grenzen: nicht über den rechten Rand, nicht unter die Mindestgröße, nicht höher als 24', () => {
      const rechts = [fertig('r', [9, 0, 3, 3])]
      expect(groesseAendern(rechts, 'r', 1, 0)).toEqual(rechts)
      expect(groesseAendern(rechts, 'r', -1, 0)).toEqual(rechts)
      expect(groesseAendern(rechts, 'r', 0, -1)).toEqual(rechts)
      const hoch = [fertig('h', [0, 0, 4, maxHoehe])]
      expect(groesseAendern(hoch, 'h', 0, 1)).toEqual(hoch)
    })
  })

  describe('platzieren', () => {
    it('setzt Lage und Größe und schiebt Kollisionen nach unten', () => {
      const kacheln = [fertig('a', [0, 0, 4, 3]), fertig('b', [4, 0, 4, 3])]
      const ergebnis = platzieren(kacheln, 'b', { x: 0, y: 0, b: 6, h: 4 })
      expect(von(ergebnis, 'b')).toEqual({ x: 0, y: 0, b: 6, h: 4 })
      expect(von(ergebnis, 'a')).toEqual({ x: 0, y: 4, b: 4, h: 3 })
    })

    it('hält die Grenzen ein', () => {
      const kacheln = [auswertung('z', 'Zahl', [0, 0, 2, 2])]
      expect(von(platzieren(kacheln, 'z', { x: 11, y: -3, b: 4, h: 1 }), 'z')).toEqual({ x: 8, y: 0, b: 4, h: 2 })
      expect(von(platzieren(kacheln, 'z', { x: -2, y: 0, b: 20, h: 40 }), 'z')).toEqual({
        x: 0,
        y: 0,
        b: spalten,
        h: maxHoehe,
      })
    })
  })

  describe('Eigenschaft: jede Operation auf den Standard-Dashboards bleibt gültig', () => {
    for (const dashboard of dashboards) {
      it(dashboard.name, () => {
        const start = verdichten(dashboard.kacheln)
        pruefeGueltig(start)
        for (const k of start) {
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
            [5, 3],
          ])
            pruefeGueltig(bewegen(start, k.id, dx, dy))
          for (const [db, dh] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
            [12, 30],
          ])
            pruefeGueltig(groesseAendern(start, k.id, db, dh))
          pruefeGueltig(platzieren(start, k.id, { x: 6, y: 1, b: 6, h: 6 }))
        }

        // Lange Folgen zufälliger Schritte, wie beim Bearbeiten mit Maus und Tastatur.
        const naechste = zufall(dashboard.version * 7919 + start.length)
        let kacheln = start
        for (let schritt = 0; schritt < 400; schritt++) {
          const id = kacheln[Math.floor(naechste() * kacheln.length)].id
          const a = Math.floor(naechste() * 7) - 3
          const b = Math.floor(naechste() * 7) - 3
          const art = Math.floor(naechste() * 4)
          if (art === 0) kacheln = bewegen(kacheln, id, a, b)
          else if (art === 1) kacheln = groesseAendern(kacheln, id, a, b)
          else if (art === 2)
            kacheln = platzieren(kacheln, id, { x: a + 3, y: b + 3, b: Math.abs(a) * 3, h: Math.abs(b) * 4 })
          else
            kacheln = layoutUebernehmen(
              kacheln,
              rasterLayout(kacheln).map((l) => (l.i === id ? { ...l, x: Math.max(0, l.x + a), y: l.y + b } : l)),
            )
          pruefeGueltig(kacheln)
        }
      })
    }
  })
})

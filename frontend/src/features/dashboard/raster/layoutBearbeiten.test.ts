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
  verschieben,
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

  describe('verschieben', () => {
    // Zwei volle Zeilen: vier Kacheln zu je drei Spalten, darunter eine breite und eine schmale.
    const zeilen = [
      fertig('a', [0, 0, 3, 3]),
      fertig('b', [3, 0, 3, 3]),
      fertig('c', [6, 0, 3, 3]),
      fertig('d', [9, 0, 3, 3]),
      fertig('e', [0, 3, 9, 3]),
      fertig('f', [9, 3, 3, 3]),
    ]

    it('alte Zeile rückt auf und teilt sich den Platz; am Ziel rutscht nach unten, was überlappt', () => {
      const vorher = structuredClone(zeilen)
      const ergebnis = verschieben(zeilen, 'c', { x: 0, y: 3 })
      expect(lage(ergebnis)).toEqual({
        a: { x: 0, y: 0, b: 4, h: 3 },
        b: { x: 4, y: 0, b: 4, h: 3 },
        d: { x: 8, y: 0, b: 4, h: 3 },
        c: { x: 0, y: 3, b: 3, h: 3 },
        // „f“ überlappt nicht, bleibt in der Zeile und rückt neben „c“; „e“ rutscht darunter.
        f: { x: 3, y: 3, b: 3, h: 3 },
        e: { x: 0, y: 6, b: 9, h: 3 },
      })
      expect(ergebnis.map((k) => k.id)).toEqual(zeilen.map((k) => k.id))
      expect(zeilen).toEqual(vorher)
    })

    it('verteilt nur den Platz der Kachel: was vorher frei war, bleibt frei', () => {
      const kacheln = [fertig('a', [0, 0, 3, 3]), fertig('b', [3, 0, 3, 3]), fertig('c', [6, 0, 3, 3])]
      const ergebnis = verschieben(kacheln, 'b', { x: 0, y: 3 })
      expect(lage(ergebnis)).toEqual({
        a: { x: 0, y: 0, b: 5, h: 3 },
        c: { x: 5, y: 0, b: 4, h: 3 },
        b: { x: 0, y: 3, b: 3, h: 3 },
      })
    })

    it('rückt von unten etwas in den alten Platz nach, wird in der Zeile nichts breiter', () => {
      const kacheln = [fertig('a', [0, 0, 4, 3]), fertig('b', [4, 0, 4, 3]), fertig('c', [0, 3, 4, 3])]
      const ergebnis = verschieben(kacheln, 'a', { x: 0, y: 6 })
      expect(lage(ergebnis)).toEqual({
        c: { x: 0, y: 0, b: 4, h: 3 },
        b: { x: 4, y: 0, b: 4, h: 3 },
        a: { x: 0, y: 3, b: 4, h: 3 },
      })
    })

    it('in der eigenen Zeile ändert sich nur die Reihenfolge, sobald die Kante über die Mitte der Nachbarin reicht', () => {
      // Eine Spalte nach rechts: die rechte Kante (4) erreicht die Mitte von „b“ (4,5) noch nicht.
      expect(verschieben(zeilen, 'a', { x: 1, y: 0 })).toEqual(zeilen)
      const rechts = verschieben(zeilen, 'a', { x: 2, y: 0 })
      expect(von(rechts, 'b').x).toBe(0)
      expect(von(rechts, 'a').x).toBe(3)
      expect(von(rechts, 'c').x).toBe(6)
      // Ganz nach rechts gezogen: hinter alle anderen, die Breiten bleiben.
      const ende = verschieben(zeilen, 'a', { x: 9, y: 0 })
      expect(['b', 'c', 'd', 'a'].map((id) => von(ende, id))).toEqual([
        { x: 0, y: 0, b: 3, h: 3 },
        { x: 3, y: 0, b: 3, h: 3 },
        { x: 6, y: 0, b: 3, h: 3 },
        { x: 9, y: 0, b: 3, h: 3 },
      ])
      expect(verschieben(ende, 'a', { x: 0, y: 0 })).toEqual(zeilen)
    })

    it('schließt Lücken, die eine Größenänderung gelassen hat', () => {
      const kacheln = [fertig('a', [0, 0, 3, 3]), fertig('b', [6, 0, 3, 3]), fertig('c', [0, 3, 3, 3])]
      // „c“ wandert in die erste Zeile ans Ende; „b“ rückt dabei an „a“ heran.
      const ergebnis = verschieben(kacheln, 'c', { x: 9, y: 0 })
      expect(lage(ergebnis)).toEqual({
        a: { x: 0, y: 0, b: 3, h: 3 },
        b: { x: 3, y: 0, b: 3, h: 3 },
        c: { x: 6, y: 0, b: 3, h: 3 },
      })
    })

    it('eine Kachel allein in ihrer Zeile rückt an den linken Rand', () => {
      const allein = [fertig('a', [0, 0, 12, 3]), fertig('b', [0, 3, 4, 3])]
      expect(verschieben(allein, 'b', { x: 6, y: 3 })).toEqual(allein)
    })

    it('unbekannte ID ändert nichts', () => {
      expect(verschieben(zeilen, 'gibt-es-nicht', { x: 1, y: 1 })).toEqual(zeilen)
    })
  })

  describe('bewegen', () => {
    const kacheln = [fertig('a', [0, 0, 4, 3]), fertig('b', [4, 0, 4, 3]), fertig('c', [0, 3, 4, 3])]

    it('nach rechts tauscht mit der Nachbarin in der Zeile und ändert die Eingabe nicht', () => {
      const vorher = structuredClone(kacheln)
      const ergebnis = bewegen(kacheln, 'a', 1, 0)
      expect(von(ergebnis, 'b')).toEqual({ x: 0, y: 0, b: 4, h: 3 })
      expect(von(ergebnis, 'a')).toEqual({ x: 4, y: 0, b: 4, h: 3 })
      expect(kacheln).toEqual(vorher)
      expect(bewegen(ergebnis, 'a', -1, 0)).toEqual(kacheln)
    })

    it('an der Grenze bleibt die Anordnung gleich', () => {
      expect(bewegen(kacheln, 'a', -1, 0)).toEqual(kacheln)
      expect(bewegen(kacheln, 'a', 0, -1)).toEqual(kacheln)
      // Die letzte Kachel der Zeile geht nicht weiter nach rechts: der freie Platz dahinter wäre eine Lücke.
      expect(bewegen(kacheln, 'b', 1, 0)).toEqual(kacheln)
      const rechts = [fertig('r', [8, 0, 4, 3])]
      expect(bewegen(rechts, 'r', 1, 0)).toEqual(rechts)
    })

    it('nach unten tauscht mit der Kachel darunter', () => {
      const ergebnis = bewegen(kacheln, 'a', 0, 1)
      expect(von(ergebnis, 'c')).toEqual({ x: 0, y: 0, b: 4, h: 3 })
      expect(von(ergebnis, 'a')).toEqual({ x: 0, y: 3, b: 4, h: 3 })
      expect(bewegen(ergebnis, 'a', 0, -1)).toEqual(kacheln)
    })

    it('nach unten aus einer vollen Zeile: die Zeile füllt sich, die Kachel beginnt die nächste', () => {
      const ueberblick = verdichten(dashboards[0].kacheln)
      const lageVon = (ks: Kachel[], titel: string) => ks.find((k) => k.titel === titel)!.layout
      // „Kosten“ (0, 0) steht über dem breiten Diagramm (0, 3, Breite 8, Höhe 6), daneben die Rangliste.
      const runter = bewegen(ueberblick, ueberblick[0].id, 0, 1)
      expect(runter[0].layout).toEqual({ x: 0, y: 3, b: 2, h: 3 })
      // Die fünf übrigen Kennzahlen teilen sich die zwölf Spalten.
      const kennzahlen = runter.filter((k) => k.layout.y === 0).sort((p, q) => p.layout.x - q.layout.x)
      expect(kennzahlen.map((k) => k.layout.b)).toEqual([3, 3, 2, 2, 2])
      expect(kennzahlen.map((k) => k.layout.x)).toEqual([0, 3, 6, 8, 10])
      // Die Rangliste überlappt nicht und rückt neben die Kachel; das Diagramm rutscht unter beide.
      expect(lageVon(runter, 'Top-Korrespondenten')).toEqual({ x: 2, y: 3, b: 4, h: 6 })
      expect(lageVon(runter, 'Gesamtkosten pro Monat')).toEqual({ x: 0, y: 9, b: 8, h: 6 })
    })

    it('die letzte Zeile: nach unten bekommt die Kachel eine eigene Zeile, allein geht es nicht tiefer', () => {
      const zeile = [fertig('a', [0, 0, 6, 3]), fertig('b', [6, 0, 6, 3])]
      const ergebnis = bewegen(zeile, 'b', 0, 1)
      expect(lage(ergebnis)).toEqual({ a: { x: 0, y: 0, b: 12, h: 3 }, b: { x: 0, y: 3, b: 6, h: 3 } })
      expect(bewegen(ergebnis, 'b', 0, 1)).toEqual(ergebnis)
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

    it('schmaler lässt den Platz frei: die Kachel daneben rückt nicht nach', () => {
      const kacheln = [fertig('a', [0, 0, 6, 3]), fertig('b', [6, 0, 6, 3])]
      const ergebnis = groesseAendern(kacheln, 'a', -2, 0)
      expect(lage(ergebnis)).toEqual({ a: { x: 0, y: 0, b: 4, h: 3 }, b: { x: 6, y: 0, b: 6, h: 3 } })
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
    it('neue Größe: Kollisionen rutschen nach unten, frei gewordener Platz bleibt frei', () => {
      const kacheln = [fertig('a', [0, 0, 4, 3]), fertig('b', [4, 0, 4, 3]), fertig('c', [8, 0, 4, 3])]
      const breiter = platzieren(kacheln, 'a', { x: 0, y: 0, b: 6, h: 4 })
      expect(lage(breiter)).toEqual({
        a: { x: 0, y: 0, b: 6, h: 4 },
        b: { x: 4, y: 4, b: 4, h: 3 },
        c: { x: 8, y: 0, b: 4, h: 3 },
      })
      const schmaler = platzieren(kacheln, 'b', { x: 4, y: 0, b: 3, h: 3 })
      expect(von(schmaler, 'c')).toEqual({ x: 8, y: 0, b: 4, h: 3 })
    })

    it('neue Lage ist ein Verschieben: in der Zeile ändert sich die Reihenfolge', () => {
      const kacheln = [fertig('a', [0, 0, 4, 3]), fertig('b', [4, 0, 4, 3])]
      const ergebnis = platzieren(kacheln, 'b', { x: 0, y: 0, b: 6, h: 4 })
      expect(von(ergebnis, 'b')).toEqual({ x: 0, y: 0, b: 6, h: 4 })
      expect(von(ergebnis, 'a')).toEqual({ x: 6, y: 0, b: 4, h: 3 })
    })

    it('hält die Grenzen ein', () => {
      const kacheln = [auswertung('z', 'Zahl', [0, 0, 2, 2])]
      expect(von(platzieren(kacheln, 'z', { x: 0, y: -3, b: 4, h: 1 }), 'z')).toEqual({ x: 0, y: 0, b: 4, h: 2 })
      expect(von(platzieren(kacheln, 'z', { x: -2, y: 0, b: 20, h: 40 }), 'z')).toEqual({
        x: 0,
        y: 0,
        b: spalten,
        h: maxHoehe,
      })
      // Allein in der Zeile rückt die Kachel wieder an den linken Rand.
      expect(von(platzieren(kacheln, 'z', { x: 11, y: 0, b: 2, h: 2 }), 'z')).toEqual({ x: 0, y: 0, b: 2, h: 2 })
    })
  })

  describe('Eigenschaft: jede Operation auf den Standard-Dashboards bleibt gültig', () => {
    for (const dashboard of dashboards) {
      it(dashboard.istMobil ? 'Handy' : 'Desktop', () => {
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
          for (const ziel of [
            { x: 0, y: 0 },
            { x: 11, y: k.layout.y },
            { x: 5, y: 4 },
            { x: 3, y: 99 },
          ])
            pruefeGueltig(verschieben(start, k.id, ziel))
          // Die Standard-Dashboards stehen schon lückenlos: Loslassen am alten Platz ändert nichts.
          expect(verschieben(start, k.id, k.layout), k.titel).toEqual(start)
        }

        // Lange Folgen zufälliger Schritte, wie beim Bearbeiten mit Maus und Tastatur.
        const naechste = zufall(dashboard.version * 7919 + start.length)
        let kacheln = start
        for (let schritt = 0; schritt < 400; schritt++) {
          const id = kacheln[Math.floor(naechste() * kacheln.length)].id
          const a = Math.floor(naechste() * 7) - 3
          const b = Math.floor(naechste() * 7) - 3
          const art = Math.floor(naechste() * 5)
          if (art === 0) kacheln = bewegen(kacheln, id, a, b)
          else if (art === 1) kacheln = groesseAendern(kacheln, id, a, b)
          else if (art === 2)
            kacheln = platzieren(kacheln, id, { x: a + 3, y: b + 3, b: Math.abs(a) * 3, h: Math.abs(b) * 4 })
          else if (art === 3) kacheln = verschieben(kacheln, id, { x: a + 3, y: b * 4 + 6 })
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

import { describe, expect, it } from 'vitest'
import type { DashboardDefinition, Kachel } from '@/api/typen'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { kachelIds } from '@/mocks/fixtures/ids'
import { kachelRegeln } from '../regeln'
import { bewegen } from '../raster/layoutBearbeiten'
import {
  alsSpeichern,
  bearbeitungAus,
  bearbeitungReducer,
  dashboardName,
  entwurfAus,
  entwurfFehler,
  entwurfReducer,
  istGeaendert,
  kachelKopie,
  maxSchritte,
  type Bearbeitung,
  type Entwurf,
} from './entwurf'

const ueberblick = (): DashboardDefinition => structuredClone(dashboards[0])
const kachel = (entwurf: Entwurf, id: string) => entwurf.kacheln.find((k) => k.id === id)!

const neueFertigkachel: Kachel = {
  id: 'neu',
  titel: 'Skonto 2',
  art: 'Fertig',
  layout: { x: 0, y: 26, b: 4, h: 3 },
  auswertung: null,
  fertig: 'Skonto',
}

describe('Entwurf', () => {
  it('entwurfAus übernimmt die verdichteten Kacheln; ungeändert', () => {
    const entwurf = entwurfAus(ueberblick())
    expect(entwurf.kacheln).toEqual(dashboards[0].kacheln)
    expect(istGeaendert(entwurf)).toBe(false)
  })

  it('eine Basis mit Lücken gilt nach dem Verdichten nicht als geändert', () => {
    const basis = ueberblick()
    basis.kacheln = basis.kacheln.map((k) =>
      k.layout.y >= 8 ? { ...k, layout: { ...k.layout, y: k.layout.y + 3 } } : k,
    )
    const entwurf = entwurfAus(basis)
    expect(kachel(entwurf, kachelIds.skonto).layout.y).toBe(8)
    expect(istGeaendert(entwurf)).toBe(false)
  })

  it('dashboardName: es gibt nur das Desktop- und das Handy-Dashboard', () => {
    expect(dashboardName(dashboards[0])).toBe('Desktop-Dashboard')
    expect(dashboardName(dashboards[1])).toBe('Handy-Dashboard')
  })

  it('kachelHinzu hängt an und verdichtet', () => {
    const entwurf = entwurfReducer(entwurfAus(ueberblick()), { art: 'kachelHinzu', kachel: neueFertigkachel })
    expect(entwurf.kacheln).toHaveLength(dashboards[0].kacheln.length + 1)
    // Unter der letzten Reihe (Zeile 13, Höhe 4) ist ab Zeile 17 Platz.
    expect(kachel(entwurf, 'neu').layout).toEqual({ x: 0, y: 17, b: 4, h: 3 })
    expect(istGeaendert(entwurf)).toBe(true)
  })

  it('kachelAendern übernimmt Titel und Auswertung', () => {
    const vorher = entwurfAus(ueberblick())
    const top = kachel(vorher, kachelIds.topKorrespondenten)
    const entwurf = entwurfReducer(vorher, {
      art: 'kachelAendern',
      id: top.id,
      kachel: { ...top, titel: 'Top 5', auswertung: { ...top.auswertung!, limit: 3 } },
    })
    expect(kachel(entwurf, top.id)).toMatchObject({ titel: 'Top 5', auswertung: { limit: 3 }, layout: top.layout })
    expect(istGeaendert(entwurf)).toBe(true)
  })

  it('kachelAendern hebt eine zu kleine Kachel auf die Mindestgröße der neuen Anzeigeart', () => {
    const vorher = entwurfAus(ueberblick())
    const kosten = kachel(vorher, kachelIds.kosten)
    expect(kosten.layout).toEqual({ x: 0, y: 0, b: 2, h: 2 })
    const entwurf = entwurfReducer(vorher, {
      art: 'kachelAendern',
      id: kosten.id,
      kachel: { ...kosten, auswertung: { ...kosten.auswertung!, gruppierung: 'Monat', anzeige: 'Balken' } },
    })
    const { b, h } = kachelRegeln.layout.mindestgroesse.Balken
    expect(kachel(entwurf, kosten.id).layout).toMatchObject({ x: 0, y: 0, b, h })
    // Die Nachbarn rutschen weg statt zu überlappen.
    expect(kachel(entwurf, kachelIds.kostenJahr).layout.y).toBeGreaterThanOrEqual(h)
  })

  it('kachelLoeschen entfernt und verdichtet', () => {
    const vorher = entwurfAus(ueberblick())
    const entwurf = entwurfReducer(vorher, { art: 'kachelLoeschen', id: kachelIds.kostenProMonat })
    expect(entwurf.kacheln.some((k) => k.id === kachelIds.kostenProMonat)).toBe(false)
    // „Zu prüfen“ (Liste) stand unter dem Diagramm (0, 8) und rückt nach oben.
    expect(kachel(entwurf, kachelIds.zuPruefenListe).layout.y).toBe(2)
  })

  it('kacheln übernimmt das Ergebnis eines Layout-Helfers; hin und zurück ist ungeändert', () => {
    const vorher = entwurfAus(ueberblick())
    const hin = entwurfReducer(vorher, { art: 'kacheln', kacheln: bewegen(vorher.kacheln, kachelIds.kosten, 1, 0) })
    expect(istGeaendert(hin)).toBe(true)
    const zurueck = entwurfReducer(hin, { art: 'kacheln', kacheln: bewegen(hin.kacheln, kachelIds.kosten, -1, 0) })
    expect(istGeaendert(zurueck)).toBe(false)
  })

  it('zuruecksetzen übernimmt eine neue Basis', () => {
    const geaendert = entwurfReducer(entwurfAus(ueberblick()), { art: 'kachelLoeschen', id: kachelIds.kosten })
    const neueBasis = { ...ueberblick(), version: 7 }
    const entwurf = entwurfReducer(geaendert, { art: 'zuruecksetzen', basis: neueBasis })
    expect(entwurf.basis).toBe(neueBasis)
    expect(entwurf.kacheln).toEqual(neueBasis.kacheln)
    expect(istGeaendert(entwurf)).toBe(false)
  })

  it('alsSpeichern: Version der Basis und die Kacheln', () => {
    const basis = { ...ueberblick(), version: 4 }
    const entwurf = entwurfReducer(entwurfAus(basis), { art: 'kachelLoeschen', id: kachelIds.kosten })
    expect(alsSpeichern(entwurf)).toEqual({ version: 4, kacheln: entwurf.kacheln })
  })

  describe('entwurfFehler', () => {
    const { maxTitelLaenge, maxKacheln } = kachelRegeln.dashboard

    it('ohne Fehler leer', () => {
      expect(entwurfFehler(entwurfAus(ueberblick()))).toEqual([])
    })

    it('zu viele Kacheln', () => {
      const entwurf = entwurfAus(ueberblick())
      const kacheln = Array.from({ length: maxKacheln + 1 }, (_, i) => ({ ...neueFertigkachel, id: `k${i}` }))
      expect(entwurfFehler({ ...entwurf, kacheln })).toEqual([`Ein Dashboard hat höchstens ${maxKacheln} Kacheln.`])
    })

    it('Titel leer oder zu lang', () => {
      const entwurf = entwurfAus(ueberblick())
      const [erste, zweite, ...rest] = entwurf.kacheln
      const kacheln = [{ ...erste, titel: ' ' }, { ...zweite, titel: 'x'.repeat(maxTitelLaenge + 1) }, ...rest]
      expect(entwurfFehler({ ...entwurf, kacheln })).toEqual([
        'Eine Kachel hat keinen Titel.',
        `Der Titel einer Kachel darf höchstens ${maxTitelLaenge} Zeichen haben.`,
      ])
    })

    it('Regeln der Auswertung mit dem Titel der Kachel', () => {
      const entwurf = entwurfAus(ueberblick())
      const kacheln = entwurf.kacheln.map((k) =>
        k.id === kachelIds.kosten ? { ...k, auswertung: { ...k.auswertung!, anzeige: 'Linie' as const } } : k,
      )
      expect(entwurfFehler({ ...entwurf, kacheln })).toEqual([
        'Kosten: Die Anzeigeart „Linie“ passt nicht zur Gruppierung „Keine“.',
      ])
    })
  })
})

describe('Verlauf', () => {
  const titelAendern = (b: Bearbeitung, titel: string): Bearbeitung => {
    const k = kachel(b.entwurf, kachelIds.kosten)
    return bearbeitungReducer(b, { art: 'kachelAendern', id: k.id, kachel: { ...k, titel } })
  }

  it('rückgängig und wiederholen; eine neue Änderung leert „wiederholen“', () => {
    const start = bearbeitungAus(ueberblick())
    const bewegt = bearbeitungReducer(start, {
      art: 'kacheln',
      kacheln: bewegen(start.entwurf.kacheln, kachelIds.kosten, 1, 0),
    })
    expect(bewegt.zurueck).toHaveLength(1)
    const zurueck = bearbeitungReducer(bewegt, { art: 'rueckgaengig' })
    expect(zurueck.entwurf.kacheln).toEqual(start.entwurf.kacheln)
    expect(istGeaendert(zurueck.entwurf)).toBe(false)
    const wieder = bearbeitungReducer(zurueck, { art: 'wiederholen' })
    expect(wieder.entwurf.kacheln).toEqual(bewegt.entwurf.kacheln)

    const neu = titelAendern(zurueck, 'Ausgaben')
    expect(neu.vor).toEqual([])
    expect(bearbeitungReducer(neu, { art: 'wiederholen' })).toBe(neu)
  })

  it('Tippen im Titel ist ein Schritt; eine andere Änderung beginnt einen neuen', () => {
    let b = bearbeitungAus(ueberblick())
    for (const titel of ['K', 'Ko', 'Kos']) b = titelAendern(b, titel)
    expect(b.zurueck).toHaveLength(1)
    const k = kachel(b.entwurf, kachelIds.kosten)
    b = bearbeitungReducer(b, {
      art: 'kachelAendern',
      id: k.id,
      kachel: { ...k, auswertung: { ...k.auswertung!, vergleichVorjahr: !k.auswertung!.vergleichVorjahr } },
    })
    b = titelAendern(b, 'Kost')
    expect(b.zurueck).toHaveLength(3)
    expect(kachel(bearbeitungReducer(b, { art: 'rueckgaengig' }).entwurf, kachelIds.kosten).titel).toBe('Kos')
  })

  it('was nichts ändert, ist kein Schritt; zurücksetzen leert den Verlauf', () => {
    const start = bearbeitungAus(ueberblick())
    expect(bearbeitungReducer(start, { art: 'kacheln', kacheln: structuredClone(start.entwurf.kacheln) })).toBe(start)
    expect(bearbeitungReducer(start, { art: 'rueckgaengig' })).toBe(start)
    const geaendert = titelAendern(start, 'Neu')
    const zurueckgesetzt = bearbeitungReducer(geaendert, { art: 'zuruecksetzen', basis: ueberblick() })
    expect(zurueckgesetzt).toMatchObject({ zurueck: [], vor: [] })
  })

  it('höchstens maxSchritte Schritte', () => {
    let b = bearbeitungAus(ueberblick())
    const k = kachel(b.entwurf, kachelIds.kosten)
    for (let i = 0; i <= maxSchritte + 5; i++)
      b = bearbeitungReducer(b, {
        art: 'kachelAendern',
        id: k.id,
        kachel: { ...k, layout: { ...k.layout, h: 2 + (i % 2) } },
      })
    expect(b.zurueck).toHaveLength(maxSchritte)
  })

  it('kachelKopie: neue ID, Titel mit „(Kopie)“, ans Ende', () => {
    const entwurf = entwurfAus(ueberblick())
    const original = kachel(entwurf, kachelIds.kosten)
    const kopie = kachelKopie(original, entwurf.kacheln)
    expect(kopie.id).not.toBe(original.id)
    expect(kopie.titel).toBe('Kosten (Kopie)')
    expect(kopie.layout).toMatchObject({ x: original.layout.x, b: original.layout.b, h: original.layout.h })
    expect(kopie.layout.y).toBeGreaterThan(Math.max(...entwurf.kacheln.map((k) => k.layout.y)))
    expect(kopie.auswertung).toEqual(original.auswertung)
    expect(kopie.auswertung).not.toBe(original.auswertung)
  })
})

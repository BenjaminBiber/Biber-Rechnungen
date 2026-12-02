import { describe, expect, it } from 'vitest'
import type { DashboardDefinition, Kachel } from '@/api/typen'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { kachelIds } from '@/mocks/fixtures/ids'
import { kachelRegeln } from '../regeln'
import { bewegen } from '../raster/layoutBearbeiten'
import { alsSpeichern, entwurfAus, entwurfFehler, entwurfReducer, istGeaendert, type Entwurf } from './entwurf'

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
  it('entwurfAus übernimmt Name, Mobil und die verdichteten Kacheln; ungeändert', () => {
    const entwurf = entwurfAus(ueberblick())
    expect(entwurf).toMatchObject({ name: 'Überblick', istMobil: false })
    expect(entwurf.kacheln).toEqual(dashboards[0].kacheln)
    expect(istGeaendert(entwurf)).toBe(false)
  })

  it('eine Basis mit Lücken gilt nach dem Verdichten nicht als geändert', () => {
    const basis = ueberblick()
    basis.kacheln = basis.kacheln.map((k) =>
      k.layout.y >= 9 ? { ...k, layout: { ...k.layout, y: k.layout.y + 3 } } : k,
    )
    const entwurf = entwurfAus(basis)
    expect(kachel(entwurf, kachelIds.skonto).layout.y).toBe(9)
    expect(istGeaendert(entwurf)).toBe(false)
  })

  it('name und mobil', () => {
    let entwurf = entwurfReducer(entwurfAus(ueberblick()), { art: 'name', name: 'Neu' })
    expect(entwurf.name).toBe('Neu')
    expect(istGeaendert(entwurf)).toBe(true)
    entwurf = entwurfReducer(entwurf, { art: 'name', name: 'Überblick' })
    expect(istGeaendert(entwurf)).toBe(false)
    entwurf = entwurfReducer(entwurf, { art: 'mobil', istMobil: true })
    expect(entwurf.istMobil).toBe(true)
    expect(istGeaendert(entwurf)).toBe(true)
  })

  it('kachelHinzu hängt an und verdichtet', () => {
    const entwurf = entwurfReducer(entwurfAus(ueberblick()), { art: 'kachelHinzu', kachel: neueFertigkachel })
    expect(entwurf.kacheln).toHaveLength(dashboards[0].kacheln.length + 1)
    // Unter „Document Intelligence“ (0, 23, Höhe 3) ist ab Zeile 26 Platz.
    expect(kachel(entwurf, 'neu').layout).toEqual({ x: 0, y: 26, b: 4, h: 3 })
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
    expect(kosten.layout).toEqual({ x: 0, y: 0, b: 2, h: 3 })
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
    // „Zu prüfen“ (Liste) stand unter dem Diagramm (0, 9) und rückt nach oben.
    expect(kachel(entwurf, kachelIds.zuPruefenListe).layout.y).toBe(3)
  })

  it('kacheln übernimmt das Ergebnis eines Layout-Helfers; hin und zurück ist ungeändert', () => {
    const vorher = entwurfAus(ueberblick())
    const hin = entwurfReducer(vorher, { art: 'kacheln', kacheln: bewegen(vorher.kacheln, kachelIds.kosten, 1, 0) })
    expect(istGeaendert(hin)).toBe(true)
    const zurueck = entwurfReducer(hin, { art: 'kacheln', kacheln: bewegen(hin.kacheln, kachelIds.kosten, -1, 0) })
    expect(istGeaendert(zurueck)).toBe(false)
  })

  it('zuruecksetzen übernimmt eine neue Basis', () => {
    const geaendert = entwurfReducer(entwurfAus(ueberblick()), { art: 'name', name: 'Neu' })
    const neueBasis = { ...ueberblick(), name: 'Vom Server', version: 7 }
    const entwurf = entwurfReducer(geaendert, { art: 'zuruecksetzen', basis: neueBasis })
    expect(entwurf.basis).toBe(neueBasis)
    expect(entwurf.name).toBe('Vom Server')
    expect(istGeaendert(entwurf)).toBe(false)
  })

  it('alsSpeichern: Name getrimmt, Version der Basis', () => {
    const basis = { ...ueberblick(), version: 4 }
    const entwurf = entwurfReducer(entwurfAus(basis), { art: 'name', name: '  Mein Dashboard ' })
    expect(alsSpeichern(entwurf)).toEqual({
      name: 'Mein Dashboard',
      istMobil: false,
      version: 4,
      kacheln: entwurf.kacheln,
    })
  })

  describe('entwurfFehler', () => {
    const { maxNameLaenge, maxTitelLaenge, maxKacheln } = kachelRegeln.dashboard

    it('ohne Fehler leer', () => {
      expect(entwurfFehler(entwurfAus(ueberblick()))).toEqual([])
    })

    it('Name leer oder zu lang', () => {
      const entwurf = entwurfAus(ueberblick())
      expect(entwurfFehler({ ...entwurf, name: '   ' })).toEqual(['Der Name fehlt.'])
      expect(entwurfFehler({ ...entwurf, name: 'x'.repeat(maxNameLaenge + 1) })).toEqual([
        `Der Name darf höchstens ${maxNameLaenge} Zeichen haben.`,
      ])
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

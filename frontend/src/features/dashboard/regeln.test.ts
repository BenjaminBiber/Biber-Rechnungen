/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AuswertungKachel } from '@/api/typen'
import {
  erlaubteGruppierungen,
  istZeitachse,
  kachelRegeln,
  limitErlaubt,
  pruefeKachel,
  unterteilungErlaubt,
  vorjahrErlaubt,
} from './regeln'

const datei = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../../../docs/api/kachel-regeln.json'), 'utf8'),
) as unknown

const basis: AuswertungKachel = {
  kennzahl: 'Brutto',
  nebenkennzahl: null,
  gruppierung: 'Keine',
  unterteilung: null,
  zeitraum: 'Dashboard',
  vergleichVorjahr: false,
  limit: null,
  leereGruppeAusblenden: false,
  filter: {
    richtung: 'Eingang',
    belegarten: [],
    ansicht: 'Alle',
    zahlstatus: null,
    kategorieIds: [],
    korrespondentIds: [],
    tagIds: [],
  },
  anzeige: 'Zahl',
}

describe('Kachel-Regeln', () => {
  it('sind deckungsgleich mit docs/api/kachel-regeln.json', () => {
    expect(kachelRegeln).toEqual(datei)
  })

  it('erlaubte Gruppierungen je Anzeigeart', () => {
    expect(erlaubteGruppierungen('Zahl')).toEqual(['Keine'])
    expect(erlaubteGruppierungen('Linie')).toEqual(['Monat', 'Quartal', 'Jahr'])
    expect(istZeitachse('Quartal')).toBe(true)
    expect(istZeitachse('Kategorie')).toBe(false)
  })

  it('Unterteilung, Limit und Vorjahr', () => {
    expect(unterteilungErlaubt({ ...basis, anzeige: 'Balken', gruppierung: 'Monat' })).toBe(true)
    expect(unterteilungErlaubt({ ...basis, anzeige: 'Linie', gruppierung: 'Monat' })).toBe(false)
    expect(unterteilungErlaubt({ ...basis, anzeige: 'Balken', gruppierung: 'Tag' })).toBe(false)
    expect(limitErlaubt('Korrespondent')).toBe(true)
    expect(limitErlaubt('Monat')).toBe(false)
    expect(limitErlaubt('Keine')).toBe(false)
    expect(vorjahrErlaubt('Gesamt')).toBe(false)
    expect(vorjahrErlaubt('Jahr')).toBe(true)
  })

  it('pruefeKachel meldet dieselben Felder wie das Backend', () => {
    expect(pruefeKachel(basis)).toEqual({})
    expect(Object.keys(pruefeKachel({ ...basis, gruppierung: 'Monat' }))).toEqual(['anzeige'])
    expect(
      Object.keys(
        pruefeKachel({ ...basis, anzeige: 'Ring', gruppierung: 'Kategorie', kennzahl: 'DurchschnittBrutto' }),
      ),
    ).toEqual(['anzeige'])
    expect(Object.keys(pruefeKachel({ ...basis, nebenkennzahl: 'Brutto' }))).toEqual(['nebenkennzahl'])
    expect(Object.keys(pruefeKachel({ ...basis, zeitraum: 'Gesamt', vergleichVorjahr: true }))).toEqual([
      'vergleichVorjahr',
    ])
    expect(Object.keys(pruefeKachel({ ...basis, anzeige: 'Tabelle', gruppierung: 'Monat', limit: 5 }))).toEqual([
      'limit',
    ])
    expect(
      Object.keys(pruefeKachel({ ...basis, anzeige: 'Balken', gruppierung: 'Monat', unterteilung: 'Tag' })),
    ).toEqual(['unterteilung'])
  })

  it('pruefeKachel prüft Limit-Grenzen, Unterteilung gleich Gruppierung und die Länge der Filterlisten', () => {
    const rangliste: AuswertungKachel = { ...basis, anzeige: 'Rangliste', gruppierung: 'Korrespondent' }
    expect(pruefeKachel({ ...rangliste, limit: 50 })).toEqual({})
    expect(Object.keys(pruefeKachel({ ...rangliste, limit: 0 }))).toEqual(['limit'])
    expect(Object.keys(pruefeKachel({ ...rangliste, limit: 51 }))).toEqual(['limit'])
    expect(
      Object.keys(pruefeKachel({ ...basis, anzeige: 'Balken', gruppierung: 'Kategorie', unterteilung: 'Kategorie' })),
    ).toEqual(['unterteilung'])
    const zuViele = Array.from({ length: 51 }, (_, i) => `id-${i}`)
    expect(Object.keys(pruefeKachel({ ...basis, filter: { ...basis.filter, tagIds: zuViele } }))).toEqual(['filter'])
  })

  it('meldet mehrere Felder in der Reihenfolge des Backends', () => {
    expect(
      Object.keys(
        pruefeKachel({
          ...basis,
          anzeige: 'Linie',
          gruppierung: 'Kategorie',
          unterteilung: 'Korrespondent',
          nebenkennzahl: 'Brutto',
          zeitraum: 'Gesamt',
          vergleichVorjahr: true,
          limit: 99,
          filter: { ...basis.filter, kategorieIds: Array.from({ length: 51 }, (_, i) => `k-${i}`) },
        }),
      ),
    ).toEqual(['anzeige', 'unterteilung', 'nebenkennzahl', 'vergleichVorjahr', 'limit', 'filter'])
  })
})

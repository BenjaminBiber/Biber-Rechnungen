import { describe, expect, it } from 'vitest'
import type { AuswertungErgebnis, AuswertungKachel, AuswertungsZeitraum, AuswertungZeile } from '@/api/typen'
import { kachelSuche, zeileIndex, zeilenSuche, zeileZiel, zeitschluesselGrenzen } from './links'

const kachel = (teil: Partial<AuswertungKachel> = {}, filter: Partial<AuswertungKachel['filter']> = {}) =>
  ({
    kennzahl: 'Brutto',
    gruppierung: 'Keine',
    zeitraum: 'Jahr',
    vergleichVorjahr: false,
    leereGruppeAusblenden: false,
    anzeige: 'Zahl',
    ...teil,
    filter: {
      richtung: 'Eingang',
      belegarten: [],
      ansicht: 'Alle',
      zahlstatus: null,
      kategorieIds: [],
      korrespondentIds: [],
      tagIds: [],
      ...filter,
    },
  }) satisfies AuswertungKachel

const jahr2026: AuswertungsZeitraum = { von: '2026-01-01', bis: '2026-12-31', bezeichnung: '2026' }
const gesamt: AuswertungsZeitraum = { von: null, bis: null, bezeichnung: 'Gesamt' }

const zeile = (teil: Partial<AuswertungZeile>): AuswertungZeile => ({
  schluessel: 'x',
  bezeichnung: 'X',
  wert: 1,
  anzahlBelege: 1,
  teile: [],
  ...teil,
})

describe('zeitschluesselGrenzen', () => {
  it.each([
    ['2026-02', { von: '2026-02-01', bis: '2026-02-28' }],
    ['2024-02', { von: '2024-02-01', bis: '2024-02-29' }],
    ['2026-Q4', { von: '2026-10-01', bis: '2026-12-31' }],
    ['2026', { von: '2026-01-01', bis: '2026-12-31' }],
    ['sonstige', null],
  ])('%s', (schluessel, erwartet) => {
    expect(zeitschluesselGrenzen(schluessel)).toEqual(erwartet)
  })
})

describe('kachelSuche', () => {
  it('übernimmt Zeitraum, Richtung und Filter, lässt Vorgaben weg', () => {
    expect(kachelSuche(kachel(), jahr2026)).toEqual({ von: '2026-01-01', bis: '2026-12-31', richtung: 'Eingang' })
    expect(
      kachelSuche(
        kachel(
          {},
          { richtung: null, ansicht: 'Offen', belegarten: ['Rechnung'], kategorieIds: ['k1'], tagIds: ['t1'] },
        ),
        gesamt,
      ),
    ).toEqual({ ansicht: 'Offen', belegarten: ['Rechnung'], kategorien: ['k1'], tags: ['t1'] })
  })
})

describe('zeilenSuche', () => {
  it('schränkt auf Monat, Korrespondent, Zahlstatus und Belegart ein', () => {
    expect(zeilenSuche(kachel({ gruppierung: 'Monat' }), jahr2026, zeile({ schluessel: '2026-03' }))).toMatchObject({
      von: '2026-03-01',
      bis: '2026-03-31',
    })
    expect(
      zeilenSuche(kachel({ gruppierung: 'Korrespondent' }), jahr2026, zeile({ schluessel: 'a', id: 'k-1' })),
    ).toMatchObject({ korrespondenten: ['k-1'], von: '2026-01-01' })
    expect(
      zeilenSuche(kachel({ gruppierung: 'Zahlstatus' }), jahr2026, zeile({ schluessel: 'Ueberfaellig' })),
    ).toMatchObject({ zahlstatus: 'Ueberfaellig' })
    expect(
      zeilenSuche(kachel({ gruppierung: 'Belegart' }), jahr2026, zeile({ schluessel: 'Gutschrift' })),
    ).toMatchObject({ belegarten: ['Gutschrift'] })
  })

  it('liefert für „Sonstige“ und „Ohne …“ keinen Link', () => {
    expect(zeilenSuche(kachel({ gruppierung: 'Kategorie' }), jahr2026, zeile({ schluessel: 'sonstige' }))).toBeNull()
    expect(zeilenSuche(kachel({ gruppierung: 'Tag' }), jahr2026, zeile({ schluessel: 'ohne' }))).toBeNull()
  })

  it('verlinkt die Zahlstatus-Gruppe „Offen“ nicht (die Liste zeigt dort auch Überfälliges)', () => {
    expect(zeilenSuche(kachel({ gruppierung: 'Zahlstatus' }), jahr2026, zeile({ schluessel: 'Offen' }))).toBeNull()
  })

  describe('Zeitachse: Schnitt aus Zeile und Kachel-Zeitraum', () => {
    it('Gruppierung Jahr bei einem Zeitraum von einem Monat bleibt auf den Monat begrenzt', () => {
      const maerz: AuswertungsZeitraum = { von: '2026-03-01', bis: '2026-03-31', bezeichnung: 'März 2026' }
      expect(zeilenSuche(kachel({ gruppierung: 'Jahr' }), maerz, zeile({ schluessel: '2026' }))).toMatchObject({
        von: '2026-03-01',
        bis: '2026-03-31',
      })
    })

    it('Quartal bei „Letzte 12 Monate“: angeschnittene Quartale an beiden Enden', () => {
      const letzte12: AuswertungsZeitraum = {
        von: '2025-12-01',
        bis: '2026-11-30',
        bezeichnung: 'Dez 2025 – Nov 2026',
      }
      const k = kachel({ gruppierung: 'Quartal', zeitraum: 'Letzte12Monate' })
      expect(zeilenSuche(k, letzte12, zeile({ schluessel: '2025-Q4' }))).toMatchObject({
        von: '2025-12-01',
        bis: '2025-12-31',
      })
      expect(zeilenSuche(k, letzte12, zeile({ schluessel: '2026-Q2' }))).toMatchObject({
        von: '2026-04-01',
        bis: '2026-06-30',
      })
      expect(zeilenSuche(k, letzte12, zeile({ schluessel: '2026-Q4' }))).toMatchObject({
        von: '2026-10-01',
        bis: '2026-11-30',
      })
    })

    it('Monat bei „Jahr bis Stichtag“ endet am Stichtag', () => {
      const bisStichtag: AuswertungsZeitraum = { von: '2026-01-01', bis: '2026-12-02', bezeichnung: 'Jan–Dez 2026' }
      const k = kachel({ gruppierung: 'Monat', zeitraum: 'JahrBisStichtag' })
      expect(zeilenSuche(k, bisStichtag, zeile({ schluessel: '2026-12' }))).toMatchObject({
        von: '2026-12-01',
        bis: '2026-12-02',
      })
      expect(zeilenSuche(k, bisStichtag, zeile({ schluessel: '2026-11' }))).toMatchObject({
        von: '2026-11-01',
        bis: '2026-11-30',
      })
    })

    it('ohne Grenzen („Gesamt“) gilt die Zeile allein; ein leerer Schnitt hat keinen Link', () => {
      expect(zeilenSuche(kachel({ gruppierung: 'Monat' }), gesamt, zeile({ schluessel: '2024-02' }))).toEqual({
        von: '2024-02-01',
        bis: '2024-02-29',
        richtung: 'Eingang',
      })
      expect(zeilenSuche(kachel({ gruppierung: 'Monat' }), jahr2026, zeile({ schluessel: '2025-12' }))).toBeNull()
    })
  })

  it.each(['sonstige', 'ohne', 'gesamt', 'weitere'])('verlinkt „%s“ bei keiner Gruppierung', (schluessel) => {
    for (const gruppierung of [
      'Keine',
      'Monat',
      'Kategorie',
      'Oberkategorie',
      'Korrespondent',
      'Tag',
      'Zahlstatus',
      'Belegart',
    ] as const) {
      expect(zeilenSuche(kachel({ gruppierung }), jahr2026, zeile({ schluessel, id: 'x-1' })), gruppierung).toBeNull()
    }
  })

  it('Tag-Zeile ergänzt die Tags des Kachel-Filters (UND), ohne Dubletten', () => {
    const k = kachel({ gruppierung: 'Tag' }, { tagIds: ['t-1'] })
    expect(zeilenSuche(k, jahr2026, zeile({ schluessel: 't-2', id: 't-2' }))?.tags).toEqual(['t-1', 't-2'])
    expect(zeilenSuche(k, jahr2026, zeile({ schluessel: 't-1', id: 't-1' }))?.tags).toEqual(['t-1'])
  })

  describe('Kategorien (der Listenfilter schließt Unterkategorien ein)', () => {
    const mitUnter = new Set(['k-eltern'])

    it('Gruppierung Kategorie: Kategorien mit Unterkategorien haben keinen Link, andere schon', () => {
      const k = kachel({ gruppierung: 'Kategorie' })
      expect(zeilenSuche(k, jahr2026, zeile({ schluessel: 'k-eltern', id: 'k-eltern' }), mitUnter)).toBeNull()
      expect(zeilenSuche(k, jahr2026, zeile({ schluessel: 'k-blatt', id: 'k-blatt' }), mitUnter)).toMatchObject({
        kategorien: ['k-blatt'],
      })
    })

    it('Gruppierung Oberkategorie: mit Kategorie-Filter der Kachel kein Link, sonst die Oberkategorie', () => {
      const ober = zeile({ schluessel: 'k-eltern', id: 'k-eltern' })
      expect(zeilenSuche(kachel({ gruppierung: 'Oberkategorie' }), jahr2026, ober)).toMatchObject({
        kategorien: ['k-eltern'],
      })
      expect(
        zeilenSuche(kachel({ gruppierung: 'Oberkategorie' }, { kategorieIds: ['k-blatt'] }), jahr2026, ober),
      ).toBeNull()
    })
  })
})

describe('zeileIndex', () => {
  it.each([
    [0, 0],
    [3, 3],
    ['4', 4],
    [null, null],
    [undefined, null],
    [1.5, null],
    [-1, null],
    ['', null],
    ['x', null],
    [Number.NaN, null],
  ])('%s → %s', (wert, erwartet) => {
    expect(zeileIndex(wert)).toBe(erwartet)
  })
})

describe('zeileZiel', () => {
  const monate: AuswertungErgebnis = {
    zeitraum: jahr2026,
    zeilen: [zeile({ schluessel: '2026-01' }), zeile({ schluessel: '2026-02' })],
    summe: 2,
    anzahlBelege: 2,
    mehrfachzuordnung: false,
    hinweise: [],
  }
  const k = kachel({ gruppierung: 'Monat' })

  it('Klick außerhalb der Balken (activeIndex null) führt nirgendwohin, nicht in den Januar', () => {
    expect(zeileZiel(k, monate, null)).toBeNull()
    expect(zeileZiel(k, monate, undefined)).toBeNull()
    expect(zeileZiel(k, monate, 7)).toBeNull()
  })

  it('Index einer Zeile führt in ihren Abschnitt', () => {
    expect(zeileZiel(k, monate, 1)).toMatchObject({ von: '2026-02-01', bis: '2026-02-28' })
    expect(zeileZiel(k, monate, '0')).toMatchObject({ von: '2026-01-01', bis: '2026-01-31' })
  })
})

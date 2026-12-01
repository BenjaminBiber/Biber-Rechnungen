import { describe, expect, it } from 'vitest'
import type { AuswertungKachel, AuswertungsZeitraum, AuswertungZeile } from '@/api/typen'
import { kachelSuche, zeilenSuche, zeitschluesselGrenzen } from './links'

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
})

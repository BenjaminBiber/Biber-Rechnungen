import { describe, expect, it } from 'vitest'
import type { DiFeld } from '@/api/typen'
import { b2Analyse } from '@/mocks/fixtures/diAnalysen'
import {
  deckkraft,
  farbe,
  feldFarbe,
  feldFinden,
  felderFiltern,
  type Kachel,
  type KachelArt,
  kacheln,
  kurzwert,
  ohnePosition,
  PALETTE,
  seiteVon,
  vorfahren,
} from './kacheln'

const schluessel = (liste: Kachel[]) => liste.map((k) => k.schluessel)
const flach = (felder: DiFeld[]): string[] => felder.flatMap((f) => [`feld:${f.pfad}`, ...flach(f.kinder)])
const feld = (pfad: string) => feldFinden(b2Analyse.felder, pfad)!

describe('Farben', () => {
  it('wählt den Ton stabil über den DI-Namen', () => {
    expect(farbe('InvoiceTotal')).toBe('rot')
    expect(farbe('SubTotal')).toBe('lila')
    expect(farbe('TotalTax')).toBe('blau')
    for (const name of ['InvoiceId', 'VendorName', 'Items']) expect(PALETTE).toContain(farbe(name))
  })

  it('gibt Listeneinträgen die Farbe der Liste, Unterfeldern ihre eigene', () => {
    expect(feldFarbe(feld('Items[1]'))).toBe(farbe('Items'))
    expect(feldFarbe(feld('Items[1].Description'))).toBe(farbe('Description'))
  })
})

describe('Pfade', () => {
  it('liefert die Vorfahren von außen nach innen', () => {
    expect(vorfahren('Items[1].Amount')).toEqual(['Items', 'Items[1]'])
    expect(vorfahren('InvoiceId')).toEqual([])
  })
})

describe('Kacheln', () => {
  it('zeichnet Felder mit Bereich, Listen über ihre Einträge', () => {
    const liste = kacheln(b2Analyse, 'felder', 1, null)
    expect(schluessel(liste)).toEqual([
      'feld:InvoiceId',
      'feld:InvoiceDate',
      'feld:SubTotal',
      'feld:TotalTax',
      'feld:InvoiceTotal',
      'feld:Items[0]',
      'feld:Items[1]',
      'feld:VendorName',
      'feld:VendorAddress',
      'feld:CustomerId',
    ])
    expect(liste[0]).toEqual({
      schluessel: 'feld:InvoiceId',
      punkte: [
        { x: 0.62, y: 0.18 },
        { x: 0.82, y: 0.18 },
        { x: 0.82, y: 0.2 },
        { x: 0.62, y: 0.2 },
      ],
      farbe: farbe('InvoiceId'),
      art: 'feld',
      gewaehlt: false,
    })
    expect(kacheln(b2Analyse, 'felder', 2, null)).toEqual([])
  })

  it('zeigt die Unterfelder des gewählten Eintrags und markiert die Auswahl', () => {
    const eintrag = kacheln(b2Analyse, 'felder', 1, 'feld:Items[1]')
    expect(schluessel(eintrag).filter((s) => s.startsWith('feld:Items'))).toEqual([
      'feld:Items[0]',
      'feld:Items[1]',
      'feld:Items[1].Amount',
      'feld:Items[1].Description',
      'feld:Items[1].Quantity',
      'feld:Items[1].UnitPrice',
    ])
    expect(schluessel(eintrag.filter((k) => k.gewaehlt))).toEqual(['feld:Items[1]'])

    const unterfeld = kacheln(b2Analyse, 'felder', 1, 'feld:Items[1].Amount')
    expect(schluessel(unterfeld)).toContain('feld:Items[1].UnitPrice')
    expect(schluessel(unterfeld.filter((k) => k.gewaehlt))).toEqual(['feld:Items[1].Amount'])
  })

  it('zeichnet nur die Bereiche der angezeigten Seite', () => {
    const vorlage = feld('CustomerId')
    const rueckseite: DiFeld = {
      ...vorlage,
      name: 'Rueckseite',
      pfad: 'Rueckseite',
      bereiche: [{ seite: 2, polygon: vorlage.bereiche[0].polygon }],
    }
    const analyse = { ...b2Analyse, felder: [...b2Analyse.felder, rueckseite] }
    expect(schluessel(kacheln(analyse, 'felder', 2, null))).toEqual(['feld:Rueckseite'])
    expect(seiteVon(analyse, 'feld:Rueckseite')).toBe(2)
  })

  it('zeichnet Tabellen mit Zellraster und hebt die gewählte Zelle samt Tabelle hervor', () => {
    const liste = kacheln(b2Analyse, 'tabellen', 1, 'zelle:0:5')
    expect(liste).toHaveLength(13)
    expect(liste[0]).toMatchObject({ schluessel: 'tabelle:0', art: 'tabelle', farbe: 'blau', gewaehlt: true })
    expect(schluessel(liste.filter((k) => k.art === 'kopfzelle'))).toEqual([
      'zelle:0:0',
      'zelle:0:1',
      'zelle:0:2',
      'zelle:0:3',
    ])
    expect(liste.find((k) => k.schluessel === 'zelle:0:5')).toMatchObject({ art: 'zelle', gewaehlt: true })
    expect(liste.find((k) => k.schluessel === 'zelle:0:4')?.gewaehlt).toBe(false)
  })

  it('zeichnet Textzeilen grau', () => {
    expect(kacheln(b2Analyse, 'text', 1, 'zeile:1').map((k) => [k.schluessel, k.farbe, k.art, k.gewaehlt])).toEqual([
      ['zeile:0', 'grau', 'zeile', false],
      ['zeile:1', 'grau', 'zeile', true],
    ])
  })

  it('füllt gewählte und überfahrene Kacheln kräftiger', () => {
    const k = (art: KachelArt, gewaehlt: boolean): Kachel => ({
      schluessel: 'x',
      punkte: [],
      farbe: 'blau',
      art,
      gewaehlt,
    })
    expect(deckkraft(k('feld', false), false)).toBe(0.18)
    expect(deckkraft(k('feld', false), true)).toBe(0.3)
    expect(deckkraft(k('feld', true), false)).toBe(0.38)
    expect(deckkraft(k('feld', true), true)).toBe(0.5)
    expect(deckkraft(k('zelle', false), false)).toBe(0)
    expect(deckkraft(k('kopfzelle', false), false)).toBe(0.14)
    expect(deckkraft(k('tabelle', true), false)).toBe(0.1)
  })
})

describe('Auswahl und Liste', () => {
  it('findet die Seite eines Elements', () => {
    expect(seiteVon(b2Analyse, 'feld:InvoiceId')).toBe(1)
    expect(seiteVon(b2Analyse, 'feld:Items')).toBe(1)
    expect(seiteVon(b2Analyse, 'feld:PurchaseOrder')).toBeNull()
    expect(seiteVon(b2Analyse, 'tabelle:0')).toBe(1)
    expect(seiteVon(b2Analyse, 'zelle:0:5')).toBe(1)
    expect(seiteVon(b2Analyse, 'zeile:1')).toBe(1)
    expect(seiteVon(b2Analyse, 'feld:Gibtsnicht')).toBeNull()
  })

  it('filtert Felder nach Name, Pfad, Text, Wert und „verwendet für“ und behält die Vorfahren', () => {
    expect(flach(felderFiltern(b2Analyse.felder, 'Rechnungsnummer'))).toEqual(['feld:InvoiceId'])
    expect(flach(felderFiltern(b2Analyse.felder, 'toner'))).toEqual([
      'feld:Items',
      'feld:Items[1]',
      'feld:Items[1].Amount',
      'feld:Items[1].Description',
      'feld:Items[1].Quantity',
      'feld:Items[1].UnitPrice',
    ])
    expect(felderFiltern(b2Analyse.felder, '  ')).toBe(b2Analyse.felder)
  })

  it('kürzt Werte für die Liste', () => {
    expect(kurzwert(feld('Items'))).toBe('2 Einträge')
    expect(kurzwert(feld('Items[1]'))).toBe('Toner schwarz TN-2420 1 97,35 97,35')
    expect(kurzwert({ ...feld('Items[1]'), text: null })).toBe('4 Felder')
    expect(kurzwert(feld('InvoiceTotal'))).toBe('264.00 EUR')
    expect(kurzwert({ ...feld('CustomerId'), wert: null, text: null })).toBe('—')
  })

  it('erkennt Felder ohne Position', () => {
    expect(ohnePosition(feld('PurchaseOrder'))).toBe(true)
    expect(ohnePosition(feld('Items'))).toBe(false)
    expect(ohnePosition(feld('InvoiceId'))).toBe(false)
  })
})

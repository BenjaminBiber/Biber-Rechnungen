import { describe, expect, it } from 'vitest'
import { baueKnoten } from '@/mocks/fixtures/erechnungInhalt'
import { allePfadeMitKindern, filtern, groesse, kurz, sichtbareZeilen, startAufgeklappt } from './baum'

const wurzel = baueKnoten({
  name: 'R',
  kinder: [
    {
      name: 'Kopf',
      kinder: [
        { name: 'ID', wert: 'RE-1', begriffe: [['BT-1', 'Rechnungsnummer']], verwendetFuer: 'Rechnungsnummer' },
        { name: 'Notiz', wert: 'Bitte zahlen' },
      ],
    },
    {
      name: 'Pos',
      begriffe: [['BG-25', 'Rechnungsposition']],
      verwendetFuer: 'Positionen',
      kinder: [{ name: 'Name', wert: 'Hosting', verwendetFuer: 'Position: Bezeichnung' }],
    },
    {
      name: 'Pos',
      begriffe: [['BG-25', 'Rechnungsposition']],
      verwendetFuer: 'Positionen',
      kinder: [{ name: 'Menge', wert: '2', attribute: [['unitCode', 'HUR', [['BT-130', 'Einheit']]]] }],
    },
    { name: 'Leer', kinder: [{ name: 'X', wert: '' }] },
  ],
})

const pfade = (zeilen: ReturnType<typeof sichtbareZeilen>) =>
  zeilen.map((z) => `${'  '.repeat(z.tiefe)}${z.knoten.pfad}`)

describe('startAufgeklappt', () => {
  it('klappt die Wurzel und die Vorfahren übernommener Felder auf, aber keine Position', () => {
    expect([...startAufgeklappt(wurzel)].sort()).toEqual(['/R', '/R/Kopf'])
  })
})

describe('sichtbareZeilen', () => {
  it('zeigt Kinder nur unter aufgeklappten Knoten', () => {
    expect(pfade(sichtbareZeilen(wurzel, startAufgeklappt(wurzel), null))).toEqual([
      '/R',
      '  /R/Kopf',
      '    /R/Kopf/ID',
      '    /R/Kopf/Notiz',
      '  /R/Pos[1]',
      '  /R/Pos[2]',
      '  /R/Leer',
    ])
  })

  it('zeigt mit „Alle auf“ alles', () => {
    expect(sichtbareZeilen(wurzel, allePfadeMitKindern(wurzel), null)).toHaveLength(10)
  })
})

describe('filtern', () => {
  it('liefert nichts ohne Suchtext', () => {
    expect(filtern(wurzel, '  ')).toBeNull()
  })

  it('findet Bezeichnung, Wert und Attributwert ohne Groß-/Kleinschreibung', () => {
    expect([...filtern(wurzel, 'rechnungsnummer')!.treffer]).toEqual(['/R/Kopf/ID'])
    expect([...filtern(wurzel, 'BITTE')!.treffer]).toEqual(['/R/Kopf/Notiz'])
    expect([...filtern(wurzel, 'hur')!.treffer]).toEqual(['/R/Pos[2]/Menge'])
  })

  it('sucht BT/BG-Nummern exakt', () => {
    expect([...filtern(wurzel, 'bt-1')!.treffer]).toEqual(['/R/Kopf/ID'])
    expect([...filtern(wurzel, 'BT-130')!.treffer]).toEqual(['/R/Pos[2]/Menge'])
    expect([...filtern(wurzel, 'bg-25')!.treffer]).toEqual(['/R/Pos[1]', '/R/Pos[2]'])
  })

  it('zeigt Treffer mit aufgeklappten Vorfahren und unter einem Treffer alles, sobald er aufgeklappt wird', () => {
    const filter = filtern(wurzel, 'bg-25')!
    expect([...filter.aufgeklappt]).toEqual(['/R'])
    expect(pfade(sichtbareZeilen(wurzel, filter.aufgeklappt, filter))).toEqual(['/R', '  /R/Pos[1]', '  /R/Pos[2]'])
    expect(pfade(sichtbareZeilen(wurzel, new Set([...filter.aufgeklappt, '/R/Pos[1]']), filter))).toEqual([
      '/R',
      '  /R/Pos[1]',
      '    /R/Pos[1]/Name',
      '  /R/Pos[2]',
    ])
  })

  it('meldet keine Treffer', () => {
    expect(filtern(wurzel, 'gibt es nicht')!.treffer.size).toBe(0)
  })
})

describe('groesse und kurz', () => {
  it('formatiert Bytes', () => {
    expect(groesse(850)).toBe('850 B')
    expect(groesse(48_213)).toBe('47 KB')
    expect(groesse(1_572_864)).toBe('1,5 MB')
  })

  it('kürzt lange Texte mit Auslassungszeichen', () => {
    expect(kurz('abc', 5)).toBe('abc')
    expect(kurz('abcdefgh', 5)).toBe('abcd…')
  })
})

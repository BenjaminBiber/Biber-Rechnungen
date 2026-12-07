import { describe, expect, it } from 'vitest'
import type { Kachel } from '@/api/typen'
import {
  kachelGroesse,
  kompaktPosition,
  kompaktSpalten,
  lesereihenfolge,
  rasterPosition,
  rasterVariablen,
} from './layout'

const kachel = (id: string, x: number, y: number): Kachel => ({
  id,
  titel: id,
  art: 'Fertig',
  layout: { x, y, b: 2, h: 2 },
  fertig: 'Skonto',
})

describe('layout', () => {
  it('sortiert zeilenweise, dann nach Spalte', () => {
    const ids = lesereihenfolge([kachel('c', 0, 4), kachel('b', 6, 0), kachel('a', 0, 0)]).map((k) => k.id)
    expect(ids).toEqual(['a', 'b', 'c'])
  })

  it('übersetzt das Layout in Grid-Linien ab 1', () => {
    expect(rasterPosition({ x: 8, y: 2, b: 4, h: 5 })).toEqual({ gridColumn: '9 / span 4', gridRow: '3 / span 5' })
  })

  it('Größe in Pixeln: Spalten und Zeilen samt der Abstände dazwischen', () => {
    // 1136 px breites Raster: zwölf Spalten zu 80 px mit elf Abständen zu 16 px.
    expect(kachelGroesse({ x: 0, y: 0, b: 2, h: 2 }, 1136)).toEqual({ breite: 176, hoehe: 128 })
    expect(kachelGroesse({ x: 4, y: 2, b: 12, h: 6 }, 1136)).toEqual({ breite: 1136, hoehe: 416 })
    expect(kachelGroesse({ x: 0, y: 0, b: 1, h: 1 }, 1136)).toEqual({ breite: 80, hoehe: 56 })
  })

  it.each([
    [1, 2],
    [2, 2],
    [3, 2],
    [4, 3],
    [6, 3],
    [7, 6],
    [8, 6],
    [12, 6],
  ])('kompaktes Raster: Breite %i von 12 → %i von 6 Spalten', (b, erwartet) => {
    expect(kompaktSpalten(b)).toBe(erwartet)
  })

  it('kompaktes Raster platziert automatisch, nur mit Spannweite und gespeicherter Höhe', () => {
    expect(kompaktPosition({ x: 8, y: 2, b: 4, h: 5 })).toEqual({ gridColumn: 'span 3', gridRow: 'span 5' })
    expect(kompaktPosition({ x: 0, y: 0, b: 2, h: 2 })).toEqual({ gridColumn: 'span 2', gridRow: 'span 2' })
  })

  it('gibt beide Raster als CSS-Variablen weiter, das Stylesheet wählt per Container-Query', () => {
    expect(rasterVariablen({ x: 0, y: 2, b: 8, h: 5 })).toEqual({
      '--raster-spalte': '1 / span 8',
      '--raster-zeile': '3 / span 5',
      '--kompakt-spalte': 'span 6',
      '--kompakt-zeile': 'span 5',
    })
  })
})

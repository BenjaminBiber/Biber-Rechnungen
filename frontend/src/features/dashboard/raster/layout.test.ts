import { describe, expect, it } from 'vitest'
import type { Kachel } from '@/api/typen'
import { lesereihenfolge, rasterPosition } from './layout'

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
})

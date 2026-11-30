import { describe, expect, it } from 'vitest'
import type { BelegListeneintrag, Skonto } from '@/api/typen'
import { db } from '@/mocks/db'
import { listeneintrag } from '@/mocks/handlers/belege'
import { faelligText, laufendesSkonto } from './bausteine'

function eintrag(aenderung: Partial<BelegListeneintrag>): BelegListeneintrag {
  return { ...listeneintrag(db.belege[0]), ...aenderung }
}

const skonto: Skonto = { prozent: 2, bis: '2026-12-01', betrag: 2, abgelaufen: false }

describe('faelligText', () => {
  it('nennt bei laufender Lastschrift den Einzug', () => {
    const beleg = eintrag({ faelligkeitsdatum: '2026-12-15', ueberfaellig: false, zahlstatus: 'WirdEingezogen' })
    expect(faelligText(beleg)).toBe('15.12.2026 · Einzug')
  })

  it('bleibt bei Überfälligkeit', () => {
    const beleg = eintrag({ faelligkeitsdatum: '2026-11-01', ueberfaellig: true, zahlstatus: 'Ueberfaellig' })
    expect(faelligText(beleg)).toBe('01.11.2026 · überfällig')
  })
})

describe('laufendesSkonto', () => {
  it('gilt nur für offene Belege', () => {
    expect(laufendesSkonto(eintrag({ skonto, zahlstatus: 'Offen' }))).toMatchObject({ bis: '2026-12-01' })
    expect(laufendesSkonto(eintrag({ skonto, zahlstatus: 'WirdEingezogen' }))).toBeNull()
    expect(laufendesSkonto(eintrag({ skonto, zahlstatus: 'Bezahlt' }))).toBeNull()
    expect(laufendesSkonto(eintrag({ skonto, zahlstatus: null }))).toBeNull()
  })
})

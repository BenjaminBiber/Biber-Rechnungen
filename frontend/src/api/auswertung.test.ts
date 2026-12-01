import { describe, expect, it } from 'vitest'
import { useAuswertungVorschau } from './auswertung'
import { erwarteDaten, renderMitQuery } from './testHilfe'
import type { AuswertungKachel } from './typen'

const kachel: AuswertungKachel = {
  kennzahl: 'Brutto',
  nebenkennzahl: null,
  gruppierung: 'Keine',
  unterteilung: null,
  zeitraum: 'Dashboard',
  vergleichVorjahr: true,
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

describe('useAuswertungVorschau', () => {
  it('liefert die Kennzahl einer Zahl-Kachel', async () => {
    const { result } = renderMitQuery(() => useAuswertungVorschau({ kachel, zeitraum: 'Monat', jahr: 2026 }))
    const ergebnis = await erwarteDaten(() => result.current)
    expect(ergebnis.zeilen).toHaveLength(1)
    expect(ergebnis.zeilen[0].schluessel).toBe('gesamt')
    expect(ergebnis.summe).toBeGreaterThan(0)
  })

  it('liefert zwölf Monate für „Kosten pro Monat“', async () => {
    const { result } = renderMitQuery(() =>
      useAuswertungVorschau({
        kachel: { ...kachel, gruppierung: 'Monat', zeitraum: 'Jahr', anzeige: 'Balken' },
        zeitraum: 'Monat',
        jahr: 2026,
      }),
    )
    expect((await erwarteDaten(() => result.current)).zeilen).toHaveLength(12)
  })

  it('fragt nicht, solange die Vorschau inaktiv ist', () => {
    const { result } = renderMitQuery(() =>
      useAuswertungVorschau({ kachel, zeitraum: 'Monat', jahr: 2026 }, { aktiv: false }),
    )
    expect(result.current.fetchStatus).toBe('idle')
  })
})

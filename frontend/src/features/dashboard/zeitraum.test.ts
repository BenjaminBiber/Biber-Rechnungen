import { describe, expect, it } from 'vitest'
import { kurvenPfad } from './gemeinsam'
import { aktualisiertText } from './useAktualisiert'
import { istKuenftig, schrittText, stichtag, verschoben, wahlAus, zeitraumText } from './zeitraum'

const heute = new Date(2026, 10, 24)

describe('Zeitraumwahl', () => {
  it('ohne Angabe: der laufende Monat; ein Jahr ohne Monat endet im Dezember bzw. heute', () => {
    expect(wahlAus({}, heute)).toEqual({ zeitraum: 'Monat', jahr: 2026, monat: 11 })
    expect(wahlAus({ zeitraum: 'Jahr', jahr: 2025 }, heute)).toEqual({ zeitraum: 'Jahr', jahr: 2025, monat: 12 })
    expect(wahlAus({ zeitraum: 'Quartal', jahr: 2026 }, heute)).toEqual({ zeitraum: 'Quartal', jahr: 2026, monat: 11 })
  })

  it('künftige Zeiträume werden auf den laufenden begrenzt', () => {
    expect(wahlAus({ zeitraum: 'Monat', jahr: 2026, monat: 12 }, heute)).toEqual({
      zeitraum: 'Monat',
      jahr: 2026,
      monat: 11,
    })
    expect(istKuenftig({ zeitraum: 'Quartal', jahr: 2027, monat: 1 }, heute)).toBe(true)
    expect(istKuenftig({ zeitraum: 'Quartal', jahr: 2026, monat: 12 }, heute)).toBe(false)
  })

  it('vor und zurück je Art, über Jahresgrenzen', () => {
    expect(verschoben({ zeitraum: 'Monat', jahr: 2026, monat: 1 }, -1)).toEqual({
      zeitraum: 'Monat',
      jahr: 2025,
      monat: 12,
    })
    expect(verschoben({ zeitraum: 'Quartal', jahr: 2026, monat: 2 }, -1)).toEqual({
      zeitraum: 'Quartal',
      jahr: 2025,
      monat: 11,
    })
    expect(verschoben({ zeitraum: 'Jahr', jahr: 2026, monat: 11 }, 1)).toMatchObject({ jahr: 2027 })
    expect(schrittText('Monat', 'vor')).toBe('Nächster Monat')
    expect(schrittText('Quartal', 'zurueck')).toBe('Vorheriges Quartal')
  })

  it('Texte und Stichtag: letzter Tag des Abschnitts, höchstens heute', () => {
    expect(zeitraumText({ zeitraum: 'Monat', jahr: 2026, monat: 11 })).toBe('November 2026')
    expect(zeitraumText({ zeitraum: 'Quartal', jahr: 2026, monat: 11 })).toBe('Q4 2026')
    expect(zeitraumText({ zeitraum: 'Jahr', jahr: 2026, monat: 11 })).toBe('2026')
    expect(stichtag({ zeitraum: 'Monat', jahr: 2026, monat: 2 }, heute)).toBe('2026-02-28')
    expect(stichtag({ zeitraum: 'Quartal', jahr: 2026, monat: 11 }, heute)).toBe('2026-11-24')
    expect(stichtag({ zeitraum: 'Jahr', jahr: 2025, monat: 12 }, heute)).toBe('2025-12-31')
  })
})

describe('Kopfzeile und Kurve', () => {
  it('„aktualisiert vor …“', () => {
    const jetzt = Date.UTC(2026, 10, 24, 12, 0)
    expect(aktualisiertText(jetzt - 20_000, jetzt)).toBe('aktualisiert gerade eben')
    expect(aktualisiertText(jetzt - 60_000, jetzt)).toBe('aktualisiert vor 1 Minute')
    expect(aktualisiertText(jetzt - 12 * 60_000, jetzt)).toBe('aktualisiert vor 12 Minuten')
    expect(aktualisiertText(jetzt - 2 * 3_600_000, jetzt)).toMatch(/^aktualisiert um \d\d:\d\d$/)
  })

  it('Verlaufskurve: ab zwei Werten ein Pfad, gleiche Werte flach', () => {
    expect(kurvenPfad([5])).toBeNull()
    const pfad = kurvenPfad([1, 3, 2])!
    expect(pfad.linie.startsWith('M0.0,')).toBe(true)
    expect(pfad.flaeche.endsWith('L100,40 L0,40 Z')).toBe(true)
    expect(kurvenPfad([2, 2])!.linie).toBe('M0.0,32.0 C50.0,32.0 50.0,32.0 100.0,32.0')
  })
})

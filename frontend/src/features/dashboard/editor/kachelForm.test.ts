import { describe, expect, it } from 'vitest'
import type { AuswertungKachel } from '@/api/typen'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { kachelRegeln, pruefeKachel } from '../regeln'
import {
  anzeigeOptionen,
  anzeigeText,
  gruppierungText,
  kachelAnpassen,
  kennzahlText,
  unterteilungOptionen,
  zeitraumText,
} from './kachelForm'

const alleKacheln = dashboards.flatMap((d) => d.kacheln).flatMap((k) => (k.auswertung ? [k.auswertung] : []))
const basis = alleKacheln[0]

const werte = {
  kennzahl: Object.keys(kennzahlText),
  nebenkennzahl: [null, ...Object.keys(kennzahlText)],
  gruppierung: Object.keys(gruppierungText),
  unterteilung: [null, ...kachelRegeln.unterteilung.dimensionen],
  zeitraum: Object.keys(zeitraumText),
  anzeige: Object.keys(anzeigeText),
  vergleichVorjahr: [true, false],
  leereGruppeAusblenden: [true, false],
  limit: [null, 1, 5, 50],
} as Record<keyof AuswertungKachel, unknown[]>

describe('kachelAnpassen', () => {
  it('übernimmt eine einfache Änderung unverändert', () => {
    expect(kachelAnpassen(basis, { kennzahl: 'Netto' })).toEqual({ ...basis, kennzahl: 'Netto' })
  })

  it('Gruppierung ohne passende Anzeige: Zahl bei „Keine“, sonst Balken', () => {
    const zahl: AuswertungKachel = { ...basis, anzeige: 'Zahl', gruppierung: 'Keine' }
    expect(kachelAnpassen(zahl, { gruppierung: 'Kategorie' }).anzeige).toBe('Balken')
    const linie: AuswertungKachel = { ...basis, anzeige: 'Linie', gruppierung: 'Monat' }
    expect(kachelAnpassen(linie, { gruppierung: 'Korrespondent' }).anzeige).toBe('Balken')
    expect(kachelAnpassen(linie, { gruppierung: 'Keine' }).anzeige).toBe('Zahl')
  })

  it('Ring verträgt keinen Durchschnitt', () => {
    const ring: AuswertungKachel = { ...basis, anzeige: 'Ring', gruppierung: 'Kategorie' }
    expect(kachelAnpassen(ring, { kennzahl: 'DurchschnittBrutto' }).anzeige).toBe('Balken')
  })

  it('Unterteilung weg, wenn sie nicht mehr erlaubt ist oder der Gruppierung gleicht', () => {
    const balken: AuswertungKachel = { ...basis, anzeige: 'Balken', gruppierung: 'Monat', unterteilung: 'Kategorie' }
    expect(kachelAnpassen(balken, { anzeige: 'Linie' }).unterteilung).toBeNull()
    expect(kachelAnpassen(balken, { gruppierung: 'Kategorie' }).unterteilung).toBeNull()
    expect(kachelAnpassen(balken, { kennzahl: 'DurchschnittBrutto' }).unterteilung).toBeNull()
    expect(kachelAnpassen(balken, { kennzahl: 'Netto' }).unterteilung).toBe('Kategorie')
  })

  it('Limit weg bei Zeitachse; Vorjahr aus bei „Gesamt“; Nebenkennzahl weg, wenn gleich', () => {
    const rangliste: AuswertungKachel = { ...basis, anzeige: 'Rangliste', gruppierung: 'Korrespondent', limit: 5 }
    expect(kachelAnpassen(rangliste, { gruppierung: 'Monat' }).limit).toBeNull()
    expect(kachelAnpassen({ ...basis, vergleichVorjahr: true }, { zeitraum: 'Gesamt' }).vergleichVorjahr).toBe(false)
    expect(kachelAnpassen({ ...basis, nebenkennzahl: 'Anzahl' }, { kennzahl: 'Anzahl' }).nebenkennzahl).toBeNull()
  })

  it('jede einzelne Feldänderung an einer gültigen Kachel bleibt gültig (alle Werte aller Auswahlfelder)', () => {
    let geprueft = 0
    for (const kachel of alleKacheln) {
      expect(pruefeKachel(kachel)).toEqual({})
      for (const [feld, liste] of Object.entries(werte)) {
        for (const wert of liste) {
          const ergebnis = kachelAnpassen(kachel, { [feld]: wert })
          expect(pruefeKachel(ergebnis), `${feld} = ${String(wert)}`).toEqual({})
          geprueft++
        }
      }
    }
    expect(geprueft).toBeGreaterThan(500)
  })
})

describe('Optionen mit Sperrgrund', () => {
  it('anzeigeOptionen nennt den Grund gesperrter Anzeigearten', () => {
    const optionen = anzeigeOptionen({ ...basis, gruppierung: 'Kategorie', anzeige: 'Balken' })
    expect(optionen.map((o) => o.wert)).toEqual(['Zahl', 'Balken', 'Linie', 'Ring', 'Rangliste', 'Tabelle'])
    expect(optionen.find((o) => o.wert === 'Zahl')?.grund).toBe('Nur ohne Gruppierung')
    expect(optionen.find((o) => o.wert === 'Linie')?.grund).toBe('Nur bei Monat, Quartal oder Jahr')
    expect(optionen.find((o) => o.wert === 'Ring')?.grund).toBeUndefined()
    expect(optionen.find((o) => o.wert === 'Tabelle')?.grund).toBeUndefined()

    const keine = anzeigeOptionen({ ...basis, gruppierung: 'Keine', anzeige: 'Zahl' })
    expect(keine.find((o) => o.wert === 'Balken')?.grund).toBe('Nur mit Gruppierung')

    const durchschnitt = anzeigeOptionen({ ...basis, kennzahl: 'DurchschnittBrutto', gruppierung: 'Kategorie' })
    expect(durchschnitt.find((o) => o.wert === 'Ring')?.grund).toBe('Nicht mit Durchschnitt')
  })

  it('unterteilungOptionen sperrt mit Grund', () => {
    const balken: AuswertungKachel = { ...basis, anzeige: 'Balken', gruppierung: 'Monat' }
    expect(unterteilungOptionen(balken).every((o) => o.grund === undefined)).toBe(true)
    const kategorie = unterteilungOptionen({ ...balken, gruppierung: 'Kategorie' })
    expect(kategorie.find((o) => o.wert === 'Kategorie')?.grund).toBe('Gleich der Gruppierung')
    expect(unterteilungOptionen({ ...balken, anzeige: 'Linie' })[0].grund).toBe('Nur bei Balken und Tabelle')
    expect(unterteilungOptionen({ ...balken, gruppierung: 'Tag' })[0].grund).toBe('Nicht bei Gruppierung „Tag“')
    expect(unterteilungOptionen({ ...balken, kennzahl: 'DurchschnittBrutto' })[0].grund).toBe('Nicht mit Durchschnitt')
  })
})

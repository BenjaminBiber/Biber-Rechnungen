import { describe, expect, it } from 'vitest'
import type { AuswertungErgebnis } from '@/api/typen'
import { belegeText, diagrammFarbe, formatWert, vergleichText } from './texte'

const ergebnis = (teil: Partial<AuswertungErgebnis>): AuswertungErgebnis => ({
  zeitraum: { von: null, bis: null, bezeichnung: '2026', vergleichsbezeichnung: '2025' },
  zeilen: [],
  summe: 0,
  anzahlBelege: 0,
  mehrfachzuordnung: false,
  hinweise: [],
  ...teil,
})

describe('texte', () => {
  it('formatiert Anzahl ganzzahlig und Beträge in Euro', () => {
    expect(formatWert('Anzahl', 1234)).toBe('1.234')
    expect(formatWert('Brutto', 1704)).toMatch(/^1\.704,00\s€$/)
  })

  it('zeigt den Vorjahresvergleich nur mit Prozent und Bezeichnung', () => {
    expect(vergleichText(ergebnis({ aenderungProzent: 5.8 }))).toMatch(/^\+5,8\s% ggü\. 2025$/)
    expect(vergleichText(ergebnis({ aenderungProzent: null }))).toBe('')
  })

  it('zählt Belege und vergibt Diagrammfarben im Kreis', () => {
    expect(belegeText(1)).toBe('1 Beleg')
    expect(belegeText(3)).toBe('3 Belege')
    expect(diagrammFarbe(0)).toBe('var(--color-diagramm-1)')
    expect(diagrammFarbe(8)).toBe('var(--color-diagramm-1)')
  })
})

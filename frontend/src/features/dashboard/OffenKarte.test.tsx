import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DashboardKennzahl } from '@/api/typen'
import { renderMitApp } from '@/test/render'
import { OffenKarte } from './OffenKarte'

function kennzahl(anzahl: number, betrag: number): DashboardKennzahl {
  return { anzahl, betrag, aenderungProzent: null, vergleichszeitraum: null, aeltesteTage: null }
}

describe('OffenKarte', () => {
  it('zeigt laufende Lastschriften als eigene Zeile mit Link', async () => {
    renderMitApp(
      <OffenKarte
        offen={kennzahl(2, 238)}
        ueberfaellig={kennzahl(1, 119)}
        wirdEingezogen={kennzahl(1, 50)}
        eintraege={[]}
      />,
    )
    const link = await screen.findByRole('link', { name: /Wird eingezogen/ })
    expect(link).toHaveTextContent('1 Rechnung per Lastschrift')
    expect(link).toHaveTextContent('50,00 €')
    expect(link.getAttribute('href')).toContain('zahlstatus=WirdEingezogen')
  })

  it('Status rechts: überfällige rot, sonst die Zahl der offenen; Summen in der Erklärung', async () => {
    const { unmount } = renderMitApp(
      <OffenKarte
        offen={kennzahl(2, 238)}
        ueberfaellig={kennzahl(1, 119)}
        wirdEingezogen={kennzahl(0, 0)}
        eintraege={[]}
      />,
    )
    expect(await screen.findByText('1 überfällig')).toHaveAttribute(
      'style',
      expect.stringContaining('--color-rot-text'),
    )
    expect(screen.getByText(/Offen: 2 · 238,00\s€. Überfällig: 1 · 119,00\s€./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Offen und überfällig' })).toHaveAttribute('href', '/belege?ansicht=Offen')
    unmount()

    renderMitApp(
      <OffenKarte
        offen={kennzahl(2, 238)}
        ueberfaellig={kennzahl(0, 0)}
        wirdEingezogen={kennzahl(0, 0)}
        eintraege={[]}
      />,
    )
    expect(await screen.findByText('2 offen')).toBeInTheDocument()
  })

  it('je Beleg eine Zeile: Name, Fälligkeit (überfällig rot), Betrag', async () => {
    renderMitApp(
      <OffenKarte
        offen={kennzahl(2, 238)}
        ueberfaellig={kennzahl(1, 119)}
        wirdEingezogen={kennzahl(0, 0)}
        eintraege={[
          { belegId: 'a', korrespondent: 'Firma A', brutto: 119, faelligkeitsdatum: '2026-10-28', ueberfaellig: true },
          { belegId: 'b', korrespondent: 'Firma B', brutto: 119, faelligkeitsdatum: '2026-11-30', ueberfaellig: false },
        ]}
      />,
    )
    expect(await screen.findByText('überfällig seit 28.10.')).toHaveAttribute(
      'style',
      expect.stringContaining('--color-rot-text'),
    )
    expect(screen.getByText('fällig am 30.11.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Firma A/ })).toHaveAttribute('href', '/belege/a')
    expect(screen.queryByText(/Wird eingezogen/)).not.toBeInTheDocument()
  })
})

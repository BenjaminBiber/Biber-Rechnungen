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
    expect(link).toHaveTextContent('Wird eingezogen · 1 · 50,00 €')
    expect(link.getAttribute('href')).toContain('zahlstatus=WirdEingezogen')
  })

  it('blendet die Zeile ohne laufende Lastschrift aus', async () => {
    renderMitApp(
      <OffenKarte
        offen={kennzahl(2, 238)}
        ueberfaellig={kennzahl(1, 119)}
        wirdEingezogen={kennzahl(0, 0)}
        eintraege={[]}
      />,
    )
    await screen.findByText('Offen & überfällig')
    expect(screen.queryByText(/Wird eingezogen/)).not.toBeInTheDocument()
  })
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Kachel } from '@/api/typen'
import { SeitenpanelZiel } from '@/components/shell/Seitenpanel'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { kachelIds } from '@/mocks/fixtures/ids'
import { KachelPanel } from './KachelPanel'
import { useDashboardEntwurf } from './useDashboardEntwurf'

function Harness({ start, onLoeschen }: { start: string; onLoeschen: () => void }) {
  // Wie im App-Rahmen steht das Ziel schon beim ersten Rendern bereit.
  const [ziel] = useState(() => document.body.appendChild(document.createElement('div')))
  const { entwurf, aendern } = useDashboardEntwurf(structuredClone(dashboards[0]))
  const [gewaehlt, setGewaehlt] = useState<string | undefined>(start)
  const kachel = entwurf.kacheln.find((k) => k.id === gewaehlt)
  return (
    <SeitenpanelZiel.Provider value={ziel}>
      <button type="button" onClick={() => setGewaehlt(start)}>
        Wählen
      </button>
      <KachelPanel
        kachel={kachel}
        kacheln={entwurf.kacheln}
        onAendern={(k) => aendern({ art: 'kachelAendern', id: k.id, kachel: k })}
        onKacheln={(kacheln) => aendern({ art: 'kacheln', kacheln })}
        onLoeschen={onLoeschen}
        onSchliessen={() => setGewaehlt(undefined)}
        umgebung={{ zeitraum: 'Jahr', jahr: 2026, heute: new Date(2026, 11, 2) }}
      />
      <output data-testid="stand">{JSON.stringify(entwurf.kacheln.find((k) => k.id === start))}</output>
    </SeitenpanelZiel.Provider>
  )
}

function renderPanel(start: string = kachelIds.kosten) {
  const onLoeschen = vi.fn()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <Harness start={start} onLoeschen={onLoeschen} />
    </QueryClientProvider>,
  )
  return { onLoeschen, user: userEvent.setup() }
}

const stand = (): Kachel => JSON.parse(screen.getByTestId('stand').textContent!)
const panel = () => screen.getByRole('dialog', { name: 'Kachel bearbeiten' })

describe('KachelPanel', () => {
  it('Fokus im Titel-Feld; Titel nur per Tastatur ändern; leerer Titel ist ein Fehler', async () => {
    const { user } = renderPanel()
    const titel = within(panel()).getByLabelText('Titel')
    await waitFor(() => expect(titel).toHaveFocus())
    await user.keyboard('{Control>}a{/Control}Ausgaben')
    expect(stand().titel).toBe('Ausgaben')
    await user.keyboard('{Control>}a{/Control}{Backspace}')
    expect(titel).toHaveAttribute('aria-invalid', 'true')
    expect(within(panel()).getByText('Der Titel fehlt.')).toBeInTheDocument()
  })

  it('Gruppierung wählen korrigiert die Anzeigeart; gesperrte Anzeigearten mit sichtbarem Grund', async () => {
    const { user } = renderPanel()
    const anzeige = within(panel()).getByRole('radiogroup', { name: 'Anzeigeart' })
    expect(within(anzeige).getByRole('radio', { name: /^Zahl/ })).toBeChecked()
    expect(within(anzeige).getByRole('radio', { name: /^Balken/ })).toHaveAttribute('aria-disabled', 'true')
    expect(within(anzeige).getByRole('radio', { name: /^Balken/ })).toHaveAccessibleDescription('Nur mit Gruppierung')
    expect(within(anzeige).getAllByText('Nur mit Gruppierung')[0]).toBeVisible()

    const gruppierung = within(panel()).getByLabelText('Gruppierung')
    gruppierung.focus()
    await user.selectOptions(gruppierung, 'Kategorie')
    expect(stand().auswertung).toMatchObject({ gruppierung: 'Kategorie', anzeige: 'Balken' })
    expect(within(anzeige).getByRole('radio', { name: /^Balken/ })).toBeChecked()
    expect(within(anzeige).getByRole('radio', { name: /^Zahl/ })).toHaveAttribute('aria-disabled', 'true')
    expect(within(anzeige).getByText('Nur ohne Gruppierung')).toBeVisible()

    // Ein Klick auf eine gesperrte Anzeigeart ändert nichts.
    await user.click(within(anzeige).getByRole('radio', { name: /^Linie/ }))
    expect(stand().auswertung?.anzeige).toBe('Balken')
    await user.click(within(anzeige).getByRole('radio', { name: /^Ring/ }))
    expect(stand().auswertung?.anzeige).toBe('Ring')
  })

  it('verschieben und Größe ändern über die Knöpfe; an der Grenze gesperrt', async () => {
    const { user } = renderPanel()
    const knopf = (name: string) => within(panel()).getByRole('button', { name })
    expect(knopf('Nach links')).toBeDisabled()
    expect(knopf('Nach oben')).toBeDisabled()
    expect(knopf('Schmaler')).toBeDisabled()
    // Die Kennzahl steht im Standard-Dashboard eine Zeile über ihrer Mindesthöhe.
    expect(knopf('Niedriger')).toBeEnabled()

    knopf('Nach rechts').focus()
    await user.keyboard('{Enter}')
    expect(stand().layout).toMatchObject({ x: 1, y: 0 })
    knopf('Breiter').focus()
    await user.keyboard('{Enter}')
    expect(stand().layout).toMatchObject({ x: 1, b: 3 })
    expect(within(panel()).getByLabelText('Spalte')).toHaveValue(2)
    expect(within(panel()).getByLabelText('Breite')).toHaveValue(3)

    const hoehe = within(panel()).getByLabelText('Höhe')
    // Wie Markieren und Überschreiben (jsdom kann in Zahlenfeldern nicht markieren).
    fireEvent.change(hoehe, { target: { value: '4' } })
    expect(stand().layout.h).toBe(4)
    fireEvent.change(hoehe, { target: { value: '2' } })
    expect(stand().layout.h).toBe(2)
    expect(knopf('Niedriger')).toBeDisabled()
  })

  it('Fertigkachel: nur Titel, Position und Größe, Löschen', async () => {
    const { user, onLoeschen } = renderPanel(kachelIds.skonto)
    expect(within(panel()).getByLabelText('Titel')).toHaveValue('Skonto')
    expect(within(panel()).queryByLabelText('Kennzahl')).not.toBeInTheDocument()
    expect(within(panel()).queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(within(panel()).getByLabelText('Zeile')).toHaveValue(10)
    await user.click(within(panel()).getByRole('button', { name: 'Kachel löschen' }))
    expect(onLoeschen).toHaveBeenCalled()
  })

  it('Filter: Belegarten und Richtung', async () => {
    const { user } = renderPanel()
    await user.click(within(panel()).getByRole('checkbox', { name: 'Gutschrift' }))
    expect(stand().auswertung?.filter.belegarten).toEqual(['Gutschrift'])
    await user.selectOptions(within(panel()).getByLabelText('Richtung'), 'Beide')
    expect(stand().auswertung?.filter.richtung).toBeNull()
  })

  it('Escape schließt das Panel', async () => {
    const { user } = renderPanel()
    await waitFor(() => expect(within(panel()).getByLabelText('Titel')).toHaveFocus())
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Kachel bearbeiten' })).not.toBeInTheDocument())
  })
})

it('zeigt oben die Vorschau der gewählten Kachel; sie ist inert und folgt dem Titel', async () => {
  const { user } = renderPanel()
  const vorschau = panel().querySelector<HTMLElement>('[data-vorschau]')!
  expect(vorschau).toHaveAttribute('inert')
  expect(await within(vorschau).findByRole('heading', { name: 'Kosten', hidden: true })).toBeInTheDocument()
  await user.type(within(panel()).getByLabelText('Titel'), ' neu')
  expect(within(vorschau).getByRole('heading', { name: 'Kosten neu', hidden: true })).toBeInTheDocument()
})

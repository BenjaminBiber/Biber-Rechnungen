import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Kachel } from '@/api/typen'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { kachelIds } from '@/mocks/fixtures/ids'
import { KachelPanel } from './KachelPanel'
import { useDashboardEntwurf } from './useDashboardEntwurf'

function Harness({ start, onLoeschen }: { start: string; onLoeschen: () => void }) {
  const { entwurf, aendern } = useDashboardEntwurf(structuredClone(dashboards[0]))
  const [gewaehlt, setGewaehlt] = useState<string | undefined>(start)
  const kachel = entwurf.kacheln.find((k) => k.id === gewaehlt)
  return (
    <div className="relative">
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
      />
      <output data-testid="stand">{JSON.stringify(entwurf.kacheln.find((k) => k.id === start))}</output>
    </div>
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
    expect(within(panel()).getByText('Nur mit Gruppierung')).toBeVisible()

    const gruppierung = within(panel()).getByLabelText('Gruppierung')
    expect(gruppierung).toHaveTextContent('Keine')
    await user.click(gruppierung)
    await user.click(await screen.findByRole('option', { name: 'Kategorie' }))
    expect(gruppierung).toHaveTextContent('Kategorie')
    expect(stand().auswertung).toMatchObject({ gruppierung: 'Kategorie', anzeige: 'Balken' })
    expect(within(anzeige).getByRole('radio', { name: /^Balken/ })).toBeChecked()
    expect(within(anzeige).getByRole('radio', { name: /^Zahl/ })).toHaveAttribute('aria-disabled', 'true')
    expect(within(panel()).getByText('Nur ohne Gruppierung')).toBeVisible()
    expect(within(anzeige).getByRole('radio', { name: /^Zahl/ })).toHaveAccessibleDescription('Nur ohne Gruppierung')

    // Ein Klick auf eine gesperrte Anzeigeart ändert nichts.
    await user.click(within(anzeige).getByRole('radio', { name: /^Linie/ }))
    expect(stand().auswertung?.anzeige).toBe('Balken')
    await user.click(within(anzeige).getByRole('radio', { name: /^Ring/ }))
    expect(stand().auswertung?.anzeige).toBe('Ring')
  })

  it('verschieben und Größe ändern über die Knöpfe; an der Grenze gesperrt', async () => {
    const { user } = renderPanel()
    // Zugeklappt nennt der Abschnitt nur die Größe.
    const kopf = within(panel()).getByRole('button', { name: 'Position und Größe 2 × 2' })
    expect(kopf).toHaveAttribute('aria-expanded', 'false')
    expect(within(panel()).queryByRole('button', { name: 'Nach links' })).not.toBeInTheDocument()
    await user.click(kopf)
    expect(kopf).toHaveAttribute('aria-expanded', 'true')
    const knopf = (name: string) => within(panel()).getByRole('button', { name })
    expect(knopf('Nach links')).toBeDisabled()
    expect(knopf('Nach oben')).toBeDisabled()
    expect(knopf('Schmaler')).toBeDisabled()
    // Die Kennzahl steht im Standard-Dashboard schon auf ihrer Mindesthöhe.
    expect(knopf('Niedriger')).toBeDisabled()

    // Reine Icon-Knöpfe: der Name steht auch als Tooltip am Knopf.
    expect(knopf('Nach rechts')).toHaveAttribute('title', 'Nach rechts')
    expect(knopf('Nach rechts')).not.toHaveTextContent('Nach rechts')
    expect(within(panel()).getByRole('group', { name: 'Verschieben' })).toContainElement(knopf('Nach oben'))
    expect(within(panel()).getByRole('group', { name: 'Größe' })).toContainElement(knopf('Breiter'))

    // Nach rechts tauscht die Kachel mit ihrer Nachbarin (beide zwei Spalten breit).
    knopf('Nach rechts').focus()
    await user.keyboard('{Enter}')
    expect(stand().layout).toMatchObject({ x: 2, y: 0 })
    knopf('Breiter').focus()
    await user.keyboard('{Enter}')
    expect(stand().layout).toMatchObject({ x: 2, b: 3 })
    expect(within(panel()).getByLabelText('Spalte')).toHaveValue(3)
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
    expect(within(panel()).getByLabelText('Zeile')).toHaveValue(9)
    await user.click(within(panel()).getByRole('button', { name: 'Kachel löschen' }))
    expect(onLoeschen).toHaveBeenCalled()
  })

  it('Filter: zugeklappt mit Zusammenfassung; Belegarten und Richtung', async () => {
    const { user } = renderPanel()
    await user.click(within(panel()).getByRole('button', { name: 'Filter Eingang · alle Belegarten' }))
    await user.click(within(panel()).getByRole('checkbox', { name: 'Gutschrift' }))
    expect(stand().auswertung?.filter.belegarten).toEqual(['Gutschrift'])
    const richtung = within(panel()).getByRole('group', { name: 'Richtung' })
    expect(within(richtung).getByRole('button', { name: 'Eingang' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(richtung).getByRole('button', { name: 'Beide' }))
    expect(stand().auswertung?.filter.richtung).toBeNull()
    expect(within(richtung).getByRole('button', { name: 'Beide' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('Vergleich mit dem Vorjahr ist ein Schalter', async () => {
    const { user } = renderPanel()
    const schalter = within(panel()).getByRole('switch', { name: 'Vergleich mit dem Vorjahr' })
    const vorher = stand().auswertung!.vergleichVorjahr
    expect(schalter).toHaveAttribute('aria-checked', String(vorher))
    await user.click(schalter)
    expect(stand().auswertung?.vergleichVorjahr).toBe(!vorher)
  })

  it('Kopf nennt Art und Anzeigeart; „Fertig“ schließt das Panel', async () => {
    const { user } = renderPanel()
    expect(panel()).toHaveAccessibleDescription('Auswertung · Zahl')
    await user.click(within(panel()).getByRole('button', { name: 'Fertig' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Kachel bearbeiten' })).not.toBeInTheDocument())
  })

  it('gliedert die Felder in Abschnitte; „Kachel löschen“ steht außerhalb des Scrollbereichs', () => {
    renderPanel()
    for (const name of ['Darstellung', 'Daten', 'Gruppen', 'Filter', 'Position und Größe'])
      expect(within(panel()).getByRole('region', { name })).toBeInTheDocument()
    expect(within(panel()).getByRole('region', { name: 'Daten' })).toContainElement(
      within(panel()).getByLabelText('Kennzahl'),
    )
    const loeschen = within(panel()).getByRole('button', { name: 'Kachel löschen' })
    expect(within(panel()).getByRole('region', { name: 'Position und Größe' })).not.toContainElement(loeschen)
    expect(panel().querySelector('[data-vorschau]')).toBeNull()
  })

  it('Escape schließt das Panel', async () => {
    const { user } = renderPanel()
    await waitFor(() => expect(within(panel()).getByLabelText('Titel')).toHaveFocus())
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Kachel bearbeiten' })).not.toBeInTheDocument())
  })
})

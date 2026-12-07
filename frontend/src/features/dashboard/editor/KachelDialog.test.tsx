import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Kachel } from '@/api/typen'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { kachelIds } from '@/mocks/fixtures/ids'
import { KachelDialog } from './KachelDialog'
import { useDashboardEntwurf } from './useDashboardEntwurf'

function Harness({
  start,
  onLoeschen,
  onDuplizieren,
}: {
  start: string
  onLoeschen: () => void
  onDuplizieren?: () => void
}) {
  const { entwurf, aendern } = useDashboardEntwurf(structuredClone(dashboards[0]))
  const [gewaehlt, setGewaehlt] = useState<string | undefined>(start)
  const kachel = entwurf.kacheln.find((k) => k.id === gewaehlt)
  return (
    <div>
      <KachelDialog
        kachel={kachel}
        kacheln={entwurf.kacheln}
        umgebung={{ zeitraum: 'Jahr', jahr: 2026, stichtag: '2026-12-31', heute: new Date() }}
        onAendern={(k) => aendern({ art: 'kachelAendern', id: k.id, kachel: k })}
        onKacheln={(kacheln) => aendern({ art: 'kacheln', kacheln })}
        onLoeschen={onLoeschen}
        onDuplizieren={onDuplizieren}
        onSchliessen={() => setGewaehlt(undefined)}
      />
      <output data-testid="stand">{JSON.stringify(entwurf.kacheln.find((k) => k.id === start))}</output>
    </div>
  )
}

/** Rendert den Dialog in einem Router – die Vorschau der Kachel enthält Links. Wartet, bis er offen ist. */
async function renderDialog(start: string = kachelIds.kosten, { duplizieren = true } = {}) {
  const onLoeschen = vi.fn()
  const onDuplizieren = vi.fn()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <Harness start={start} onLoeschen={onLoeschen} onDuplizieren={duplizieren ? onDuplizieren : undefined} />
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
  return { onLoeschen, onDuplizieren, user: userEvent.setup() }
}

const stand = (): Kachel => JSON.parse(screen.getByTestId('stand').textContent!)
const dialog = () => screen.getByRole('dialog', { name: 'Kachel bearbeiten' })
const reiter = (name: string | RegExp) => within(dialog()).getByRole('tab', { name })

describe('KachelDialog', () => {
  it('Fokus im Titel-Feld; Titel nur per Tastatur ändern; leerer Titel ist ein Fehler', async () => {
    const { user } = await renderDialog()
    const titel = within(dialog()).getByLabelText('Titel')
    await waitFor(() => expect(titel).toHaveFocus())
    await user.keyboard('{Control>}a{/Control}Ausgaben')
    expect(stand().titel).toBe('Ausgaben')
    await user.keyboard('{Control>}a{/Control}{Backspace}')
    expect(titel).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog()).getByText('Der Titel fehlt.')).toBeInTheDocument()
  })

  it('Gruppierung wählen korrigiert die Anzeigeart; der Grund gesperrter Anzeigearten steht im Tooltip', async () => {
    const { user } = await renderDialog()
    const anzeige = within(dialog()).getByRole('radiogroup', { name: 'Anzeigeart' })
    const option = (name: RegExp) => within(anzeige).getByRole('radio', { name })
    expect(option(/^Zahl/)).toBeChecked()
    expect(option(/^Balken/)).toHaveAttribute('aria-disabled', 'true')
    expect(option(/^Balken/)).toHaveAccessibleDescription('Nur mit Gruppierung')
    // Kein sichtbarer Hinweistext unter der Auswahl: der Grund ist Tooltip und Beschreibung für Screenreader.
    expect(option(/^Balken/).closest('label')).toHaveAttribute('title', 'Nur mit Gruppierung')
    expect(within(dialog()).getByText('Nur mit Gruppierung')).toHaveClass('sr-only')

    const gruppierung = within(dialog()).getByLabelText('Gruppierung')
    expect(gruppierung).toHaveTextContent('Keine')
    await user.click(gruppierung)
    await user.click(await screen.findByRole('option', { name: 'Kategorie' }))
    expect(gruppierung).toHaveTextContent('Kategorie')
    expect(stand().auswertung).toMatchObject({ gruppierung: 'Kategorie', anzeige: 'Balken' })
    expect(option(/^Balken/)).toBeChecked()
    expect(option(/^Zahl/)).toHaveAttribute('aria-disabled', 'true')
    expect(option(/^Zahl/)).toHaveAccessibleDescription('Nur ohne Gruppierung')

    // Ein Klick auf eine gesperrte Anzeigeart ändert nichts.
    await user.click(option(/^Linie/))
    expect(stand().auswertung?.anzeige).toBe('Balken')
    await user.click(option(/^Ring/))
    expect(stand().auswertung?.anzeige).toBe('Ring')
  })

  it('unter den Feldern stehen keine Hinweistexte; gesperrte Felder nennen den Grund als Beschreibung', async () => {
    await renderDialog()
    // Kennzahl ohne Gruppierung: Unterteilung und Limit sind gesperrt.
    const unterteilung = within(dialog()).getByLabelText('Unterteilung')
    expect(unterteilung).toBeDisabled()
    expect(unterteilung).toHaveAccessibleDescription()
    const limit = within(dialog()).getByLabelText('Limit')
    expect(limit).toBeDisabled()
    expect(limit).toHaveAccessibleDescription('Nur ohne Zeitachse')
    expect(within(dialog()).getByText('Nur ohne Zeitachse')).toHaveClass('sr-only')
    expect(dialog().querySelector('.hinweis')).toBeNull()
  })

  it('Reiter „Position und Größe“: verschieben und Größe ändern über die Knöpfe; an der Grenze gesperrt', async () => {
    const { user } = await renderDialog()
    expect(within(dialog()).queryByRole('button', { name: 'Nach links' })).not.toBeInTheDocument()
    await user.click(reiter('Position und Größe'))
    const knopf = (name: string) => within(dialog()).getByRole('button', { name })
    expect(knopf('Nach links')).toBeDisabled()
    expect(knopf('Nach oben')).toBeDisabled()
    expect(knopf('Schmaler')).toBeDisabled()
    // Die Kennzahl steht im Standard-Dashboard schon auf ihrer Mindesthöhe.
    expect(knopf('Niedriger')).toBeDisabled()

    // Reine Icon-Knöpfe: der Name steht auch als Tooltip am Knopf.
    expect(knopf('Nach rechts')).toHaveAttribute('title', 'Nach rechts')
    expect(knopf('Nach rechts')).not.toHaveTextContent('Nach rechts')
    expect(within(dialog()).getByRole('group', { name: 'Verschieben' })).toContainElement(knopf('Nach oben'))
    expect(within(dialog()).getByRole('group', { name: 'Größe' })).toContainElement(knopf('Breiter'))

    // Nach rechts tauscht die Kachel mit ihrer Nachbarin (beide zwei Spalten breit).
    knopf('Nach rechts').focus()
    await user.keyboard('{Enter}')
    expect(stand().layout).toMatchObject({ x: 2, y: 0 })
    // Die Seite hinter dem Dialog ist verborgen: der Dialog sagt die neue Lage selbst an.
    expect(within(dialog()).getByText(/^Spalte 3, Zeile 1, Breite 2, Höhe 2$/)).toHaveAttribute('aria-live', 'polite')
    knopf('Breiter').focus()
    await user.keyboard('{Enter}')
    expect(stand().layout).toMatchObject({ x: 2, b: 3 })
    expect(within(dialog()).getByLabelText('Spalte')).toHaveValue(3)
    expect(within(dialog()).getByLabelText('Breite')).toHaveValue(3)

    const hoehe = within(dialog()).getByLabelText('Höhe')
    // Wie Markieren und Überschreiben (jsdom kann in Zahlenfeldern nicht markieren).
    fireEvent.change(hoehe, { target: { value: '4' } })
    expect(stand().layout.h).toBe(4)
    fireEvent.change(hoehe, { target: { value: '2' } })
    expect(stand().layout.h).toBe(2)
    expect(knopf('Niedriger')).toBeDisabled()
  })

  it('Fertigkachel: ohne Reiter, nur Titel sowie Position und Größe; Löschen und Duplizieren', async () => {
    const { user, onLoeschen, onDuplizieren } = await renderDialog(kachelIds.skonto)
    expect(dialog()).toHaveAccessibleDescription('Fertigkachel')
    expect(within(dialog()).queryByRole('tablist')).not.toBeInTheDocument()
    expect(within(dialog()).getByLabelText('Titel')).toHaveValue('Skonto')
    expect(within(dialog()).queryByLabelText('Kennzahl')).not.toBeInTheDocument()
    expect(within(dialog()).queryByRole('radiogroup')).not.toBeInTheDocument()
    const lage = within(dialog()).getByRole('region', { name: 'Position und Größe' })
    expect(within(lage).getByLabelText('Zeile')).toHaveValue(9)
    await user.click(within(dialog()).getByRole('button', { name: 'Duplizieren' }))
    expect(onDuplizieren).toHaveBeenCalled()
    await user.click(within(dialog()).getByRole('button', { name: 'Kachel löschen' }))
    expect(onLoeschen).toHaveBeenCalled()
  })

  it('ohne Platz für eine Kopie fehlt „Duplizieren“', async () => {
    await renderDialog(kachelIds.kosten, { duplizieren: false })
    expect(within(dialog()).queryByRole('button', { name: 'Duplizieren' })).not.toBeInTheDocument()
  })

  it('Reiter „Filter“: Belegarten und Richtung; der Reiter zählt die gesetzten Filter', async () => {
    const { user } = await renderDialog()
    expect(reiter('Filter')).toHaveTextContent(/^Filter$/)
    await user.click(reiter('Filter'))
    // Nichts gewählt heißt „Alle“ – ohne erklärenden Satz.
    expect(within(dialog()).getByRole('group', { name: /^Belegarten/ })).toHaveTextContent('Alle')
    await user.click(within(dialog()).getByRole('checkbox', { name: 'Gutschrift' }))
    expect(stand().auswertung?.filter.belegarten).toEqual(['Gutschrift'])
    expect(reiter(/^Filter/)).toHaveTextContent('Filter1')
    const richtung = within(dialog()).getByRole('group', { name: 'Richtung' })
    expect(within(richtung).getByRole('button', { name: 'Eingang' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(richtung).getByRole('button', { name: 'Beide' }))
    expect(stand().auswertung?.filter.richtung).toBeNull()
    expect(within(richtung).getByRole('button', { name: 'Beide' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('Vergleich mit dem Vorjahr ist ein Schalter', async () => {
    const { user } = await renderDialog()
    const schalter = within(dialog()).getByRole('switch', { name: 'Vergleich mit dem Vorjahr' })
    const vorher = stand().auswertung!.vergleichVorjahr
    expect(schalter).toHaveAttribute('aria-checked', String(vorher))
    await user.click(schalter)
    expect(stand().auswertung?.vergleichVorjahr).toBe(!vorher)
  })

  it('Kopf nennt Art und Anzeigeart; „Fertig“ schließt den Dialog', async () => {
    const { user } = await renderDialog()
    expect(dialog()).toHaveAccessibleDescription('Auswertung · Zahl')
    await user.click(within(dialog()).getByRole('button', { name: 'Fertig' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Kachel bearbeiten' })).not.toBeInTheDocument())
  })

  it('Auswertung: drei Reiter, „Inhalt“ gliedert in Abschnitte; daneben die Vorschau der Kachel', async () => {
    await renderDialog()
    expect(
      within(dialog())
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Inhalt', 'Filter', 'Position und Größe'])
    expect(reiter('Inhalt')).toHaveAttribute('aria-selected', 'true')
    for (const name of ['Darstellung', 'Daten', 'Gruppen'])
      expect(within(dialog()).getByRole('region', { name })).toBeInTheDocument()
    expect(within(dialog()).getByRole('region', { name: 'Daten' })).toContainElement(
      within(dialog()).getByLabelText('Kennzahl'),
    )
    // Die Vorschau zeigt die Kachel selbst, in ihrer Größe im Raster und nicht bedienbar.
    const vorschau = within(dialog()).getByRole('complementary', { name: 'Vorschau' })
    const kachel = vorschau.querySelector<HTMLElement>('[data-vorschau]')!
    expect(kachel).toHaveAttribute('inert')
    expect(kachel.style.height).toBe('128px')
    // Mit den Daten der Auswertung, nicht als Fehlerkachel.
    expect(await within(kachel).findByRole('link', { name: /^Kosten: 20\.845,00\s€/ })).toBeInTheDocument()
    expect(kachel).not.toHaveTextContent('konnte nicht angezeigt werden')
  })

  it('Escape schließt den Dialog', async () => {
    const { user } = await renderDialog()
    await waitFor(() => expect(within(dialog()).getByLabelText('Titel')).toHaveFocus())
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Kachel bearbeiten' })).not.toBeInTheDocument())
  })
})

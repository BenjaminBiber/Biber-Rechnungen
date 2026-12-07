import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http } from 'msw'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DashboardDefinition, DashboardSpeichern } from '@/api/typen'
import { SeitenpanelZiel } from '@/components/shell/Seitenpanel'
import { ToastBereich } from '@/components/toast'
import { alleEntfernen } from '@/components/toast/toast-store'
import { db } from '@/mocks/db'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { kachelIds } from '@/mocks/fixtures/ids'
import { ungueltig } from '@/mocks/handlers/gemeinsam'
import { server } from '@/mocks/server'
import Editor from './Editor'

// Das echte Raster braucht Maus und Layout (prüft der e2e-Test); hier ändern Knöpfe Lage und Wahl über die Helfer.
vi.mock('../raster/RasterBearbeiten', async () => {
  const { bewegen } = await import('../raster/layoutBearbeiten')
  const { kachelIds: ids } = await import('@/mocks/fixtures/ids')
  return {
    RasterBearbeiten: ({
      kacheln,
      onKacheln,
      onWahl,
      onDuplizieren,
    }: {
      kacheln: import('@/api/typen').Kachel[]
      onKacheln: (k: import('@/api/typen').Kachel[], id?: string) => void
      onWahl: (id: string) => void
      onDuplizieren?: (id: string) => void
    }) => (
      <div>
        <p data-testid="lage">x={kacheln.find((k) => k.id === ids.kosten)?.layout.x}</p>
        <p data-testid="titel">{kacheln.map((k) => k.titel).join('|')}</p>
        <button type="button" onClick={() => onKacheln(bewegen(kacheln, ids.kosten, 1, 0), ids.kosten)}>
          Kosten verschieben
        </button>
        <button type="button" onClick={() => onDuplizieren?.(ids.kosten)}>
          Kosten duplizieren
        </button>
        {kacheln.map((k) => (
          <div key={k.id} data-kachel={k.id}>
            <button type="button" onClick={() => onWahl(k.id)}>
              {`${k.titel} wählen`}
            </button>
          </div>
        ))}
      </div>
    ),
  }
})

afterEach(() => act(() => alleEntfernen()))

function renderEditor(dashboard: DashboardDefinition = structuredClone(dashboards[0])) {
  const onFertig = vi.fn()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })

  function Rahmen() {
    // Wie im App-Rahmen steht das Ziel des Seitenpanels schon beim ersten Rendern bereit.
    const [ziel] = useState(() => document.body.appendChild(document.createElement('div')))
    return (
      <SeitenpanelZiel.Provider value={ziel}>
        <Link to="/tags">Andere Seite</Link>
        <Editor
          dashboard={dashboard}
          umgebung={{ zeitraum: 'Jahr', jahr: 2026, stichtag: '2026-12-31', heute: new Date() }}
          onFertig={onFertig}
        />
        <ToastBereich />
      </SeitenpanelZiel.Provider>
    )
  }
  const wurzel = createRootRoute({ component: Rahmen })
  const router = createRouter({
    routeTree: wurzel.addChildren([
      createRoute({ getParentRoute: () => wurzel, path: '/' }),
      createRoute({ getParentRoute: () => wurzel, path: '/tags' }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { onFertig, router }
}

/** Merkt sich die Körper der `PUT /api/dashboards/{id}`. */
function putMitschnitt() {
  const koerper: DashboardSpeichern[] = []
  const mitschnitt = ({ request }: { request: Request }) => {
    const pfad = new URL(request.url).pathname
    if (request.method === 'PUT' && /\/api\/dashboards\/[^/]+$/.test(pfad))
      void request
        .clone()
        .json()
        .then((k: DashboardSpeichern) => koerper.push(k))
  }
  server.events.on('request:start', mitschnitt)
  return { koerper, ende: () => server.events.removeListener('request:start', mitschnitt) }
}

const speichern = () => screen.getByRole('button', { name: 'Speichern' })
const lage = () => screen.getByTestId('lage').textContent
/** Wartet, bis der Editor gerendert ist (der Router lädt asynchron). */
const verschieben = async () => userEvent.click(await screen.findByRole('button', { name: 'Kosten verschieben' }))

describe('Editor', () => {
  it('Speichern ist ohne Änderung gesperrt', async () => {
    renderEditor()
    expect(await screen.findByRole('button', { name: 'Speichern' })).toBeDisabled()
  })

  it('Speichern schickt PUT mit Version und beendet den Modus', async () => {
    const { koerper, ende } = putMitschnitt()
    const { onFertig } = renderEditor()
    await verschieben()
    expect(lage()).toBe('x=2')
    await userEvent.click(speichern())

    await waitFor(() => expect(onFertig).toHaveBeenCalled())
    expect(await screen.findByText('Dashboard gespeichert')).toBeInTheDocument()
    expect(koerper).toHaveLength(1)
    expect(Object.keys(koerper[0]).sort()).toEqual(['kacheln', 'version'])
    expect(koerper[0].version).toBe(1)
    expect(koerper[0].kacheln.find((k) => k.id === kachelIds.kosten)?.layout).toMatchObject({ x: 2, y: 0 })
    expect(db.dashboards[0].version).toBe(2)
    ende()
  })

  it('409: Toast „Neu laden“ setzt den Entwurf auf den neuen Stand zurück; der Modus bleibt', async () => {
    const { onFertig } = renderEditor()
    // Eine zweite Sitzung hat inzwischen gespeichert und dabei „Document Intelligence“ entfernt.
    db.dashboards[0] = {
      ...db.dashboards[0],
      version: 2,
      kacheln: db.dashboards[0].kacheln.filter((k) => k.id !== kachelIds.diVerbrauch),
    }

    await verschieben()
    await userEvent.click(speichern())
    const toast = await screen.findByText('Inzwischen von jemand anderem geändert.')
    await userEvent.click(
      within(toast.closest('[role="alert"]') as HTMLElement).getByRole('button', { name: 'Neu laden' }),
    )

    await waitFor(() => expect(lage()).toBe('x=0'))
    expect(speichern()).toBeDisabled()
    expect(onFertig).not.toHaveBeenCalled()

    // Mit dem neuen Stand klappt das Speichern; die Änderung der anderen Sitzung bleibt erhalten.
    await userEvent.click(screen.getByRole('button', { name: 'Kosten verschieben' }))
    await userEvent.click(speichern())
    await waitFor(() => expect(onFertig).toHaveBeenCalled())
    expect(db.dashboards[0].version).toBe(3)
    expect(db.dashboards[0].kacheln.some((k) => k.id === kachelIds.diVerbrauch)).toBe(false)
  })

  it('400: Text aus dem Problem als Alert in der Leiste', async () => {
    server.use(http.put('*/api/dashboards/:id', () => ungueltig('kacheln', 'Ein Dashboard hat höchstens 40 Kacheln.')))
    const { onFertig } = renderEditor()
    await verschieben()
    await userEvent.click(speichern())
    expect(await screen.findByRole('alert')).toHaveTextContent('Ein Dashboard hat höchstens 40 Kacheln.')
    expect(onFertig).not.toHaveBeenCalled()
  })

  it('die Leiste hat nur noch Kachel hinzufügen, Verwerfen und Speichern', async () => {
    renderEditor()
    await screen.findByRole('button', { name: 'Speichern' })
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dashboard löschen' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Platz in der Dashboard-Auswahl' })).not.toBeInTheDocument()
  })

  it('Rückgängig und Wiederholen: Knöpfe, Strg+Z / Strg+Y, Zähler der Änderungen', async () => {
    renderEditor()
    const zurueck = await screen.findByRole('button', { name: 'Rückgängig' })
    const vor = screen.getByRole('button', { name: 'Wiederholen' })
    expect(screen.getByRole('group', { name: 'Verlauf' })).toContainElement(zurueck)
    expect(zurueck).toBeDisabled()
    expect(vor).toBeDisabled()
    expect(zurueck).toHaveAttribute('aria-keyshortcuts', 'Control+Z')
    expect(screen.queryByText(/ungespeicherte Änderung/)).not.toBeInTheDocument()

    await verschieben()
    await verschieben()
    expect(lage()).toBe('x=4')
    expect(screen.getByText('2 ungespeicherte Änderungen')).toBeInTheDocument()

    await userEvent.click(zurueck)
    expect(lage()).toBe('x=2')
    expect(screen.getByText('1 ungespeicherte Änderung')).toBeInTheDocument()
    expect(screen.getByText('Rückgängig gemacht')).toHaveAttribute('aria-live', 'polite')

    // Strg+Z ganz zurück: nichts mehr zu speichern.
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(lage()).toBe('x=0')
    expect(speichern()).toBeDisabled()
    expect(screen.queryByText(/ungespeicherte Änderung/)).not.toBeInTheDocument()

    await userEvent.keyboard('{Control>}y{/Control}')
    expect(lage()).toBe('x=2')
    await userEvent.click(vor)
    expect(lage()).toBe('x=4')
    expect(vor).toBeDisabled()
  })

  it('Strg+Z im Titel-Feld gilt dem Text, nicht dem Dashboard', async () => {
    renderEditor()
    await verschieben()
    await userEvent.click(screen.getByRole('button', { name: 'Kosten wählen' }))
    const panel = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    await userEvent.click(within(panel).getByLabelText('Titel'))
    await userEvent.keyboard('{Control>}z{/Control}')
    expect(lage()).toBe('x=2')
  })

  it('Duplizieren stellt eine Kopie ans Ende und öffnet sie im Dialog', async () => {
    renderEditor()
    await userEvent.click(await screen.findByRole('button', { name: 'Kosten duplizieren' }))
    const dialog = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    expect(within(dialog).getByLabelText('Titel')).toHaveValue('Kosten (Kopie)')
    expect(screen.getByTestId('titel')).toHaveTextContent(/\|Kosten \(Kopie\)$/)

    // Auch aus dem Dialog heraus: die nächste Kopie ersetzt die offene Kachel im Dialog.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Duplizieren' }))
    await waitFor(() => expect(within(dialog).getByLabelText('Titel')).toHaveValue('Kosten (Kopie) (Kopie)'))
    await waitFor(() => expect(within(dialog).getByLabelText('Titel')).toHaveFocus())
    await userEvent.click(within(dialog).getByRole('button', { name: 'Fertig' }))
    await waitFor(() => expect(speichern()).toBeEnabled())
    expect(screen.getByText('2 ungespeicherte Änderungen')).toBeInTheDocument()
  })

  it('„Fertig“ schließt den Dialog; die Seite dahinter ist solange nicht erreichbar', async () => {
    renderEditor()
    const kosten = await screen.findByRole('button', { name: 'Kosten wählen' })
    await userEvent.click(kosten)
    const dialog = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    expect(dialog).toHaveAccessibleDescription('Auswertung · Zahl')
    // Modal: „Speichern“ gibt es erst wieder, wenn der Dialog zu ist.
    expect(screen.queryByRole('button', { name: 'Speichern' })).not.toBeInTheDocument()
    // Die Vorschau im Dialog zeigt die Kachel, bedienen lässt sie sich nicht.
    expect(dialog.querySelector('[data-vorschau]')).toHaveAttribute('inert')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Fertig' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Kachel bearbeiten' })).not.toBeInTheDocument())
    await waitFor(() => expect(kosten).toHaveFocus())
    expect(speichern()).toBeDisabled()
  })

  it('Fehler des Entwurfs stehen als Liste in der Leiste; Speichern bleibt gesperrt', async () => {
    const dashboard = structuredClone(dashboards[0])
    dashboard.kacheln = dashboard.kacheln.map((k) =>
      k.id === kachelIds.kosten ? { ...k, auswertung: { ...k.auswertung!, anzeige: 'Linie' } } : k,
    )
    renderEditor(dashboard)
    await verschieben()
    const liste = screen.getByRole('list', { name: 'Vor dem Speichern beheben' })
    expect(within(liste).getByRole('listitem')).toHaveTextContent(
      'Kosten: Die Anzeigeart „Linie“ passt nicht zur Gruppierung „Keine“.',
    )
    expect(speichern()).toBeDisabled()
  })

  it('Verwerfen ohne Änderungen beendet sofort', async () => {
    const { onFertig } = renderEditor()
    await userEvent.click(await screen.findByRole('button', { name: 'Verwerfen' }))
    expect(onFertig).toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('Verwerfen mit Änderungen fragt nach und speichert nichts', async () => {
    const { koerper, ende } = putMitschnitt()
    const { onFertig } = renderEditor()
    await verschieben()

    await userEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    let dialog = await screen.findByRole('alertdialog', { name: 'Änderungen verwerfen?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Weiter bearbeiten' }))
    expect(onFertig).not.toHaveBeenCalled()
    expect(lage()).toBe('x=2')

    await userEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    dialog = await screen.findByRole('alertdialog', { name: 'Änderungen verwerfen?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Verwerfen' }))
    expect(onFertig).toHaveBeenCalled()
    expect(koerper).toHaveLength(0)
    expect(db.dashboards[0].version).toBe(1)
    ende()
  })

  it('Lage geändert: das Ergebnis wird angesagt', async () => {
    renderEditor()
    await verschieben()
    expect(screen.getByText(/^Spalte 3, Zeile 1, Breite \d+, Höhe \d+$/)).toHaveAttribute('aria-live', 'polite')
  })

  it('Katalog: die gewählte Vorlage landet im Entwurf, der Dialog öffnet mit Fokus im Titel', async () => {
    const { koerper, ende } = putMitschnitt()
    renderEditor()
    await userEvent.click(await screen.findByRole('button', { name: 'Kachel hinzufügen' }))
    const katalog = await screen.findByRole('dialog', { name: 'Kachel hinzufügen' })
    await userEvent.click(within(katalog).getByRole('button', { name: /^Rangliste/ }))

    const dialog = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    const titel = within(dialog).getByLabelText('Titel')
    await waitFor(() => expect(titel).toHaveFocus())
    expect(titel).toHaveValue('Rangliste')
    expect(within(dialog).getByLabelText('Gruppierung')).toHaveTextContent('Korrespondent')
    expect(screen.queryByRole('dialog', { name: 'Kachel hinzufügen' })).not.toBeInTheDocument()

    await userEvent.clear(titel)
    await userEvent.type(titel, 'Größte Lieferanten')
    expect(screen.getByTestId('titel')).toHaveTextContent('Größte Lieferanten')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Fertig' }))
    await waitFor(() => expect(speichern()).toBeEnabled())
    await userEvent.click(speichern())
    await waitFor(() => expect(koerper).toHaveLength(1))
    const neu = koerper[0].kacheln.find((k) => k.titel === 'Größte Lieferanten')
    expect(neu).toMatchObject({ art: 'Auswertung', auswertung: { gruppierung: 'Korrespondent', limit: 5 } })
    expect(neu?.layout).toMatchObject({ x: 0, b: 4, h: 6 })
    ende()
  })

  it('Kachel löschen: weg aus dem Entwurf, der Fokus geht an „Kachel hinzufügen“', async () => {
    renderEditor()
    await userEvent.click(await screen.findByRole('button', { name: 'Kosten wählen' }))
    const panel = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    await userEvent.click(within(panel).getByRole('button', { name: 'Kachel löschen' }))

    expect(lage()).toBe('x=')
    expect(screen.queryByRole('button', { name: 'Kosten wählen' })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Kachel hinzufügen' })).toHaveFocus())
    expect(speichern()).toBeEnabled()
  })

  it('Dialog mit Escape schließen gibt den Fokus an die Kachel zurück', async () => {
    renderEditor()
    const kosten = await screen.findByRole('button', { name: 'Kosten wählen' })
    await userEvent.click(kosten)
    await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(kosten).toHaveFocus())
  })

  it('Handy-Dashboard: bearbeitet im Handy statt im Raster; der Dialog nennt das Handy-Dashboard', async () => {
    renderEditor(structuredClone(dashboards[1]))
    expect(await screen.findByRole('figure', { name: 'Handy' })).toBeInTheDocument()
    expect(screen.queryByTestId('lage')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Kachel Inbox bearbeiten' }))
    const panel = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    await userEvent.click(within(panel).getByRole('button', { name: 'Kachel löschen' }))
    await userEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Änderungen verwerfen?' })
    expect(dialog).toHaveTextContent('Die ungespeicherten Änderungen am Handy-Dashboard gehen verloren.')
  })

  it('Verlassen der Seite mit ungespeicherten Änderungen fragt nach', async () => {
    const { router, onFertig } = renderEditor()
    // Ohne Änderung kein Nachfragen.
    await userEvent.click(await screen.findByRole('link', { name: 'Andere Seite' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/tags'))
    await act(() => router.navigate({ to: '/' }))

    await verschieben()
    await userEvent.click(screen.getByRole('link', { name: 'Andere Seite' }))
    let dialog = await screen.findByRole('alertdialog', { name: 'Ungespeicherte Änderungen verwerfen?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Weiter bearbeiten' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(router.state.location.pathname).toBe('/')
    expect(lage()).toBe('x=2')

    await userEvent.click(screen.getByRole('link', { name: 'Andere Seite' }))
    dialog = await screen.findByRole('alertdialog', { name: 'Ungespeicherte Änderungen verwerfen?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Verwerfen und verlassen' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/tags'))
    expect(onFertig).not.toHaveBeenCalled()
  })
})

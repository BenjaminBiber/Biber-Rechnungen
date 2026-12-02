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
import { dashboardIds, kachelIds } from '@/mocks/fixtures/ids'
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
    }: {
      kacheln: import('@/api/typen').Kachel[]
      onKacheln: (k: import('@/api/typen').Kachel[], id?: string) => void
      onWahl: (id: string) => void
    }) => (
      <div>
        <p data-testid="lage">x={kacheln.find((k) => k.id === ids.kosten)?.layout.x}</p>
        <p data-testid="titel">{kacheln.map((k) => k.titel).join('|')}</p>
        <button type="button" onClick={() => onKacheln(bewegen(kacheln, ids.kosten, 1, 0), ids.kosten)}>
          Kosten verschieben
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
  const onGeloescht = vi.fn()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })

  function Rahmen() {
    // Wie im App-Rahmen steht das Ziel des Seitenpanels schon beim ersten Rendern bereit.
    const [ziel] = useState(() => document.body.appendChild(document.createElement('div')))
    return (
      <SeitenpanelZiel.Provider value={ziel}>
        <Link to="/tags">Andere Seite</Link>
        <Editor
          dashboard={dashboard}
          umgebung={{ zeitraum: 'Jahr', jahr: 2026, heute: new Date() }}
          onFertig={onFertig}
          onGeloescht={onGeloescht}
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
  return { onFertig, onGeloescht, router }
}

/** Merkt sich die Körper der `PUT /api/dashboards/{id}`. */
function putMitschnitt() {
  const koerper: DashboardSpeichern[] = []
  const mitschnitt = ({ request }: { request: Request }) => {
    const pfad = new URL(request.url).pathname
    if (request.method === 'PUT' && /\/api\/dashboards\/[^/]+$/.test(pfad) && !pfad.endsWith('/reihenfolge'))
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
    expect(lage()).toBe('x=1')
    await userEvent.click(speichern())

    await waitFor(() => expect(onFertig).toHaveBeenCalled())
    expect(await screen.findByText('Dashboard gespeichert')).toBeInTheDocument()
    expect(koerper).toHaveLength(1)
    expect(koerper[0]).toMatchObject({ name: 'Überblick', istMobil: false, version: 1 })
    expect(koerper[0].kacheln.find((k) => k.id === kachelIds.kosten)?.layout).toMatchObject({ x: 1, y: 0 })
    expect(db.dashboards[0].version).toBe(2)
    ende()
  })

  it('409: Toast „Neu laden“ setzt den Entwurf auf den neuen Stand zurück; der Modus bleibt', async () => {
    const { onFertig } = renderEditor()
    // Eine zweite Sitzung hat inzwischen gespeichert.
    db.dashboards[0] = { ...db.dashboards[0], name: 'Von woanders', version: 2 }

    await verschieben()
    await userEvent.click(speichern())
    const toast = await screen.findByText('Inzwischen von jemand anderem geändert.')
    await userEvent.click(
      within(toast.closest('[role="alert"]') as HTMLElement).getByRole('button', { name: 'Neu laden' }),
    )

    await waitFor(() => expect(lage()).toBe('x=0'))
    expect(speichern()).toBeDisabled()
    expect(onFertig).not.toHaveBeenCalled()

    // Mit dem neuen Stand klappt das Speichern; der Name der anderen Sitzung bleibt erhalten.
    await userEvent.click(screen.getByRole('button', { name: 'Kosten verschieben' }))
    await userEvent.click(speichern())
    await waitFor(() => expect(onFertig).toHaveBeenCalled())
    expect(db.dashboards[0]).toMatchObject({ name: 'Von woanders', version: 3 })
  })

  it('400: Text aus dem Problem in der Leiste', async () => {
    server.use(
      http.put('*/api/dashboards/:id', () => ungueltig('name', 'Ein Dashboard mit diesem Namen gibt es schon.')),
    )
    const { onFertig } = renderEditor()
    await verschieben()
    await userEvent.click(speichern())
    expect(await screen.findByRole('alert')).toHaveTextContent('Ein Dashboard mit diesem Namen gibt es schon.')
    expect(onFertig).not.toHaveBeenCalled()
    // Der Namensfehler steht am Feld; Tippen räumt ihn weg.
    const name = screen.getByLabelText('Name')
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveAccessibleDescription('Ein Dashboard mit diesem Namen gibt es schon.')
    await userEvent.type(name, ' 2')
    expect(name).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('400 eines anderen Feldes: Alert in der Leiste, Name bleibt gültig', async () => {
    server.use(http.put('*/api/dashboards/:id', () => ungueltig('kacheln', 'Ein Dashboard hat höchstens 40 Kacheln.')))
    renderEditor()
    await verschieben()
    await userEvent.click(speichern())
    expect(await screen.findByRole('alert')).toHaveTextContent('Ein Dashboard hat höchstens 40 Kacheln.')
    expect(screen.getByLabelText('Name')).not.toHaveAttribute('aria-invalid')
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

  it('leerer Name: Fehler am Feld statt in der Liste; Speichern gesperrt', async () => {
    renderEditor()
    const name = await screen.findByLabelText('Name')
    await userEvent.clear(name)
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveAccessibleDescription('Der Name fehlt.')
    expect(screen.queryByRole('list', { name: 'Vor dem Speichern beheben' })).not.toBeInTheDocument()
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
    expect(lage()).toBe('x=1')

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
    expect(screen.getByText(/^Spalte 2, Zeile 1, Breite \d+, Höhe \d+$/)).toHaveAttribute('aria-live', 'polite')
  })

  it('Katalog: die gewählte Vorlage landet im Entwurf, das Panel öffnet mit Fokus im Titel', async () => {
    const { koerper, ende } = putMitschnitt()
    renderEditor()
    await userEvent.click(await screen.findByRole('button', { name: 'Kachel hinzufügen' }))
    const katalog = await screen.findByRole('dialog', { name: 'Kachel hinzufügen' })
    await userEvent.click(within(katalog).getByRole('button', { name: /^Rangliste/ }))

    const panel = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    const titel = within(panel).getByLabelText('Titel')
    await waitFor(() => expect(titel).toHaveFocus())
    expect(titel).toHaveValue('Rangliste')
    expect(within(panel).getByLabelText('Gruppierung')).toHaveValue('Korrespondent')
    expect(screen.queryByRole('dialog', { name: 'Kachel hinzufügen' })).not.toBeInTheDocument()

    await userEvent.clear(titel)
    await userEvent.type(titel, 'Größte Lieferanten')
    expect(screen.getByTestId('titel')).toHaveTextContent('Größte Lieferanten')
    await userEvent.click(speichern())
    await waitFor(() => expect(koerper).toHaveLength(1))
    const neu = koerper[0].kacheln.find((k) => k.titel === 'Größte Lieferanten')
    expect(neu).toMatchObject({ art: 'Auswertung', auswertung: { gruppierung: 'Korrespondent', limit: 5 } })
    expect(neu?.layout).toMatchObject({ x: 0, b: 4, h: 5 })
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

  it('Panel schließen gibt den Fokus an die Kachel zurück', async () => {
    renderEditor()
    const kosten = await screen.findByRole('button', { name: 'Kosten wählen' })
    await userEvent.click(kosten)
    await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(kosten).toHaveFocus())
  })

  it('Mobil-Schalter: Überblick lässt sich markieren, das Handy-Dashboard nicht abwählen', async () => {
    const { koerper, ende } = putMitschnitt()
    renderEditor()
    const schalter = await screen.findByRole('switch', { name: 'Auf dem Handy anzeigen' })
    expect(schalter).not.toBeChecked()
    await userEvent.click(schalter)
    expect(schalter).toBeChecked()
    expect(schalter).toHaveAccessibleDescription('Das bisherige Handy-Dashboard verliert die Markierung.')
    await userEvent.click(speichern())
    await waitFor(() => expect(koerper).toHaveLength(1))
    expect(koerper[0].istMobil).toBe(true)
    ende()
  })

  it('Mobil-Schalter ist beim Handy-Dashboard gesperrt und nennt den Grund', async () => {
    renderEditor(structuredClone(dashboards[1]))
    const schalter = await screen.findByRole('switch', { name: 'Auf dem Handy anzeigen' })
    expect(schalter).toBeChecked()
    expect(schalter).toBeDisabled()
    expect(schalter).toHaveAccessibleDescription('Markiere stattdessen ein anderes Dashboard')
  })

  it('Reiter verschieben: sofort gespeichert; mit ungespeicherten Änderungen gesperrt', async () => {
    renderEditor()
    const rechts = await screen.findByRole('button', { name: 'Reiter nach rechts' })
    await waitFor(() => expect(rechts).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Reiter nach links' })).toHaveAccessibleDescription('Schon ganz links')

    await userEvent.click(rechts)
    await waitFor(() =>
      expect([...db.dashboards].sort((a, b) => a.reihenfolge - b.reihenfolge).map((d) => d.id)).toEqual([
        dashboardIds.mobil,
        dashboardIds.ueberblick,
      ]),
    )

    await verschieben()
    expect(screen.getByRole('button', { name: 'Reiter nach links' })).toHaveAccessibleDescription(
      'Erst speichern oder verwerfen',
    )
    expect(screen.getByRole('button', { name: 'Reiter nach rechts' })).toBeDisabled()
  })

  it('Dashboard löschen fragt nach, löscht mit der Version und meldet sich', async () => {
    const { onGeloescht, onFertig } = renderEditor()
    const loeschen = await screen.findByRole('button', { name: 'Dashboard löschen' })
    await waitFor(() => expect(loeschen).toBeEnabled())
    await userEvent.click(loeschen)
    const dialog = await screen.findByRole('alertdialog', { name: 'Dashboard „Überblick“ löschen?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Dashboard löschen' }))

    await waitFor(() => expect(onGeloescht).toHaveBeenCalled())
    expect(onFertig).not.toHaveBeenCalled()
    expect(await screen.findByText('Dashboard „Überblick“ gelöscht')).toBeInTheDocument()
    expect(db.dashboards.map((d) => d.id)).toEqual([dashboardIds.mobil])
  })

  it('das letzte Dashboard lässt sich nicht löschen', async () => {
    db.dashboards = db.dashboards.filter((d) => d.id === dashboardIds.ueberblick)
    renderEditor()
    const loeschen = await screen.findByRole('button', { name: 'Dashboard löschen' })
    await waitFor(() =>
      expect(loeschen).toHaveAccessibleDescription('Das letzte Dashboard kann nicht gelöscht werden.'),
    )
    expect(loeschen).toBeDisabled()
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
    expect(lage()).toBe('x=1')

    await userEvent.click(screen.getByRole('link', { name: 'Andere Seite' }))
    dialog = await screen.findByRole('alertdialog', { name: 'Ungespeicherte Änderungen verwerfen?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Verwerfen und verlassen' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/tags'))
    expect(onFertig).not.toHaveBeenCalled()
  })
})

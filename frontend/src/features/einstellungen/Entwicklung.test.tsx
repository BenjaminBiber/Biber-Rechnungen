import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { anmeldeWeiterleitung } from '@/api/client'
import { db } from '@/mocks/db'
import { server } from '@/mocks/server'
import { szenario } from '@/mocks/szenarien'
import { routeTree } from '@/routeTree.gen'

const ALLES_LOESCHEN = '/api/entwicklung/alles-loeschen'

/** Rendert die echte App ab `pfad` und merkt sich die Aufrufe von „Alles löschen“. */
function renderSeite(pfad: string) {
  const aufrufe: string[] = []
  const mitschnitt = ({ request }: { request: Request }) => {
    const url = new URL(request.url)
    if (url.pathname === ALLES_LOESCHEN) aufrufe.push(request.method)
  }
  server.events.on('request:start', mitschnitt)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [pfad] }),
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { user, router, aufrufe, ende: () => server.events.removeListener('request:start', mitschnitt) }
}

function alsEntwicklungsversion() {
  db.einstellungen = { ...db.einstellungen, umgebung: { ...db.einstellungen.umgebung, entwicklungsversion: true } }
}

const T = { timeout: 5000 }
const navigation = () => screen.findByRole('navigation', { name: 'Einstellungsbereiche' }, T)

describe('Einstellungen Entwicklung', { timeout: 20000 }, () => {
  it('im Betrieb gibt es keinen Bereich „Entwicklung“', async () => {
    const { ende } = renderSeite('/einstellungen')
    const nav = await navigation()
    await within(nav).findByRole('link', { name: /Prüfungen/ }, T)
    expect(within(nav).queryByRole('link', { name: /Entwicklung/ })).not.toBeInTheDocument()
    ende()
  })

  it('in der Entwicklungsversion steht „Entwicklung“ als eigene Gruppe in Navigation und Auswahlliste', async () => {
    alsEntwicklungsversion()
    const { ende } = renderSeite('/einstellungen')
    const nav = await navigation()
    const link = await within(nav).findByRole('link', { name: /Entwicklung/ }, T)
    expect(link).toHaveAttribute('href', '/einstellungen/entwicklung')
    expect(within(nav).getByRole('group', { name: 'Entwicklung' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('combobox', { name: 'Bereich' })).getByRole('option', { name: 'Entwicklung' }),
    ).toBeInTheDocument()
    ende()
  })

  it('ohne Admin-Rolle gibt es den Bereich auch in der Entwicklungsversion nicht', async () => {
    alsEntwicklungsversion()
    szenario.rolle('Benutzer')
    const { ende } = renderSeite('/einstellungen/entwicklung')
    expect(await screen.findByText('Nur in der Entwicklungsversion für Admins verfügbar.', {}, T)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Alles löschen/ })).not.toBeInTheDocument()
    const nav = await navigation()
    expect(within(nav).queryByRole('link', { name: /Entwicklung/ })).not.toBeInTheDocument()
    ende()
  })

  it('Abbrechen im Dialog löscht nichts', async () => {
    alsEntwicklungsversion()
    const { user, aufrufe, ende } = renderSeite('/einstellungen/entwicklung')
    await user.click(await screen.findByRole('button', { name: 'Alles löschen' }, T))
    const dialog = await screen.findByRole('alertdialog', { name: 'Wirklich alles löschen?' }, T)
    await user.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(aufrufe).toEqual([])
    ende()
  })

  it('Alles löschen ruft die API und führt zur Ersteinrichtung', async () => {
    // Nach dem Zurücksetzen antworten offene Abfragen mit 401; die Vollseiten-Weiterleitung kann jsdom nicht.
    const weiter = vi.spyOn(anmeldeWeiterleitung, 'ausfuehren').mockImplementation(() => {})
    alsEntwicklungsversion()
    const { user, router, aufrufe, ende } = renderSeite('/einstellungen/entwicklung')
    await user.click(await screen.findByRole('button', { name: 'Alles löschen' }, T))
    const dialog = await screen.findByRole('alertdialog', { name: 'Wirklich alles löschen?' }, T)
    await user.click(within(dialog).getByRole('button', { name: 'Alles löschen' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/anmelden'), T)
    expect(aufrufe).toEqual(['POST'])
    expect(await screen.findByText('Admin-Konto anlegen', {}, T)).toBeInTheDocument()
    ende()
    weiter.mockRestore()
  })
})

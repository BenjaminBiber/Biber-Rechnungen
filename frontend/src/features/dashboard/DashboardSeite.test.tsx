import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { AuswertungErgebnis } from '@/api/typen'
import { db } from '@/mocks/db'
import { dashboardIds, kachelIds } from '@/mocks/fixtures/ids'
import { zeitraumAufloesen } from '@/mocks/handlers/auswertung'
import { server } from '@/mocks/server'
import { szenario } from '@/mocks/szenarien'
import { routeTree } from '@/routeTree.gen'

/** Rendert die echte App ab `pfad` und merkt sich die Anfragen der Kacheldaten und des festen Dashboards. */
function renderDashboard(pfad = '/?jahr=2026') {
  const kachelAnfragen: URL[] = []
  const mitschnitt = ({ request }: { request: Request }) => {
    const url = new URL(request.url)
    if (/\/api\/dashboards\/.+\/daten$/.test(url.pathname)) kachelAnfragen.push(url)
  }
  server.events.on('request:start', mitschnitt)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [pfad] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return {
    router,
    kachelAnfragen,
    ende: () => server.events.removeListener('request:start', mitschnitt),
  }
}

/** Ergebnis ohne Zeilen im Jahr 2026; `teil` überschreibt einzelne Felder. */
const leeresErgebnis = (teil: Partial<AuswertungErgebnis> = {}): AuswertungErgebnis => ({
  zeitraum: { von: '2026-01-01', bis: '2026-12-31', bezeichnung: '2026' },
  zeilen: [],
  summe: 0,
  anzahlBelege: 0,
  mehrfachzuordnung: false,
  hinweise: [],
  ...teil,
})

const zahl = (name: RegExp) => screen.findByRole('link', { name }, { timeout: 5000 })
/** Platz einer Kachel im Raster (wartet, bis das Dashboard geladen ist). */
const kachel = (id: string) =>
  waitFor(() => {
    const element = document.querySelector<HTMLElement>(`[data-kachel="${id}"]`)
    expect(element).not.toBeNull()
    return element!
  })

describe('Dashboard', () => {
  it('zeigt die gespeicherten Dashboards als Reiter, „Überblick“ zuerst', async () => {
    renderDashboard()
    const reiter = await screen.findAllByRole('tab')
    expect(reiter.map((r) => r.textContent)).toEqual(['Überblick', expect.stringMatching(/^Mobil/)])
    expect(reiter[0]).toHaveAttribute('aria-selected', 'true')
  })

  it('Reiterwechsel schreibt ?dashboard=…; ein unbekannter Wert fällt auf das erste zurück', async () => {
    const { router } = renderDashboard('/?jahr=2026&dashboard=gibt-es-nicht')
    const mobil = await screen.findByRole('tab', { name: /^Mobil/ })
    expect(screen.getByRole('tab', { name: 'Überblick' })).toHaveAttribute('aria-selected', 'true')

    await userEvent.click(mobil)
    await waitFor(() => expect(router.state.location.search).toMatchObject({ dashboard: dashboardIds.mobil }))
    expect(mobil).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByRole('link', { name: /^Inbox:/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Skonto' })).not.toBeInTheDocument()
  })

  it('zeigt die Kennzahlen der Fixtures mit den richtigen Linkzielen', async () => {
    renderDashboard('/?jahr=2026&zeitraum=Jahr')
    const jahr = await zahl(/^Kosten im Jahr:/)
    expect(jahr).toHaveTextContent('20.845,00 €')
    // „Jahr bis Stichtag“: Der Link endet am Stichtag, den der Server mitliefert.
    const { bis } = zeitraumAufloesen('JahrBisStichtag', 'Jahr', 2026)
    expect(jahr).toHaveAttribute('href', `/belege?von=2026-01-01&bis=${bis}&richtung=Eingang`)
    // „Kosten“ folgt dem Umschalter (hier: Jahr).
    expect(await zahl(/^Kosten:/)).toHaveAttribute('href', '/belege?von=2026-01-01&bis=2026-12-31&richtung=Eingang')

    const offen = await zahl(/^Offen:/)
    expect(offen).toHaveTextContent('9 Belege')
    expect(offen).toHaveAttribute('href', '/belege?ansicht=Offen&richtung=Eingang&belegarten=%5B%22Rechnung%22%5D')
    expect(await zahl(/^Überfällig:/)).toHaveTextContent('2 Belege')
    expect(await zahl(/^Inbox:/)).toHaveTextContent('12')
    expect(await zahl(/^Inbox:/)).toHaveAttribute('href', '/belege?ansicht=Inbox')
    expect(await zahl(/^Zu prüfen:/)).toHaveAttribute('href', '/belege?ansicht=ZuPruefen')
  })

  it('Zeitraum und Jahr gehen in die Kachel-Anfragen', async () => {
    const { router, kachelAnfragen, ende } = renderDashboard()
    await zahl(/^Kosten im Jahr:/)
    await waitFor(() => expect(kachelAnfragen.at(-1)?.searchParams.get('zeitraum')).toBe('Jahr'))
    expect(kachelAnfragen.at(-1)?.searchParams.get('jahr')).toBe('2026')

    await userEvent.click(screen.getByRole('button', { name: 'Monat' }))
    await waitFor(() => expect(kachelAnfragen.at(-1)?.searchParams.get('zeitraum')).toBe('Monat'))
    expect(router.state.location.search).toMatchObject({ zeitraum: 'Monat', jahr: 2026 })
    expect(screen.getByRole('button', { name: 'Monat' })).toHaveAttribute('aria-pressed', 'true')
    // Die Kachel „Kosten“ (Zeitraum Dashboard) zeigt und verlinkt jetzt einen Monat.
    await waitFor(async () =>
      expect((await zahl(/^Kosten:/)).getAttribute('href')).toMatch(/^\/belege\?von=2026-\d\d-01&bis=2026-\d\d-\d\d&/),
    )

    const vorjahr = String(new Date().getFullYear() - 1)
    await userEvent.selectOptions(screen.getByLabelText('Jahr'), vorjahr)
    await waitFor(() => expect(kachelAnfragen.at(-1)?.searchParams.get('jahr')).toBe(vorjahr))
    expect(router.state.location.search).toMatchObject({ jahr: Number(vorjahr) })
    ende()
  })

  it('Fertigkacheln teilen sich eine Anfrage, die der Zeitraum-Umschalter nicht wiederholt', async () => {
    const anfragen: URL[] = []
    const mitschnitt = ({ request }: { request: Request }) => {
      const url = new URL(request.url)
      if (url.pathname === '/api/dashboard') anfragen.push(url)
    }
    server.events.on('request:start', mitschnitt)
    const { kachelAnfragen, ende } = renderDashboard()
    expect(await screen.findByText('16,71 €')).toBeInTheDocument()
    expect(anfragen).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Quartal' }))
    await waitFor(() => expect(kachelAnfragen.at(-1)?.searchParams.get('zeitraum')).toBe('Quartal'))
    expect(anfragen).toHaveLength(1)
    server.events.removeListener('request:start', mitschnitt)
    ende()
  })

  it('zeigt den Zeitraum-Umschalter nur, wenn eine Kachel den Zeitraum des Dashboards nutzt', async () => {
    renderDashboard()
    expect(await screen.findByRole('group', { name: 'Zeitraum' })).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('tab', { name: /^Mobil/ }))
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Zeitraum' })).not.toBeInTheDocument())
    expect(screen.getByLabelText('Jahr')).toBeInTheDocument()
  })

  it('Auswertungs-Kachel: eigener Ladezustand', async () => {
    server.use(http.get(`*/api/dashboards/:id/kacheln/${kachelIds.topKorrespondenten}/daten`, () => delay('infinite')))
    renderDashboard()
    const top = await kachel(kachelIds.topKorrespondenten)
    expect(await within(top).findByLabelText('Top-Korrespondenten wird geladen')).toBeInTheDocument()
    expect(await zahl(/^Kosten im Jahr:/)).toBeInTheDocument()
  })

  it('Auswertungs-Kachel: Leerzustand mit den Hinweisen der Engine', async () => {
    server.use(
      http.get(`*/api/dashboards/:id/kacheln/${kachelIds.topKorrespondenten}/daten`, () =>
        HttpResponse.json(leeresErgebnis({ hinweise: ['Eine gefilterte Kategorie gibt es nicht mehr.'] })),
      ),
    )
    renderDashboard()
    const top = await kachel(kachelIds.topKorrespondenten)
    expect(await within(top).findByText('Keine Belege im Zeitraum.')).toBeInTheDocument()
    expect(within(top).getByText('Eine gefilterte Kategorie gibt es nicht mehr.')).toBeInTheDocument()
  })

  it('Zeitachse ohne Belege: Leertext statt leerem Achsenkreuz; Zahl-Kacheln zeigen 0', async () => {
    const nullMonate = Array.from({ length: 12 }, (_, i) => ({
      schluessel: `2026-${String(i + 1).padStart(2, '0')}`,
      bezeichnung: `Monat ${i + 1}`,
      wert: 0,
      anzahlBelege: 0,
      teile: [],
    }))
    server.use(
      http.get(`*/api/dashboards/:id/kacheln/${kachelIds.kostenProMonat}/daten`, () =>
        HttpResponse.json(leeresErgebnis({ zeilen: nullMonate })),
      ),
      http.get(`*/api/dashboards/:id/kacheln/${kachelIds.kosten}/daten`, () =>
        HttpResponse.json(
          leeresErgebnis({
            zeilen: [{ schluessel: 'gesamt', bezeichnung: 'Gesamt', wert: 0, anzahlBelege: 0, teile: [] }],
          }),
        ),
      ),
    )
    renderDashboard()
    const monate = await kachel(kachelIds.kostenProMonat)
    expect(await within(monate).findByText('Keine Belege im Zeitraum.')).toBeInTheDocument()
    expect(within(monate).queryByRole('table')).not.toBeInTheDocument()
    expect(await zahl(/^Kosten:/)).toHaveTextContent('0,00 €')
  })

  it('unbekannte Anzeigeart (neuer Server, altes Frontend): Fehler nur dieser Kachel', async () => {
    db.dashboards[0] = {
      ...db.dashboards[0],
      kacheln: db.dashboards[0].kacheln.map((k) =>
        k.id === kachelIds.topKorrespondenten
          ? { ...k, auswertung: { ...k.auswertung!, anzeige: 'Sankey' as never } }
          : k,
      ),
    }
    renderDashboard()
    const top = await kachel(kachelIds.topKorrespondenten)
    expect(await within(top).findByText(/Diese Anzeigeart kennt die App noch nicht/)).toBeInTheDocument()
    expect(await zahl(/^Kosten im Jahr:/)).toHaveTextContent('20.845,00 €')
  })

  it('Fehlergrenze je Kachel: ein Renderfehler lässt die anderen Kacheln stehen', async () => {
    const konsole = vi.spyOn(console, 'error').mockImplementation(() => {})
    server.use(
      http.get(`*/api/dashboards/:id/kacheln/${kachelIds.topKorrespondenten}/daten`, () =>
        HttpResponse.json({ ...leeresErgebnis(), zeilen: null }),
      ),
    )
    renderDashboard()
    const top = await kachel(kachelIds.topKorrespondenten)
    expect(await within(top).findByText('Diese Kachel konnte nicht angezeigt werden.')).toBeInTheDocument()
    expect(within(top).getByRole('button', { name: 'Erneut versuchen: Top-Korrespondenten' })).toBeInTheDocument()
    expect(await zahl(/^Kosten im Jahr:/)).toHaveTextContent('20.845,00 €')
    expect(await screen.findByRole('table', { name: 'Gesamtkosten pro Monat 2026' })).toBeInTheDocument()
    konsole.mockRestore()
  })

  it('der Fehler einer Kachel lässt die anderen stehen; „Erneut versuchen“ lädt nur sie nach', async () => {
    let fehler = true
    server.use(
      http.get(`*/api/dashboards/:id/kacheln/${kachelIds.kostenProMonat}/daten`, () =>
        fehler ? HttpResponse.json({ title: 'Fehler' }, { status: 500 }) : undefined,
      ),
    )
    renderDashboard()
    const kosten = await kachel(kachelIds.kostenProMonat)
    const knopf = await within(kosten).findByRole('button', { name: 'Erneut versuchen: Gesamtkosten pro Monat' })
    expect(await zahl(/^Kosten im Jahr:/)).toHaveTextContent('20.845,00 €')
    const top = await kachel(kachelIds.topKorrespondenten)
    expect((await within(top).findAllByRole('link')).length).toBeGreaterThan(0)

    fehler = false
    await userEvent.click(knopf)
    expect(await within(kosten).findByRole('table', { name: 'Gesamtkosten pro Monat 2026' })).toBeInTheDocument()
    // Der Knopf ist weg; der Fokus landet auf der Überschrift der Kachel statt im Nichts.
    await waitFor(() => expect(within(kosten).getByRole('heading', { name: 'Gesamtkosten pro Monat' })).toHaveFocus())
  })

  it('Diagramm mit Screenreader-Tabelle, Rangliste in die gefilterte Belegliste', async () => {
    renderDashboard()
    const tabelle = await screen.findByRole('table', { name: 'Gesamtkosten pro Monat 2026' })
    expect(within(tabelle).getAllByRole('row')).toHaveLength(14)
    expect(within(tabelle).getByRole('rowheader', { name: 'November 2026' })).toBeInTheDocument()

    const top = await kachel(kachelIds.topKorrespondenten)
    const brenner = await within(top).findByRole('link', { name: /Autohaus Brenner GmbH/ })
    expect(brenner.getAttribute('href')).toMatch(
      /^\/belege\?von=2026-01-01&bis=2026-12-31&richtung=Eingang&korrespondenten=/,
    )
  })

  it('zeigt die Fertigkacheln: Listen, Skonto, Systemstatus, Preisänderungen, DI-Verbrauch', async () => {
    renderDashboard()
    const zuPruefen = await screen.findByRole('link', { name: /Druckerei Weller.*Leistungsdatum fehlt/ })
    expect(zuPruefen).toHaveAttribute('href', expect.stringMatching(/^\/belege\/.+/))
    expect(screen.getByRole('link', { name: 'Liste öffnen' })).toHaveAttribute('href', '/belege?ansicht=ZuPruefen')
    expect(screen.getByRole('heading', { name: 'Offen und überfällig' })).toBeInTheDocument()
    expect(screen.getByText('überfällig seit 28.10.2026')).toBeInTheDocument()
    expect(await screen.findByText('Integritätsprüfung ohne Befund')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Preisänderungen' })).toBeInTheDocument()
    expect(screen.getByText('-12,5 %')).toBeInTheDocument()
    const skonto = (await screen.findByRole('heading', { level: 2, name: 'Skonto' })).closest('section')!
    expect(within(skonto).getByText('2 Rechnungen')).toBeInTheDocument()
    expect(within(skonto).getByText('16,71 €')).toBeInTheDocument()
    const di = screen.getByRole('meter', { name: 'Verbrauch Document Intelligence' })
    expect(di).toHaveAttribute('aria-valuenow', '82')
  })

  it('Vorsteuer: Leerzustand bei vorsteuer: null, sonst die Zeilen', async () => {
    renderDashboard()
    expect(await screen.findByText(/Kleinunternehmer-Regelung/)).toBeInTheDocument()
  })

  it('zeigt die Vorsteuer, wenn Vorsteuer vorhanden ist', async () => {
    db.dashboard = {
      ...db.dashboard,
      vorsteuer: { zeitraum: 'Quartalsweise', zeilen: [{ bezeichnung: 'Q4', betrag: 812.5 }], summe: 812.5 },
    }
    renderDashboard()
    expect(await screen.findByRole('heading', { name: 'Vorsteuer 2026' })).toBeInTheDocument()
    expect(screen.getAllByText('812,50 €')).toHaveLength(2)
  })

  it('zeigt den Fehlerzustand der Systemkarte', async () => {
    szenario.fehler('/api/system/status', 500)
    renderDashboard()
    expect(await screen.findByText('Systemstatus konnte nicht geladen werden.')).toBeInTheDocument()
  })

  it('Fertigkacheln haben bei Fehler ein eigenes „Erneut versuchen“', async () => {
    szenario.fehler('/api/dashboard', 500)
    renderDashboard()
    const knopf = await screen.findByRole('button', { name: 'Erneut versuchen: Skonto' })
    expect(await zahl(/^Kosten im Jahr:/)).toBeInTheDocument()
    db.fehler = []
    await userEvent.click(knopf)
    expect(await screen.findByText('16,71 €')).toBeInTheDocument()
  })

  it('zeigt bei Fehler der Dashboard-Liste „Erneut versuchen“ und lädt nach', async () => {
    szenario.fehler('/api/dashboards', 500, 'GET')
    renderDashboard()
    const knopf = await screen.findByRole('button', { name: /^Erneut versuchen$/ })
    db.fehler = []
    await userEvent.click(knopf)
    expect(await screen.findByRole('tab', { name: 'Überblick' })).toBeInTheDocument()
  })

  it('zeigt beim Laden Skelette', async () => {
    renderDashboard()
    expect(await screen.findByLabelText('Dashboard wird geladen')).toBeInTheDocument()
  })

  it('weist auf übersprungene Kacheln hin', async () => {
    db.dashboards[0] = { ...db.dashboards[0], uebersprungeneKacheln: 2 }
    renderDashboard()
    expect(await screen.findByText(/2 Kacheln konnten nicht gelesen werden/)).toBeInTheDocument()
  })

  it.each(['Benutzer', 'NurLesen'] as const)('kein Knopf „Bearbeiten“ für %s', async (rolle) => {
    szenario.rolle(rolle)
    renderDashboard()
    expect(await zahl(/^Kosten im Jahr:/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Bearbeiten' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Neues Dashboard' })).not.toBeInTheDocument()
  })

  it('Neues Dashboard (Admin): Name prüfen, anlegen, gleich bearbeiten', async () => {
    const { router } = renderDashboard()
    await userEvent.click(await screen.findByRole('button', { name: 'Neues Dashboard' }))
    let dialog = await screen.findByRole('dialog', { name: 'Neues Dashboard' })
    const name = within(dialog).getByLabelText('Name')
    expect(name).toHaveFocus()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Anlegen und bearbeiten' }))
    expect(name).toHaveAccessibleDescription('Der Name fehlt.')

    // Der Server lehnt einen vergebenen Namen ab; die Meldung steht am Feld.
    await userEvent.type(name, 'Überblick')
    expect(name).not.toHaveAttribute('aria-invalid')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Anlegen und bearbeiten' }))
    await waitFor(() => expect(name).toHaveAccessibleDescription('Ein Dashboard mit diesem Namen gibt es schon.'))
    expect(db.dashboards).toHaveLength(2)

    await userEvent.clear(name)
    await userEvent.type(name, 'Projekte{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Neues Dashboard' })).not.toBeInTheDocument())
    const neu = db.dashboards.find((d) => d.name === 'Projekte')!
    expect(neu).toMatchObject({ istMobil: false, kacheln: [] })
    await waitFor(() => expect(router.state.location.search).toMatchObject({ dashboard: neu.id }))
    expect(await screen.findByRole('tab', { name: 'Projekte', selected: true })).toBeDisabled()
    expect(await screen.findByLabelText('Name')).toHaveValue('Projekte')
    expect(screen.getByText(/Füge über „Kachel hinzufügen“ die erste hinzu/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Neues Dashboard' })).not.toBeInTheDocument()

    // Abbrechen legt nichts an.
    await userEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Neues Dashboard' }))
    dialog = await screen.findByRole('dialog', { name: 'Neues Dashboard' })
    expect(within(dialog).getByLabelText('Name')).toHaveValue('')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    expect(db.dashboards).toHaveLength(3)
  })

  it('Dashboard löschen im Modus: zurück zum ersten Dashboard, Modus beendet', async () => {
    const { router } = renderDashboard('/?jahr=2026&dashboard=' + dashboardIds.mobil)
    await screen.findByRole('tab', { name: /^Mobil/, selected: true })
    await userEvent.click(await screen.findByRole('button', { name: 'Bearbeiten' }))
    const loeschen = await screen.findByRole('button', { name: 'Dashboard löschen' })
    await waitFor(() => expect(loeschen).toBeEnabled())
    await userEvent.click(loeschen)
    const dialog = await screen.findByRole('alertdialog', { name: 'Dashboard „Mobil“ löschen?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Dashboard löschen' }))

    expect(await screen.findByRole('button', { name: 'Bearbeiten' })).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([expect.stringMatching(/^Überblick/)]),
    )
    expect(router.state.location.search).not.toHaveProperty('dashboard', dashboardIds.mobil)
    // Das Handy-Dashboard geht auf den Nachfolger über (wie im Server).
    expect(db.dashboards[0]).toMatchObject({ id: dashboardIds.ueberblick, istMobil: true })
  })

  it('Bearbeiten (Admin): Raster mit Griffen, Reiter gesperrt, Zeitraum-Umschalter immer da', async () => {
    renderDashboard('/?jahr=2026&dashboard=' + dashboardIds.mobil)
    await screen.findByRole('tab', { name: /^Mobil/, selected: true })
    expect(screen.queryByRole('group', { name: 'Zeitraum' })).not.toBeInTheDocument()

    await userEvent.click(await screen.findByRole('button', { name: 'Bearbeiten' }))
    const knoepfe = await screen.findAllByRole('button', { name: /^Kachel .+ bearbeiten$/ })
    expect(knoepfe.map((k) => k.getAttribute('aria-label'))).toEqual([
      'Kachel Inbox bearbeiten',
      'Kachel Zu prüfen bearbeiten',
      'Kachel Offen bearbeiten',
      'Kachel Überfällig bearbeiten',
      'Kachel Gesamtkosten pro Monat bearbeiten',
      'Kachel Zu prüfen bearbeiten',
    ])
    expect(document.querySelectorAll('[data-griff]')).toHaveLength(6)
    expect(screen.queryByRole('button', { name: 'Bearbeiten' })).not.toBeInTheDocument()
    for (const reiter of screen.getAllByRole('tab')) {
      expect(reiter).toBeDisabled()
      expect(reiter).toHaveAttribute('title', 'Erst speichern oder verwerfen')
    }
    expect(screen.getByRole('group', { name: 'Zeitraum' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled()

    // Wahl einer Kachel: `aria-pressed` und sichtbarer Rahmen.
    await userEvent.click(knoepfe[2])
    expect(knoepfe[2]).toHaveAttribute('aria-pressed', 'true')
    expect(knoepfe[0]).toHaveAttribute('aria-pressed', 'false')
    // Die Vorschau ist inert: ihre Links sind nicht erreichbar.
    const offen = document.querySelector(`[data-kachel="${kachelIds.mobilOffen}"]`)!
    expect(offen.querySelector('[inert]')).not.toBeNull()

    // Ohne Änderungen endet „Verwerfen“ den Modus sofort.
    await userEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    expect(await screen.findByRole('button', { name: 'Bearbeiten' })).toBeInTheDocument()
    expect(document.querySelectorAll('[data-griff]')).toHaveLength(0)
    expect(screen.getByRole('tab', { name: 'Überblick' })).toBeEnabled()
    expect(screen.queryByRole('group', { name: 'Zeitraum' })).not.toBeInTheDocument()
  })

  it('Bearbeiten nur mit der Tastatur: Pfeiltasten, Ansage, Eingabe öffnet das Panel', async () => {
    renderDashboard('/?jahr=2026&dashboard=' + dashboardIds.mobil)
    await userEvent.click(await screen.findByRole('button', { name: 'Bearbeiten' }))
    const inbox = await screen.findByRole('button', { name: 'Kachel Inbox bearbeiten' })
    expect(inbox).toHaveAccessibleDescription(/^Pfeiltasten verschieben, Umschalt und Pfeiltasten ändern die Größe/)

    inbox.focus()
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(await screen.findByText('Spalte 1, Zeile 1, Breite 6, Höhe 3')).toHaveAttribute('aria-live', 'polite')
    const nachher = await screen.findByRole('button', { name: 'Kachel Inbox bearbeiten' })
    await waitFor(() => expect(nachher).toHaveFocus())
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeEnabled()

    await userEvent.keyboard('{ArrowRight}')
    expect(await screen.findByText(/^Spalte 2, Zeile 1, Breite 6, Höhe 3$/)).toBeInTheDocument()

    await userEvent.keyboard('{Enter}')
    const panel = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    expect(within(panel).getByLabelText('Höhe')).toHaveValue(3)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Kachel Inbox bearbeiten' })).toHaveFocus())
  })

  it('zeigt bei leerem Bestand keine Hochladen-Kachel', async () => {
    szenario.leer()
    renderDashboard()
    expect(await screen.findByRole('heading', { name: 'Gesamtkosten pro Monat' })).toBeInTheDocument()
    expect(screen.queryByText('Noch keine Belege – lade den ersten hoch')).not.toBeInTheDocument()
    const inhalt = screen.getByRole('heading', { level: 1, name: 'Dashboard' }).closest('main')!
    expect(within(inhalt).queryByRole('link', { name: 'Hochladen' })).not.toBeInTheDocument()
  })
})

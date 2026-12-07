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
import { aktuelleWahl, isoDatum, zeitraumText } from './zeitraum'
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

/** Knopf des Umschalters Desktop | Handy im Bearbeitungsmodus. */
const artKnopf = async (name: 'Desktop' | 'Handy') =>
  within(await screen.findByRole('group', { name: 'Dashboard' })).getByRole('button', { name })
/** Öffnet den Bearbeitungsmodus und schaltet auf das Handy-Dashboard. */
async function mobilBearbeiten() {
  await userEvent.click(await screen.findByRole('button', { name: 'Dashboard anpassen' }))
  await userEvent.click(await artKnopf('Handy'))
  await screen.findByRole('figure', { name: 'Handy' })
}

describe('Dashboard', () => {
  it('lesend zeigt der Desktop nur das Desktop-Dashboard, ohne Auswahl; alte ?dashboard=-Links stören nicht', async () => {
    renderDashboard('/?jahr=2026&dashboard=' + dashboardIds.mobil)
    expect(await zahl(/^Kosten im Jahr:/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Dashboard: / })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Dashboard' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Neues Dashboard' })).not.toBeInTheDocument()
  })

  it('Bearbeiten: Umschalter Desktop | Handy wechselt zwischen Raster und Handy', async () => {
    renderDashboard()
    await userEvent.click(await screen.findByRole('button', { name: 'Dashboard anpassen' }))
    expect(await artKnopf('Desktop')).toHaveAttribute('aria-pressed', 'true')
    await screen.findAllByRole('button', { name: /^Kachel .+ bearbeiten$/ })
    expect(screen.queryByRole('figure', { name: 'Handy' })).not.toBeInTheDocument()

    await userEvent.click(await artKnopf('Handy'))
    const handy = await screen.findByRole('figure', { name: 'Handy' })
    expect(await artKnopf('Handy')).toHaveAttribute('aria-pressed', 'true')
    expect(within(handy).getAllByRole('button', { name: /^Kachel .+ bearbeiten$/ })).toHaveLength(6)

    await userEvent.click(await artKnopf('Desktop'))
    await waitFor(() => expect(screen.queryByRole('figure', { name: 'Handy' })).not.toBeInTheDocument())
    expect(screen.getAllByRole('button', { name: /^Kachel .+ bearbeiten$/ })).toHaveLength(15)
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

  it('Zeitraum, Jahr und Stichtag gehen in die Kachel-Anfragen; künftige Zeiträume sind gesperrt', async () => {
    const heute = new Date()
    const jahr = heute.getFullYear()
    const { router, kachelAnfragen, ende } = renderDashboard('/')
    await zahl(/^Kosten im Jahr:/)
    // Ohne Angabe: der laufende Monat bis heute.
    await waitFor(() => expect(kachelAnfragen.at(-1)?.searchParams.get('zeitraum')).toBe('Monat'))
    expect(kachelAnfragen.at(-1)?.searchParams.get('stichtag')).toBe(isoDatum(heute))
    expect(screen.getByRole('button', { name: 'Monat' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Nächster Monat' })).toBeDisabled()
    // Die Kachel „Kosten“ (Zeitraum Dashboard) zeigt und verlinkt einen Monat.
    expect((await zahl(/^Kosten:/)).getAttribute('href')).toMatch(/^\/belege\?von=\d{4}-\d\d-01&bis=\d{4}-\d\d-\d\d&/)

    await userEvent.click(screen.getByRole('button', { name: 'Jahr' }))
    await waitFor(() => expect(kachelAnfragen.at(-1)?.searchParams.get('zeitraum')).toBe('Jahr'))
    expect(router.state.location.search).toMatchObject({ zeitraum: 'Jahr', jahr })
    expect(screen.getByRole('button', { name: `Zeitraum wählen: ${jahr}` })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Vorheriges Jahr' }))
    await waitFor(() => expect(kachelAnfragen.at(-1)?.searchParams.get('stichtag')).toBe(`${jahr - 1}-12-31`))
    expect(kachelAnfragen.at(-1)?.searchParams.get('jahr')).toBe(String(jahr - 1))
    expect(router.state.location.search).toMatchObject({ zeitraum: 'Jahr', jahr: jahr - 1 })
    expect(screen.getByRole('button', { name: 'Nächstes Jahr' })).toBeEnabled()
    ende()
  })

  it('Zeitraumwahl im Popover: Monate des Jahres, künftige gesperrt; künftige Zeiträume in der URL werden begrenzt', async () => {
    const heute = new Date()
    const jahr = heute.getFullYear()
    const { router } = renderDashboard(`/?zeitraum=Monat&jahr=${jahr + 1}&monat=3`)
    // Ein künftiger Monat aus der URL wird auf den laufenden begrenzt.
    const ausloeser = await screen.findByRole('button', { name: /^Zeitraum wählen: / })
    expect(ausloeser).toHaveAccessibleName(`Zeitraum wählen: ${zeitraumText(aktuelleWahl('Monat', heute))}`)

    await userEvent.click(ausloeser)
    const januar = await screen.findByRole('button', { name: `Januar ${jahr}` })
    if (heute.getMonth() < 11) expect(screen.getByRole('button', { name: `Dezember ${jahr}` })).toBeDisabled()
    await userEvent.click(januar)
    await waitFor(() => expect(router.state.location.search).toMatchObject({ zeitraum: 'Monat', jahr, monat: 1 }))
    expect(screen.getByRole('button', { name: `Zeitraum wählen: Januar ${jahr}` })).toBeInTheDocument()
  })

  it('Fertigkacheln teilen sich eine Anfrage, die der Zeitraum-Umschalter nicht wiederholt', async () => {
    const anfragen: URL[] = []
    const mitschnitt = ({ request }: { request: Request }) => {
      const url = new URL(request.url)
      if (url.pathname === '/api/dashboard') anfragen.push(url)
    }
    server.events.on('request:start', mitschnitt)
    const { kachelAnfragen, ende } = renderDashboard()
    expect(await screen.findByText('16,71 € möglich')).toBeInTheDocument()
    expect(anfragen).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Quartal' }))
    await waitFor(() => expect(kachelAnfragen.at(-1)?.searchParams.get('zeitraum')).toBe('Quartal'))
    expect(anfragen).toHaveLength(1)
    server.events.removeListener('request:start', mitschnitt)
    ende()
  })

  it('zeigt den Zeitraum-Umschalter nur, wenn eine Kachel den Zeitraum des Dashboards nutzt', async () => {
    db.dashboards[0] = {
      ...db.dashboards[0],
      kacheln: db.dashboards[0].kacheln.filter((k) => k.auswertung?.zeitraum !== 'Dashboard'),
    }
    renderDashboard()
    expect(await zahl(/^Kosten im Jahr:/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Zeitraum' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Zeitraum wählen: / })).toBeInTheDocument()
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
    // Der Titel ist selbst der Link in die Liste; rechts der Status.
    const pruefen = screen.getAllByRole('heading', { level: 2, name: 'Zu prüfen' })[0].closest('section')!
    expect(within(pruefen).getByRole('link', { name: 'Zu prüfen' })).toHaveAttribute(
      'href',
      '/belege?ansicht=ZuPruefen',
    )
    expect(within(pruefen).getByText('5 Belege')).toBeInTheDocument()
    const offen = screen.getByRole('heading', { name: 'Offen und überfällig' }).closest('section')!
    expect(within(offen).getByText('2 überfällig')).toBeInTheDocument()
    expect(within(offen).getByText('überfällig seit 28.10.')).toBeInTheDocument()
    const ablage = (await screen.findByRole('heading', { name: 'Ablage und Sicherung' })).closest('section')!
    expect(await within(ablage).findByText('Integritätsprüfung')).toBeInTheDocument()
    expect(within(ablage).getByText('Alles in Ordnung')).toBeInTheDocument()
    const preise = screen.getByRole('heading', { name: 'Preisänderungen' }).closest('section')!
    expect(within(preise).getByRole('link', { name: /^Business Mobil L/ })).toHaveTextContent('12,5 %')
    const skonto = (await screen.findByRole('heading', { level: 2, name: 'Skonto' })).closest('section')!
    expect(within(skonto).getByText('16,71 € möglich')).toBeInTheDocument()
    expect(within(skonto).getAllByRole('link', { name: /−\d+,\d\d\s€/ })).toHaveLength(2)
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
    expect(await screen.findByText('16,71 € möglich')).toBeInTheDocument()
  })

  it('zeigt bei Fehler der Dashboard-Liste „Erneut versuchen“ und lädt nach', async () => {
    szenario.fehler('/api/dashboards', 500, 'GET')
    renderDashboard()
    const knopf = await screen.findByRole('button', { name: /^Erneut versuchen$/ })
    db.fehler = []
    await userEvent.click(knopf)
    expect(await zahl(/^Kosten im Jahr:/)).toBeInTheDocument()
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
    expect(screen.queryByRole('button', { name: 'Dashboard anpassen' })).not.toBeInTheDocument()
  })

  it('Bearbeiten (Admin): ohne Zeitraum und Jahr; der Umschalter sperrt bei ungespeicherten Änderungen', async () => {
    renderDashboard()
    expect(await screen.findByRole('group', { name: 'Zeitraum' })).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Dashboard anpassen' }))
    const [kosten] = await screen.findAllByRole('button', { name: /^Kachel .+ bearbeiten$/ })
    expect(screen.queryByRole('group', { name: 'Zeitraum' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Zeitraum wählen: / })).not.toBeInTheDocument()
    expect(await artKnopf('Handy')).toBeEnabled()

    await userEvent.click(kosten)
    const dialog = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    await userEvent.type(within(dialog).getByLabelText('Titel'), ' neu')
    // Der Dialog ist modal: Erst nach „Fertig“ ist die Seite dahinter wieder erreichbar.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Fertig' }))
    const handy = await artKnopf('Handy')
    await waitFor(() => expect(handy).toBeDisabled())
    expect(handy).toHaveAccessibleDescription('Erst speichern oder verwerfen')
    // Das aktive bleibt bedienbar, damit der Fokus nicht verloren geht.
    expect(await artKnopf('Desktop')).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    const frage = await screen.findByRole('alertdialog', { name: 'Änderungen verwerfen?' })
    expect(frage).toHaveTextContent('Die ungespeicherten Änderungen am Desktop-Dashboard gehen verloren.')
    await userEvent.click(within(frage).getByRole('button', { name: 'Verwerfen' }))
    expect(await screen.findByRole('group', { name: 'Zeitraum' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Zeitraum wählen: / })).toBeInTheDocument()
  })

  it('Bearbeiten (Admin): Kachel öffnen, Vorschau inert, „Verwerfen“ ohne Änderung beendet den Modus', async () => {
    renderDashboard()
    await mobilBearbeiten()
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
    expect(screen.queryByRole('button', { name: 'Dashboard anpassen' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled()

    // Ein Klick öffnet die Einstellungen; solange bleibt die Kachel hervorgehoben.
    expect(knoepfe[2]).toHaveAttribute('aria-haspopup', 'dialog')
    await userEvent.click(knoepfe[2])
    await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    const offen = document.querySelector(`[data-kachel="${kachelIds.mobilOffen}"]`)!
    expect(offen).toHaveAttribute('data-gewaehlt')
    expect(document.querySelectorAll('[data-kachel][data-gewaehlt]')).toHaveLength(1)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(offen).not.toHaveAttribute('data-gewaehlt'))
    // Die Vorschau ist inert: ihre Links sind nicht erreichbar.
    expect(offen.querySelector('[inert]')).not.toBeNull()

    // Ohne Änderungen endet „Verwerfen“ den Modus sofort.
    await userEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    expect(await screen.findByRole('button', { name: 'Dashboard anpassen' })).toBeInTheDocument()
    expect(document.querySelectorAll('[data-griff]')).toHaveLength(0)
    // Zurück am Desktop: das Desktop-Dashboard, ohne Umschalter.
    expect(await zahl(/^Kosten im Jahr:/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Dashboard' })).not.toBeInTheDocument()
  })

  it('Handy-Dashboard im Editor: bearbeitet im Handy, Dialog mit Reihenfolge statt Lage', async () => {
    renderDashboard()
    await mobilBearbeiten()
    const handy = await screen.findByRole('figure', { name: 'Handy' })
    expect(within(handy).getByText('Auf dem Handy')).toBeInTheDocument()
    // Wie auf dem Handy: einspaltig in Lesereihenfolge; kein Raster daneben.
    const kacheln = [...handy.querySelectorAll<HTMLElement>('[data-kachel]')].map((k) => k.dataset.kachel)
    expect(kacheln).toEqual([
      kachelIds.mobilInbox,
      kachelIds.mobilZuPruefen,
      kachelIds.mobilOffen,
      kachelIds.mobilUeberfaellig,
      kachelIds.mobilKosten,
      kachelIds.mobilZuPruefenListe,
    ])
    expect(document.querySelectorAll('[data-kachel]')).toHaveLength(6)
    // Kopfzeile und Navigation sind Kulisse: für Screenreader verborgen, nicht bedienbar.
    const navigation = within(handy).getByRole('navigation', { name: 'Mobile Navigation', hidden: true })
    expect(navigation.closest('[inert]')).not.toBeNull()
    expect(within(handy).queryByRole('navigation')).not.toBeInTheDocument()
    expect(within(handy).queryByRole('button', { name: 'Volltextsuche' })).not.toBeInTheDocument()

    // Ein Klick im Handy öffnet den Dialog; der Reiter zeigt den Platz statt Spalte, Zeile und Größe.
    await userEvent.click(within(handy).getByRole('button', { name: 'Kachel Inbox bearbeiten' }))
    const dialog = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    expect(within(dialog).queryByRole('tab', { name: 'Position und Größe' })).not.toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('tab', { name: 'Reihenfolge' }))
    const reihenfolge = within(dialog).getByRole('tabpanel', { name: 'Reihenfolge' })
    expect(within(reihenfolge).getByText('Platz 1 von 6')).toBeInTheDocument()
    expect(within(reihenfolge).getByRole('button', { name: 'Nach oben' })).toBeDisabled()
    await userEvent.click(within(reihenfolge).getByRole('button', { name: 'Nach unten' }))
    expect(await within(reihenfolge).findByText('Platz 2 von 6')).toBeInTheDocument()
    // Der Dialog sagt den neuen Platz selbst an – die Seite dahinter ist solange verborgen.
    expect(
      within(dialog)
        .getAllByText('Platz 2 von 6')
        .some((e) => e.getAttribute('aria-live') === 'polite'),
    ).toBe(true)
    // Die Vorschau im Dialog ist so breit wie die Kachel auf dem Handy.
    expect(dialog.querySelector<HTMLElement>('[data-vorschau]')).toHaveStyle({ width: '358px' })

    // Änderungen im Dialog wirken sofort auf den Entwurf: das Handy dahinter zeigt sie nach „Fertig“.
    await userEvent.click(within(dialog).getByRole('tab', { name: 'Inhalt' }))
    const titel = within(dialog).getByLabelText('Titel')
    await userEvent.clear(titel)
    await userEvent.type(titel, 'Posteingang')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Fertig' }))
    const reihe = await waitFor(() => within(handy).getAllByRole('button', { name: /^Kachel .+ bearbeiten$/ }))
    expect(reihe.slice(0, 2).map((k) => k.getAttribute('aria-label'))).toEqual([
      'Kachel Zu prüfen bearbeiten',
      'Kachel Posteingang bearbeiten',
    ])
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeEnabled()
  })

  it('Handy-Dashboard mit der Tastatur: Pfeil hoch und runter verschieben um einen Platz, mit Ansage', async () => {
    renderDashboard()
    await mobilBearbeiten()
    const handy = await screen.findByRole('figure', { name: 'Handy' })
    const inbox = within(handy).getByRole('button', { name: 'Kachel Inbox bearbeiten' })
    expect(inbox).toHaveAccessibleDescription(/^Pfeil hoch und runter verschieben die Kachel/)

    // Ganz oben ändert Pfeil hoch nichts.
    inbox.focus()
    await userEvent.keyboard('{ArrowUp}')
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled()

    await userEvent.keyboard('{ArrowDown}')
    expect(await screen.findByText('Platz 2 von 6')).toHaveAttribute('aria-live', 'polite')
    await waitFor(() => expect(within(handy).getByRole('button', { name: 'Kachel Inbox bearbeiten' })).toHaveFocus())
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeEnabled()
    await userEvent.keyboard('{ArrowDown}')
    expect(await screen.findByText('Platz 3 von 6')).toBeInTheDocument()

    await userEvent.keyboard('{Enter}')
    const dialog = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    await userEvent.click(within(dialog).getByRole('tab', { name: 'Reihenfolge' }))
    expect(within(dialog).getByText('Platz 3 von 6')).toBeInTheDocument()
  })

  it('Bearbeiten nur mit der Tastatur: Pfeiltasten, Ansage, Eingabe öffnet den Dialog', async () => {
    // Raster (nur beim Desktop-Dashboard) mit den Kacheln des Handy-Dashboards: zwei halbe Kacheln je Zeile.
    db.dashboards[0] = { ...db.dashboards[0], kacheln: structuredClone(db.dashboards[1].kacheln) }
    renderDashboard()
    await userEvent.click(await screen.findByRole('button', { name: 'Dashboard anpassen' }))
    const inbox = await screen.findByRole('button', { name: 'Kachel Inbox bearbeiten' })
    expect(inbox).toHaveAccessibleDescription(/^Pfeiltasten verschieben, Umschalt und Pfeiltasten ändern die Größe/)

    inbox.focus()
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(await screen.findByText('Spalte 1, Zeile 1, Breite 6, Höhe 3')).toHaveAttribute('aria-live', 'polite')
    const nachher = await screen.findByRole('button', { name: 'Kachel Inbox bearbeiten' })
    await waitFor(() => expect(nachher).toHaveFocus())
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeEnabled()

    // Nach rechts tauscht die Kachel mit ihrer Nachbarin „Zu prüfen“.
    await userEvent.keyboard('{ArrowRight}')
    expect(await screen.findByText(/^Spalte 7, Zeile 1, Breite 6, Höhe 3$/)).toBeInTheDocument()

    await userEvent.keyboard('{Enter}')
    const dialog = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    await userEvent.click(within(dialog).getByRole('tab', { name: 'Position und Größe' }))
    expect(within(dialog).getByLabelText('Höhe')).toHaveValue(3)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Kachel Inbox bearbeiten' })).toHaveFocus())
  })

  it('Raster im Bearbeitungsmodus: Menü an jeder Kachel, Fläche „Kachel hinzufügen“ am Ende', async () => {
    renderDashboard()
    await userEvent.click(await screen.findByRole('button', { name: 'Dashboard anpassen' }))
    const menueOeffnen = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Aktionen für Kachel Kosten' }))
      return screen.findByRole('menu')
    }
    // Keine Leiste, keine Lasche und keine Griffe an den Kanten mehr: die Aktionen stehen im Menü der Kachel.
    expect(screen.queryByRole('group', { name: 'Kachel Kosten' })).not.toBeInTheDocument()
    let menue = await menueOeffnen()
    expect(within(menue).getAllByRole('menuitem')).toHaveLength(3)

    // „Bearbeiten“ öffnet denselben Dialog wie ein Klick auf die Kachel.
    await userEvent.click(within(menue).getByRole('menuitem', { name: 'Bearbeiten' }))
    let dialog = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    expect(within(dialog).getByLabelText('Titel')).toHaveValue('Kosten')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Fertig' }))

    // „Duplizieren“ stellt eine Kopie ans Ende und öffnet sie.
    menue = await menueOeffnen()
    await userEvent.click(within(menue).getByRole('menuitem', { name: 'Duplizieren' }))
    dialog = await screen.findByRole('dialog', { name: 'Kachel bearbeiten' })
    expect(within(dialog).getByLabelText('Titel')).toHaveValue('Kosten (Kopie)')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Fertig' }))
    expect(await screen.findByRole('button', { name: 'Kachel Kosten (Kopie) bearbeiten' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Rückgängig' }))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Kachel Kosten (Kopie) bearbeiten' })).not.toBeInTheDocument(),
    )

    menue = await menueOeffnen()
    await userEvent.click(within(menue).getByRole('menuitem', { name: 'Löschen' }))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Kachel Kosten bearbeiten' })).not.toBeInTheDocument(),
    )
    expect(screen.getByText('1 ungespeicherte Änderung')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Rückgängig' }))
    expect(await screen.findByRole('button', { name: 'Kachel Kosten bearbeiten' })).toBeInTheDocument()

    // Zwei Wege zum Katalog: die Leiste oben und die Fläche am Ende des Rasters.
    const hinzufuegen = screen.getAllByRole('button', { name: 'Kachel hinzufügen' })
    expect(hinzufuegen).toHaveLength(2)
    await userEvent.click(hinzufuegen[1])
    expect(await screen.findByRole('dialog', { name: 'Kachel hinzufügen' })).toBeInTheDocument()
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

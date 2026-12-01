import { HttpResponse } from 'msw'
import type { DashboardDefinition, DashboardReihenfolge, DashboardSpeichern, DashboardZeitraum } from '@/api/typen'
import { kachelRegeln } from '@/features/dashboard/regeln'
import { db, neueId } from '../db'
import { auswertung } from './auswertung'
import {
  abfrage,
  jsonKoerper,
  keinInhalt,
  nichtGefunden,
  problem,
  route,
  ungueltig,
  zahl,
  type Route,
} from './gemeinsam'

const konflikt = (detail: string) => problem(409, 'Konflikt', undefined, { detail })
const veraltet = () => konflikt('Das Dashboard wurde inzwischen geändert. Bitte neu laden.')
const nameVergeben = () => ungueltig('name', 'Ein Dashboard mit diesem Namen gibt es schon.')

const zeitraeume: readonly DashboardZeitraum[] = ['Monat', 'Quartal', 'Jahr']

const sortiert = () =>
  [...db.dashboards].sort((a, b) => a.reihenfolge - b.reihenfolge || a.name.localeCompare(b.name, 'de'))

const nameBelegt = (name: string, ausser?: string) =>
  db.dashboards.some((d) => d.name === name.trim() && d.id !== ausser)

/**
 * Vereinfachte `KachelRegeln.PruefenDashboard`: Körper, Name und Kachel-Liste (die Kacheln selbst prüft der Mock
 * nicht). Liefert die geprüfte Eingabe oder die 400-Antwort; ein JSON-`null` ergibt 400, nie 500.
 */
async function geprueft(request: Request): Promise<DashboardSpeichern | Response> {
  const { maxNameLaenge, maxKacheln } = kachelRegeln.dashboard
  const eingabe = await jsonKoerper<DashboardSpeichern | null>(request)
  if (!eingabe) return ungueltig('', 'Die Dashboard-Definition fehlt.')
  if (typeof eingabe.name !== 'string' || !eingabe.name.trim()) return ungueltig('name', 'Der Name fehlt.')
  if (eingabe.name.trim().length > maxNameLaenge)
    return ungueltig('name', `Der Name darf höchstens ${maxNameLaenge} Zeichen haben.`)
  if (!Array.isArray(eingabe.kacheln)) return ungueltig('kacheln', 'Die Kachel-Liste fehlt.')
  if (eingabe.kacheln.length > maxKacheln)
    return ungueltig('kacheln', `Ein Dashboard hat höchstens ${maxKacheln} Kacheln.`)
  return eingabe
}

/** Wie `MobilAbgebenAsync`: der bisherige Halter verliert die Markierung und bekommt eine neue Version. */
function mobilAbgeben(ausser?: string) {
  for (const d of db.dashboards) {
    if (d.istMobil && d.id !== ausser) {
      d.istMobil = false
      d.version += 1
    }
  }
}

/** Wie `DashboardsDienst`: Regeln (400) → vorhanden (404) → Version (409) → Mobil-Pflicht und Name (400). */
export const dashboardsRouten: Route[] = [
  route('get', '/api/dashboards', 'Lesen', () => HttpResponse.json(sortiert())),
  route('post', '/api/dashboards', 'Admin', async ({ request }) => {
    const eingabe = await geprueft(request)
    if (eingabe instanceof Response) return eingabe
    if (nameBelegt(eingabe.name)) return nameVergeben()
    if (eingabe.istMobil) mobilAbgeben()
    const neu: DashboardDefinition = {
      id: neueId(),
      name: eingabe.name.trim(),
      reihenfolge: Math.max(-1, ...db.dashboards.map((d) => d.reihenfolge)) + 1,
      istMobil: eingabe.istMobil,
      version: 1,
      kacheln: eingabe.kacheln,
      uebersprungeneKacheln: 0,
    }
    db.dashboards.push(neu)
    return HttpResponse.json(neu, { status: 201, headers: { Location: `/api/dashboards/${neu.id}` } })
  }),
  // Vor `{id}`: MSW nimmt den ersten passenden Handler.
  route('put', '/api/dashboards/reihenfolge', 'Admin', async ({ request }) => {
    const ids = (await jsonKoerper<DashboardReihenfolge | null>(request))?.ids
    if (!Array.isArray(ids)) return ungueltig('ids', 'Die Liste der IDs fehlt.')
    const vollstaendig =
      ids.length === db.dashboards.length &&
      new Set(ids).size === ids.length &&
      db.dashboards.every((d) => ids.includes(d.id))
    if (!vollstaendig) return ungueltig('ids', 'Die Liste muss jedes Dashboard genau einmal enthalten.')
    for (const d of db.dashboards) d.reihenfolge = ids.indexOf(d.id)
    return keinInhalt()
  }),
  route('put', '/api/dashboards/{id}', 'Admin', async ({ request, params }) => {
    const eingabe = await geprueft(request)
    if (eingabe instanceof Response) return eingabe
    const dashboard = db.dashboards.find((d) => d.id === params.id)
    if (!dashboard) return nichtGefunden('Dashboard')
    if (eingabe.version !== dashboard.version) return veraltet()
    if (dashboard.istMobil && !eingabe.istMobil)
      return ungueltig('istMobil', 'Ein Dashboard muss mobil sein; markiere stattdessen ein anderes.')
    if (nameBelegt(eingabe.name, dashboard.id)) return nameVergeben()
    if (eingabe.istMobil) mobilAbgeben(dashboard.id)
    Object.assign(dashboard, {
      name: eingabe.name.trim(),
      istMobil: eingabe.istMobil,
      kacheln: eingabe.kacheln,
      version: dashboard.version + 1,
    })
    return HttpResponse.json(dashboard)
  }),
  route('delete', '/api/dashboards/{id}', 'Admin', ({ request, params }) => {
    // Wie der Endpunkt: die fehlende Version ist ein 400 noch vor der Suche.
    const version = zahl(abfrage(request), 'version')
    if (version === undefined) return ungueltig('version', 'Die Version fehlt.')
    const dashboard = db.dashboards.find((d) => d.id === params.id)
    if (!dashboard) return nichtGefunden('Dashboard')
    if (version !== dashboard.version) return veraltet()
    if (db.dashboards.length === 1) return konflikt('Das letzte Dashboard kann nicht gelöscht werden.')
    db.dashboards = db.dashboards.filter((d) => d.id !== dashboard.id)
    const [nachfolger] = sortiert()
    if (dashboard.istMobil && nachfolger) {
      nachfolger.istMobil = true
      nachfolger.version += 1
    }
    return keinInhalt()
  }),
  route('get', '/api/dashboards/{id}/kacheln/{kachelId}/daten', 'Lesen', ({ request, params }) => {
    const parameter = abfrage(request)
    const text = parameter.get('zeitraum')
    // Wie der Endpunkt: Name ohne Groß-/Kleinschreibung, keine Zahlen; Fehler vor der Suche nach der Kachel.
    const zeitraum = text === null ? 'Monat' : zeitraeume.find((z) => z.toLowerCase() === text.toLowerCase())
    if (!zeitraum) return ungueltig('zeitraum', `Erlaubt sind ${zeitraeume.join(', ')}.`)
    const jahr = zahl(parameter, 'jahr')
    if (jahr !== undefined && (jahr < 1900 || jahr > 9998))
      return ungueltig('jahr', 'Das Jahr liegt außerhalb des gültigen Bereichs.')
    const kachel = db.dashboards.find((d) => d.id === params.id)?.kacheln.find((x) => x.id === params.kachelId)
    if (kachel?.art !== 'Auswertung' || !kachel.auswertung) return nichtGefunden('Kachel')
    return HttpResponse.json(auswertung({ kachel: kachel.auswertung, zeitraum, jahr: jahr ?? null }))
  }),
]

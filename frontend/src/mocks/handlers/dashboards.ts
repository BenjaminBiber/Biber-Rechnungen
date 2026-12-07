import { HttpResponse } from 'msw'
import type { DashboardSpeichern, DashboardZeitraum } from '@/api/typen'
import { kachelRegeln } from '@/features/dashboard/regeln'
import { db } from '../db'
import { auswertung } from './auswertung'
import { abfrage, jsonKoerper, nichtGefunden, problem, route, ungueltig, zahl, type Route } from './gemeinsam'

const veraltet = () =>
  problem(409, 'Konflikt', undefined, { detail: 'Das Dashboard wurde inzwischen geändert. Bitte neu laden.' })

const zeitraeume: readonly DashboardZeitraum[] = ['Monat', 'Quartal', 'Jahr']

/** Wie `DashboardsDienst.ListeAsync`: zuerst das Desktop-, dann das Handy-Dashboard. */
const sortiert = () => [...db.dashboards].sort((a, b) => Number(a.istMobil) - Number(b.istMobil))

/**
 * Vereinfachte `KachelRegeln.PruefenDashboard`: Körper und Kachel-Liste (die Kacheln selbst prüft der Mock nicht).
 * Liefert die geprüfte Eingabe oder die 400-Antwort; ein JSON-`null` ergibt 400, nie 500.
 */
async function geprueft(request: Request): Promise<DashboardSpeichern | Response> {
  const { maxKacheln } = kachelRegeln.dashboard
  const eingabe = await jsonKoerper<DashboardSpeichern | null>(request)
  if (!eingabe) return ungueltig('', 'Die Dashboard-Definition fehlt.')
  if (!Array.isArray(eingabe.kacheln)) return ungueltig('kacheln', 'Die Kachel-Liste fehlt.')
  if (eingabe.kacheln.length > maxKacheln)
    return ungueltig('kacheln', `Ein Dashboard hat höchstens ${maxKacheln} Kacheln.`)
  return eingabe
}

/** Wie `DashboardsDienst`: Regeln (400) → vorhanden (404) → Version (409). Anlegen und Löschen gibt es nicht. */
export const dashboardsRouten: Route[] = [
  route('get', '/api/dashboards', 'Lesen', () => HttpResponse.json(sortiert())),
  route('put', '/api/dashboards/{id}', 'Admin', async ({ request, params }) => {
    const eingabe = await geprueft(request)
    if (eingabe instanceof Response) return eingabe
    const dashboard = db.dashboards.find((d) => d.id === params.id)
    if (!dashboard) return nichtGefunden('Dashboard')
    if (eingabe.version !== dashboard.version) return veraltet()
    Object.assign(dashboard, { kacheln: eingabe.kacheln, version: dashboard.version + 1 })
    return HttpResponse.json(dashboard)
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
    const stichtag = parameter.get('stichtag')
    if (stichtag !== null && !/^\d{4}-\d{2}-\d{2}$/.test(stichtag))
      return ungueltig('stichtag', 'Der Stichtag ist kein Datum.')
    return HttpResponse.json(auswertung({ kachel: kachel.auswertung, zeitraum, jahr: jahr ?? null, stichtag }))
  }),
]

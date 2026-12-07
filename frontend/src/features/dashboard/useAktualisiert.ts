import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

/** Wie oft der Text „aktualisiert vor …“ nachgezogen wird. */
const TAKT_MS = 30_000

/** „gerade eben“, „vor 1 Minute“, „vor 12 Minuten“, ab einer Stunde „um 14:05“. */
export function aktualisiertText(zeitpunkt: number, jetzt: number): string {
  const minuten = Math.floor((jetzt - zeitpunkt) / 60_000)
  if (minuten < 1) return 'aktualisiert gerade eben'
  if (minuten < 60) return `aktualisiert vor ${minuten} ${minuten === 1 ? 'Minute' : 'Minuten'}`
  const uhrzeit = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }).format(zeitpunkt)
  return `aktualisiert um ${uhrzeit}`
}

/** Jüngster Datenstand aller Abfragen unter `dashboard` (Kacheln und Fertigkacheln); 0 ohne Daten. */
function juengsterStand(client: QueryClient): number {
  return Math.max(
    0,
    ...client
      .getQueryCache()
      .findAll({ queryKey: ['dashboard'] })
      .map((q) => q.state.dataUpdatedAt),
  )
}

/**
 * Wann die Daten des Dashboards zuletzt vom Server kamen. Hört nur auf erfolgreiche Antworten (die kommen nie während
 * eines Renders) und zieht den Text alle 30 s nach; ohne Daten `null`.
 */
export function useAktualisiert(): string | null {
  const client = useQueryClient()
  const [zeitpunkt, setZeitpunkt] = useState(() => juengsterStand(client))
  const [jetzt, setJetzt] = useState(() => Date.now())
  useEffect(
    () =>
      client.getQueryCache().subscribe((ereignis) => {
        if (ereignis.type === 'updated' && ereignis.action.type === 'success') setZeitpunkt(juengsterStand(client))
      }),
    [client],
  )
  useEffect(() => {
    const takt = window.setInterval(() => setJetzt(Date.now()), TAKT_MS)
    return () => window.clearInterval(takt)
  }, [])
  return zeitpunkt > 0 ? aktualisiertText(zeitpunkt, Math.max(jetzt, zeitpunkt)) : null
}

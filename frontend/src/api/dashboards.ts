import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, daten, erledigt } from './client'
import { dashboardKeys } from './dashboard'
import type { DashboardSpeichern, KachelDatenAbfrage } from './typen'

export const dashboardsKeys = {
  alle: ['dashboards'] as const,
  liste: () => ['dashboards', 'liste'] as const,
}

/** Eine Kachel eines Dashboards; `version` gehört zum Schlüssel, damit nach dem Speichern neu gerechnet wird. */
export type KachelDatenSchluessel = { dashboardId: string; kachelId: string; version: number } & KachelDatenAbfrage

export const kachelDatenKeys = {
  /** Unter `dashboard`: Belegänderungen invalidieren `dashboardKeys.alle` und erneuern so auch die Kacheln. */
  kachel: ({ dashboardId, kachelId, version, zeitraum, jahr }: KachelDatenSchluessel) =>
    [...dashboardKeys.alle, 'kachel', dashboardId, kachelId, version, zeitraum ?? 'Monat', jahr ?? null] as const,
}

/** GET /api/dashboards – alle Dashboards mit Kacheln; der erste Aufruf legt „Überblick“ und „Mobil“ an. */
export function useDashboards() {
  return useQuery({
    queryKey: dashboardsKeys.liste(),
    queryFn: ({ signal }) => daten(api.GET('/api/dashboards', { signal })),
  })
}

/** POST /api/dashboards (Admin). */
export function useDashboardAnlegen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (dashboard: DashboardSpeichern) => daten(api.POST('/api/dashboards', { body: dashboard })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dashboardsKeys.alle }),
  })
}

/** PUT /api/dashboards/{id} (Admin); 409 = die geladene Version ist veraltet. */
export function useDashboardSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, dashboard }: { id: string; dashboard: DashboardSpeichern }) =>
      daten(api.PUT('/api/dashboards/{id}', { params: { path: { id } }, body: dashboard })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dashboardsKeys.alle }),
  })
}

/** DELETE /api/dashboards/{id}?version= (Admin); 409 = veraltet oder letztes Dashboard. */
export function useDashboardLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      erledigt(api.DELETE('/api/dashboards/{id}', { params: { path: { id }, query: { version } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dashboardsKeys.alle }),
  })
}

/** PUT /api/dashboards/reihenfolge (Admin) – jede ID genau einmal. */
export function useDashboardReihenfolge() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (ids: string[]) => erledigt(api.PUT('/api/dashboards/reihenfolge', { body: { ids } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dashboardsKeys.alle }),
  })
}

/** GET /api/dashboards/{id}/kacheln/{kachelId}/daten – Ergebnis einer Auswertungs-Kachel (404 bei Fertigkacheln). */
export function useKachelDaten(schluessel: KachelDatenSchluessel, { aktiv = true }: { aktiv?: boolean } = {}) {
  const { dashboardId, kachelId, zeitraum, jahr } = schluessel
  return useQuery({
    queryKey: kachelDatenKeys.kachel(schluessel),
    queryFn: ({ signal }) =>
      daten(
        api.GET('/api/dashboards/{id}/kacheln/{kachelId}/daten', {
          params: { path: { id: dashboardId, kachelId }, query: { zeitraum, jahr } },
          signal,
        }),
      ),
    enabled: aktiv,
    placeholderData: keepPreviousData,
  })
}

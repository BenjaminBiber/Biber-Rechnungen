import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, daten } from './client'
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
  kachel: ({ dashboardId, kachelId, version, zeitraum, jahr, stichtag }: KachelDatenSchluessel) =>
    [
      ...dashboardKeys.alle,
      'kachel',
      dashboardId,
      kachelId,
      version,
      zeitraum ?? 'Monat',
      jahr ?? null,
      stichtag ?? null,
    ] as const,
}

/**
 * GET /api/dashboards – genau zwei Dashboards mit Kacheln: zuerst das Desktop-, dann das Handy-Dashboard. Der erste
 * Aufruf legt beide an.
 */
export function useDashboards() {
  return useQuery({
    queryKey: dashboardsKeys.liste(),
    queryFn: ({ signal }) => daten(api.GET('/api/dashboards', { signal })),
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

/** GET /api/dashboards/{id}/kacheln/{kachelId}/daten – Ergebnis einer Auswertungs-Kachel (404 bei Fertigkacheln). */
export function useKachelDaten(schluessel: KachelDatenSchluessel, { aktiv = true }: { aktiv?: boolean } = {}) {
  const { dashboardId, kachelId, zeitraum, jahr, stichtag } = schluessel
  return useQuery({
    queryKey: kachelDatenKeys.kachel(schluessel),
    queryFn: ({ signal }) =>
      daten(
        api.GET('/api/dashboards/{id}/kacheln/{kachelId}/daten', {
          params: { path: { id: dashboardId, kachelId }, query: { zeitraum, jahr, stichtag } },
          signal,
        }),
      ),
    enabled: aktiv,
    placeholderData: keepPreviousData,
  })
}

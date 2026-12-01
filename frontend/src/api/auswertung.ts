import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, daten } from './client'
import { dashboardKeys } from './dashboard'
import type { AuswertungAbfrage } from './typen'

export const auswertungKeys = {
  /** Unter `dashboard`, damit eine Belegänderung auch die Vorschau erneuert. */
  vorschau: (abfrage: AuswertungAbfrage) => [...dashboardKeys.alle, 'vorschau', abfrage] as const,
}

/** POST /api/auswertung/abfrage – Ergebnis einer Kachel-Definition (Vorschau im Editor). */
export function useAuswertungVorschau(abfrage: AuswertungAbfrage, { aktiv = true }: { aktiv?: boolean } = {}) {
  return useQuery({
    queryKey: auswertungKeys.vorschau(abfrage),
    queryFn: ({ signal }) => daten(api.POST('/api/auswertung/abfrage', { body: abfrage, signal })),
    enabled: aktiv,
    placeholderData: keepPreviousData,
  })
}

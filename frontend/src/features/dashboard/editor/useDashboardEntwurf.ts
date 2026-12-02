import { useReducer } from 'react'
import type { DashboardDefinition } from '@/api/typen'
import { entwurfAus, entwurfFehler, entwurfReducer, istGeaendert, type EntwurfAktion } from './entwurf'

/**
 * Entwurf eines Dashboards für den Editor. Die Basis wird beim ersten Rendern eingefroren: neue Serverdaten (z. B.
 * nach einem Refetch) ändern den Entwurf nicht, erst `zuruecksetzen` übernimmt einen neuen Stand.
 */
export function useDashboardEntwurf(dashboard: DashboardDefinition) {
  const [entwurf, aendern] = useReducer(entwurfReducer, dashboard, entwurfAus)
  return {
    entwurf,
    aendern: aendern as (aktion: EntwurfAktion) => void,
    geaendert: istGeaendert(entwurf),
    fehler: entwurfFehler(entwurf),
    zuruecksetzen: (basis: DashboardDefinition) => aendern({ art: 'zuruecksetzen', basis }),
  }
}

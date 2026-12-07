import { useReducer } from 'react'
import type { DashboardDefinition } from '@/api/typen'
import { bearbeitungAus, bearbeitungReducer, entwurfFehler, istGeaendert, type EntwurfAktion } from './entwurf'

/**
 * Entwurf eines Dashboards für den Editor, mit Verlauf für Rückgängig und Wiederholen. Die Basis wird beim ersten
 * Rendern eingefroren: neue Serverdaten (z. B. nach einem Refetch) ändern den Entwurf nicht, erst `zuruecksetzen`
 * übernimmt einen neuen Stand (und leert den Verlauf). `aenderungen` zählt die Schritte seit dem geladenen Stand –
 * 0, sobald der Entwurf ihm wieder gleicht.
 */
export function useDashboardEntwurf(dashboard: DashboardDefinition) {
  const [bearbeitung, aendern] = useReducer(bearbeitungReducer, dashboard, bearbeitungAus)
  const { entwurf, zurueck, vor } = bearbeitung
  const geaendert = istGeaendert(entwurf)
  return {
    entwurf,
    aendern: aendern as (aktion: EntwurfAktion) => void,
    geaendert,
    aenderungen: geaendert ? Math.max(1, zurueck.length) : 0,
    fehler: entwurfFehler(entwurf),
    kannRueckgaengig: zurueck.length > 0,
    kannWiederholen: vor.length > 0,
    rueckgaengig: () => aendern({ art: 'rueckgaengig' }),
    wiederholen: () => aendern({ art: 'wiederholen' }),
    zuruecksetzen: (basis: DashboardDefinition) => aendern({ art: 'zuruecksetzen', basis }),
  }
}

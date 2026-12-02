import { useNavigate } from '@tanstack/react-router'
import { zeilenSuche } from '../links'
import type { AnzeigeProps } from './typen'

/** Klick auf Balken, Punkt oder Ringsegment: öffnet die Belegliste für die Zeile mit diesem Index (falls filterbar). */
export function useZeileOeffnen({ kachel, ergebnis }: Pick<AnzeigeProps, 'kachel' | 'ergebnis'>) {
  const navigate = useNavigate()
  return (index: unknown) => {
    const zeile = ergebnis.zeilen[Number(index)]
    const suche = zeile && zeilenSuche(kachel, ergebnis.zeitraum, zeile)
    if (suche) void navigate({ to: '/belege', search: suche as never })
  }
}

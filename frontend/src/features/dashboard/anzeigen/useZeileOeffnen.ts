import { useNavigate } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import type { AuswertungZeile } from '@/api/typen'
import { useKategorien } from '@/api/tags'
import type { BelegeSuche } from '@/features/belege/liste/suche'
import { zeilenSuche, zeileZiel } from '../links'
import type { AnzeigeProps } from './typen'

/**
 * Linkziel je Zeile. Bei Gruppierung `Kategorie` braucht es die Kategorien mit Unterkategorien (gecachte Stammdaten);
 * bis sie da sind, bekommen Kategorie-Zeilen keinen Link statt eines womöglich zu weiten.
 */
export function useZeilenSuche({ kachel, ergebnis }: Pick<AnzeigeProps, 'kachel' | 'ergebnis'>) {
  const nachKategorie = kachel.gruppierung === 'Kategorie'
  const kategorien = useKategorien(undefined, { aktiv: nachKategorie })
  const mitUnter = useMemo(
    () => (kategorien.data ? new Set(kategorien.data.flatMap((k) => (k.elternId ? [k.elternId] : []))) : undefined),
    [kategorien.data],
  )
  const bereit = !nachKategorie || mitUnter != null
  return {
    fuerZeile: (zeile: AuswertungZeile): BelegeSuche | null =>
      bereit ? zeilenSuche(kachel, ergebnis.zeitraum, zeile, mitUnter) : null,
    fuerIndex: (index: unknown): BelegeSuche | null => (bereit ? zeileZiel(kachel, ergebnis, index, mitUnter) : null),
  }
}

/** Index aus einem Maus-Ereignis von BarChart/LineChart; ohne aktiven Tooltip (z. B. über der Achse) keiner. */
export function aktiverIndex(zustand: { isTooltipActive?: boolean; activeIndex?: unknown } | undefined): unknown {
  return zustand?.isTooltipActive ? zustand.activeIndex : null
}

/**
 * Klick auf Balken, Punkt oder Ringsegment: öffnet die Belegliste für die Zeile mit diesem Index (falls filterbar).
 * `ueber` merkt sich beim Überfahren, ob ein Klick dort etwas täte; nur dann zeigt `zeiger` den Hand-Cursor.
 */
export function useZeileOeffnen(props: Pick<AnzeigeProps, 'kachel' | 'ergebnis'>) {
  const navigate = useNavigate()
  const { fuerIndex } = useZeilenSuche(props)
  const [zeiger, setZeiger] = useState(false)
  return {
    oeffnen: (index: unknown) => {
      const suche = fuerIndex(index)
      if (suche) void navigate({ to: '/belege', search: suche as never })
    },
    ueber: (index: unknown) => setZeiger(fuerIndex(index) != null),
    zeiger,
    klickbar: (index: number) => fuerIndex(index) != null,
  }
}

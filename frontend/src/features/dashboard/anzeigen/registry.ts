import type { ComponentType } from 'react'
import type { AuswertungAnzeige } from '@/api/typen'
import { BalkenAnzeige } from './BalkenAnzeige'
import { LinieAnzeige } from './LinieAnzeige'
import { RanglisteAnzeige } from './RanglisteAnzeige'
import { RingAnzeige } from './RingAnzeige'
import { TabelleAnzeige } from './TabelleAnzeige'
import type { AnzeigeProps } from './typen'
import { ZahlAnzeige } from './ZahlAnzeige'

/** Renderer je Anzeigeart; `satisfies` erzwingt einen Eintrag für jeden Wert des Enums. */
export const anzeigen = {
  Zahl: ZahlAnzeige,
  Balken: BalkenAnzeige,
  Linie: LinieAnzeige,
  Ring: RingAnzeige,
  Rangliste: RanglisteAnzeige,
  Tabelle: TabelleAnzeige,
} satisfies Record<AuswertungAnzeige, ComponentType<AnzeigeProps>>

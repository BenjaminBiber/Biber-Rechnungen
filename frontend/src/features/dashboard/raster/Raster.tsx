import type { DashboardDefinition, DashboardZeitraum, Kachel } from '@/api/typen'
import { AuswertungKachel } from '../kachel/AuswertungKachel'
import { FertigKachel } from '../kachel/FertigKachel'
import { lesereihenfolge, rasterPosition } from './layout'

/** Zeilenhöhe einer Rastereinheit; Zeilen wachsen mit, wenn der Inhalt einer Kachel mehr Platz braucht. */
const ZEILE = '56px'

export type KachelUmgebung = { zeitraum: DashboardZeitraum; jahr: number; heute: Date }

/** Eine Kachel passend zu ihrer Art. */
export function KachelAnzeige({
  dashboard,
  kachel,
  umgebung,
}: {
  dashboard: DashboardDefinition
  kachel: Kachel
  umgebung: KachelUmgebung
}) {
  return kachel.art === 'Fertig' ? (
    <FertigKachel kachel={kachel} {...umgebung} />
  ) : (
    <AuswertungKachel
      dashboardId={dashboard.id}
      version={dashboard.version}
      kachel={kachel}
      zeitraum={umgebung.zeitraum}
      jahr={umgebung.jahr}
    />
  )
}

/**
 * Lesendes Raster mit 12 Spalten (reines CSS-Grid). Die Kacheln stehen in Lesereihenfolge im DOM, damit Tastatur
 * und Screenreader dieselbe Reihenfolge erleben wie das Auge.
 */
export function Raster({ dashboard, umgebung }: { dashboard: DashboardDefinition; umgebung: KachelUmgebung }) {
  return (
    <div
      className="grid gap-4"
      style={{ gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gridAutoRows: `minmax(${ZEILE}, auto)` }}
    >
      {lesereihenfolge(dashboard.kacheln).map((k) => (
        <div key={k.id} className="grid min-w-0" style={rasterPosition(k.layout)} data-kachel={k.id}>
          <KachelAnzeige dashboard={dashboard} kachel={k} umgebung={umgebung} />
        </div>
      ))}
    </div>
  )
}

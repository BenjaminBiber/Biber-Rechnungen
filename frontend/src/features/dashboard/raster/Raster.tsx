import type { CSSProperties } from 'react'
import type { DashboardDefinition, DashboardZeitraum, Kachel } from '@/api/typen'
import { AuswertungKachel } from '../kachel/AuswertungKachel'
import { FertigKachel } from '../kachel/FertigKachel'
import { KachelFehlergrenze } from '../kachel/KachelFehlergrenze'
import { lesereihenfolge, rasterVariablen } from './layout'

/** Zeilenhöhe einer Rastereinheit; Zeilen wachsen mit, wenn der Inhalt einer Kachel mehr Platz braucht. */
const ZEILE = '56px'

export type KachelUmgebung = { zeitraum: DashboardZeitraum; jahr: number; heute: Date }

/** Eine Kachel passend zu ihrer Art; ein Renderfehler bleibt in ihrer eigenen Fehlergrenze. */
export function KachelAnzeige({
  dashboard,
  kachel,
  umgebung,
}: {
  dashboard: DashboardDefinition
  kachel: Kachel
  umgebung: KachelUmgebung
}) {
  return (
    <KachelFehlergrenze titel={kachel.titel}>
      {kachel.art === 'Fertig' ? (
        <FertigKachel kachel={kachel} jahr={umgebung.jahr} heute={umgebung.heute} />
      ) : (
        <AuswertungKachel
          dashboardId={dashboard.id}
          version={dashboard.version}
          kachel={kachel}
          zeitraum={umgebung.zeitraum}
          jahr={umgebung.jahr}
        />
      )}
    </KachelFehlergrenze>
  )
}

/**
 * Lesendes Raster (reines CSS-Grid). Ab 900 px Breite des Raster-Containers gilt das gespeicherte 12er-Raster mit
 * festen Plätzen; darunter (kleine Laptops mit offener Seitenleiste) ein kompaktes 6er-Raster, in dem die Kacheln
 * in Lesereihenfolge fließen (Breite nach `kompaktSpalten`). Gemessen wird der Container, nicht das Fenster, weil
 * die Seitenleiste einklappbar ist. Die Kacheln stehen in Lesereihenfolge im DOM, damit Tastatur und Screenreader
 * dieselbe Reihenfolge erleben wie das Auge.
 */
export function Raster({ dashboard, umgebung }: { dashboard: DashboardDefinition; umgebung: KachelUmgebung }) {
  return (
    <div className="@container">
      <div
        className="grid grid-cols-6 gap-4 @min-[900px]:grid-cols-12"
        style={{ gridAutoRows: `minmax(${ZEILE}, auto)` }}
        data-raster
      >
        {lesereihenfolge(dashboard.kacheln).map((k) => (
          <div
            key={k.id}
            className="grid min-w-0 [grid-column:var(--kompakt-spalte)] [grid-row:var(--kompakt-zeile)] @min-[900px]:[grid-column:var(--raster-spalte)] @min-[900px]:[grid-row:var(--raster-zeile)]"
            style={rasterVariablen(k.layout) as CSSProperties}
            data-kachel={k.id}
          >
            <KachelAnzeige dashboard={dashboard} kachel={k} umgebung={umgebung} />
          </div>
        ))}
      </div>
    </div>
  )
}

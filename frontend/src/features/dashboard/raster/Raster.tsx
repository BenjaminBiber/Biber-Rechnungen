import type { CSSProperties } from 'react'
import type { DashboardDefinition, DashboardZeitraum, Kachel } from '@/api/typen'
import { AuswertungKachel } from '../kachel/AuswertungKachel'
import { FertigKachel } from '../kachel/FertigKachel'
import { KachelFehlergrenze } from '../kachel/KachelFehlergrenze'
import { lesereihenfolge, rasterVariablen } from './layout'

/**
 * Was jede Kachel vom Seitenkopf braucht: Art des Zeitraums, Jahr und Bezugszeitpunkt („JJJJ-MM-TT“, letzter Tag des
 * gewählten Abschnitts, höchstens heute), dazu „heute“ für Fristen und `mobil` für die schmale Kennzahl-Kachel.
 */
export type KachelUmgebung = {
  zeitraum: DashboardZeitraum
  jahr: number
  stichtag: string
  heute: Date
  mobil?: boolean
}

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
        <AuswertungKachel dashboardId={dashboard.id} version={dashboard.version} kachel={kachel} umgebung={umgebung} />
      )}
    </KachelFehlergrenze>
  )
}

/**
 * Lesendes Raster (reines CSS-Grid). Ab 900 px Breite des Raster-Containers gilt das gespeicherte 12er-Raster mit
 * festen Plätzen und festen Zeilen von 56 px: Jede Kachel ist genau so hoch wie gespeichert und wie im Editor; passt
 * ihr Inhalt nicht, scrollt er in der Kachel (`DashboardKarte`). Darunter (kleine Laptops mit offener Seitenleiste)
 * ein kompaktes 6er-Raster, in dem die Kacheln in Lesereihenfolge fließen (Breite nach `kompaktSpalten`) und die
 * Zeilen mit dem Inhalt wachsen – die gespeicherte Höhe ist dort nur die Mindesthöhe, weil die Kacheln eine andere
 * Breite haben als beim Einrichten. Gemessen wird der Container, nicht das Fenster, weil
 * die Seitenleiste einklappbar ist. Die Kacheln stehen in Lesereihenfolge im DOM, damit Tastatur und Screenreader
 * dieselbe Reihenfolge erleben wie das Auge.
 */
export function Raster({ dashboard, umgebung }: { dashboard: DashboardDefinition; umgebung: KachelUmgebung }) {
  return (
    <div className="@container">
      <div
        className="grid auto-rows-[minmax(56px,auto)] grid-cols-6 gap-4 @min-[900px]:auto-rows-[56px] @min-[900px]:grid-cols-12"
        data-raster
      >
        {lesereihenfolge(dashboard.kacheln).map((k) => (
          <div
            key={k.id}
            className="grid min-w-0 [grid-column:var(--kompakt-spalte)] @min-[900px]:min-h-0 @min-[900px]:grid-rows-[minmax(0,1fr)] [grid-row:var(--kompakt-zeile)] @min-[900px]:[grid-column:var(--raster-spalte)] @min-[900px]:[grid-row:var(--raster-zeile)]"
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

import type { ReactNode } from 'react'
import { useDashboards } from '@/api/dashboards'
import type { Kachel } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { LadeBereich, SkelettKarte } from '@/components/ui/skelett'
import { cn } from '@/lib/utils'
import { KeineKacheln, nutztDashboardZeitraum, UebersprungeneKacheln } from './DashboardSeite'
import { KachelAnzeige, type KachelUmgebung } from './raster/Raster'
import { lesereihenfolge } from './raster/layout'
import { ZeitraumAuswahl } from './ZeitraumAuswahl'
import { stichtag, type ZeitraumWahl } from './zeitraum'

/** Bis zu dieser gespeicherten Breite (von 12) stehen auf dem Handy zwei Kacheln nebeneinander. */
const HALBE_BREITE = 6

/** Kennzahl-Kacheln haben auf dem Handy eine feste Höhe, damit Paare gleich hoch sind. */
function istKennzahl(k: Kachel): boolean {
  return k.art === 'Auswertung' && k.auswertung?.anzeige === 'Zahl'
}

/**
 * Kacheln des Handy-Dashboards in Lesereihenfolge (dieselbe Reihenfolge wie im Handy des Editors): Kacheln mit
 * gespeicherter Breite bis 6 stehen zu zweit nebeneinander, breitere über die ganze Breite.
 */
export function MobilKachelListe({
  kacheln,
  kachel,
}: {
  kacheln: readonly Kachel[]
  kachel: (k: Kachel) => ReactNode
}) {
  if (kacheln.length === 0) return <KeineKacheln />
  return (
    <div className="grid grid-cols-2 gap-2.5" data-raster>
      {lesereihenfolge(kacheln).map((k) => (
        <div
          key={k.id}
          className={cn(
            'grid min-w-0',
            k.layout.b <= HALBE_BREITE ? 'col-span-1' : 'col-span-2',
            istKennzahl(k) && 'h-24',
          )}
          data-kachel={k.id}
        >
          {kachel(k)}
        </div>
      ))}
    </div>
  )
}

/**
 * Unter 1024 px: nur das Handy-Dashboard, ohne Reiter. Oben die Zeitraumwahl (44 px hohe Ziele), darunter die
 * Kacheln, kleine zu zweit nebeneinander.
 */
export function MobilDashboard({
  wahl,
  onWahl,
  heute = new Date(),
}: {
  wahl: ZeitraumWahl
  onWahl: (wahl: ZeitraumWahl) => void
  heute?: Date
}) {
  const dashboards = useDashboards()

  if (dashboards.isPending)
    return (
      <LadeBereich
        als="main"
        label="Übersicht wird geladen"
        className="flex w-full min-w-0 flex-col gap-3 px-4 pt-3 pb-6"
      >
        <div className="grid grid-cols-2 gap-2.5">
          <SkelettKarte hoehe={96} />
          <SkelettKarte hoehe={96} />
        </div>
        <SkelettKarte hoehe={200} />
      </LadeBereich>
    )
  if (!dashboards.data)
    return (
      <main className="px-4 py-5">
        <div role="alert" className="karte flex flex-col items-start gap-3 p-4">
          <p className="m-0 text-sm text-rot-text">Die Übersicht konnte nicht geladen werden.</p>
          <button type="button" className="btn" onClick={() => void dashboards.refetch()}>
            <Icon name="refresh" />
            Erneut versuchen
          </button>
        </div>
      </main>
    )

  const mobil = dashboards.data.find((d) => d.istMobil) ?? dashboards.data[0]
  const umgebung: KachelUmgebung = {
    zeitraum: wahl.zeitraum,
    jahr: wahl.jahr,
    stichtag: stichtag(wahl, heute),
    heute,
    mobil: true,
  }
  return (
    <main className="flex w-full min-w-0 flex-col gap-3 px-4 pt-3 pb-6 text-text">
      <h1 className="sr-only">Dashboard</h1>
      <ZeitraumAuswahl
        wahl={wahl}
        heute={heute}
        onWahl={onWahl}
        mitArt={mobil ? nutztDashboardZeitraum(mobil) : false}
        mobil
      />
      {mobil && <UebersprungeneKacheln anzahl={mobil.uebersprungeneKacheln} />}
      {mobil && (
        <MobilKachelListe
          kacheln={mobil.kacheln}
          kachel={(k) => <KachelAnzeige dashboard={mobil} kachel={k} umgebung={umgebung} />}
        />
      )}
    </main>
  )
}

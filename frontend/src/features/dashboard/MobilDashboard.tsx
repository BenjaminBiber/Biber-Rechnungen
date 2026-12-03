import type { ReactNode } from 'react'
import { useDashboards } from '@/api/dashboards'
import type { Kachel } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { LadeBereich, SkelettKarte } from '@/components/ui/skelett'
import { KeineKacheln, UebersprungeneKacheln } from './DashboardSeite'
import { KachelAnzeige } from './raster/Raster'
import { lesereihenfolge } from './raster/layout'

/**
 * Kacheln des Handy-Dashboards einspaltig in Lesereihenfolge (dieselbe Reihenfolge wie im Handy des Editors).
 */
export function MobilKachelListe({
  kacheln,
  kachel,
}: {
  kacheln: readonly Kachel[]
  kachel: (k: Kachel) => ReactNode
}) {
  if (kacheln.length === 0) return <KeineKacheln />
  return lesereihenfolge(kacheln).map((k) => (
    <div key={k.id} className="grid min-w-0" data-kachel={k.id}>
      {kachel(k)}
    </div>
  ))
}

/** Unter 1024 px: nur das als mobil markierte Dashboard, einspaltig in Lesereihenfolge, ohne Reiter. */
export function MobilDashboard({ jahr, heute = new Date() }: { jahr: number; heute?: Date }) {
  const dashboards = useDashboards()

  if (dashboards.isPending)
    return (
      <LadeBereich
        als="main"
        label="Übersicht wird geladen"
        className="flex w-full min-w-0 flex-col gap-3.5 px-4 pt-4 pb-6"
      >
        <SkelettKarte hoehe={88} />
        <SkelettKarte hoehe={88} />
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
  return (
    <main className="flex w-full min-w-0 flex-col gap-3.5 px-4 pt-4 pb-6 text-text">
      <h1 className="sr-only">Dashboard</h1>
      {mobil && <UebersprungeneKacheln anzahl={mobil.uebersprungeneKacheln} />}
      {mobil && (
        <MobilKachelListe
          kacheln={mobil.kacheln}
          kachel={(k) => <KachelAnzeige dashboard={mobil} kachel={k} umgebung={{ zeitraum: 'Jahr', jahr, heute }} />}
        />
      )}
    </main>
  )
}

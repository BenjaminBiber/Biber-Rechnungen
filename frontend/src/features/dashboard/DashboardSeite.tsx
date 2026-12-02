import { useDashboards } from '@/api/dashboards'
import type { DashboardDefinition } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { Seitenkopf } from '@/components/Seitenkopf'
import { LadeBereich, SkelettKarte, SkelettKennzahlen } from '@/components/ui/skelett'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { type DashboardZeitraum } from './gemeinsam'
import { Raster } from './raster/Raster'

const zeitraeume: DashboardZeitraum[] = ['Monat', 'Quartal', 'Jahr']

export type DashboardWahl = { zeitraum?: DashboardZeitraum; jahr?: number; dashboard?: string }

/** Das gewählte Dashboard; eine unbekannte oder fehlende ID fällt auf das erste zurück. */
export function gewaehltesDashboard(
  dashboards: readonly DashboardDefinition[],
  id: string | undefined,
): DashboardDefinition | undefined {
  return dashboards.find((d) => d.id === id) ?? dashboards[0]
}

/** Zeitraum-Umschalter nur, wenn mindestens eine Auswertungs-Kachel dem Zeitraum des Dashboards folgt. */
export function nutztDashboardZeitraum(dashboard: DashboardDefinition): boolean {
  return dashboard.kacheln.some((k) => k.art === 'Auswertung' && k.auswertung?.zeitraum === 'Dashboard')
}

/** Leertext eines Dashboards ohne Kacheln (Desktop und mobil). */
export function KeineKacheln() {
  return <p className="gedaempft m-0 text-sm">Dieses Dashboard hat noch keine Kacheln.</p>
}

/** Hinweis, wenn beim Lesen der Definition Kacheln übersprungen wurden (z. B. nach einem Update). */
export function UebersprungeneKacheln({ anzahl }: { anzahl: number }) {
  if (anzahl === 0) return null
  return (
    <p role="status" className="gedaempft m-0 flex items-center gap-1.5 text-sm">
      <Icon name="info" />
      {anzahl === 1
        ? 'Eine Kachel konnte nicht gelesen werden und wird nicht angezeigt.'
        : `${anzahl} Kacheln konnten nicht gelesen werden und werden nicht angezeigt.`}
    </p>
  )
}

/** Gespeicherte Dashboards als Reiter mit Zeitraum- und Jahreswahl; `onWahl` schreibt die Auswahl in die URL. */
export function DashboardSeite({
  zeitraum,
  jahr,
  dashboardId,
  onWahl,
  heute = new Date(),
}: {
  zeitraum: DashboardZeitraum
  jahr: number
  dashboardId?: string
  onWahl: (wahl: DashboardWahl) => void
  heute?: Date
}) {
  const dashboards = useDashboards()
  const jahre = Array.from({ length: 5 }, (_, i) => heute.getFullYear() - i)
  const aktiv = dashboards.data && gewaehltesDashboard(dashboards.data, dashboardId)

  return (
    <main className="seite flex flex-col gap-5">
      <Seitenkopf
        titel="Dashboard"
        className="mb-0"
        aktionen={
          <>
            {aktiv && nutztDashboardZeitraum(aktiv) && (
              <div className="segment" role="group" aria-label="Zeitraum">
                {zeitraeume.map((z) => (
                  <button key={z} type="button" aria-pressed={z === zeitraum} onClick={() => onWahl({ zeitraum: z })}>
                    {z}
                  </button>
                ))}
              </div>
            )}
            <label className="btn relative">
              <Icon name="calendar_month" />
              <select
                aria-label="Jahr"
                className="cursor-pointer appearance-none border-0 bg-transparent pr-5 font-[inherit] text-inherit outline-none"
                value={jahr}
                onChange={(e) => onWahl({ jahr: Number(e.target.value) })}
              >
                {(jahre.includes(jahr) ? jahre : [jahr, ...jahre]).map((j) => (
                  <option key={j} value={j}>
                    {j}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-2.5">
                <Icon name="expand_more" />
              </span>
            </label>
          </>
        }
      />

      {dashboards.isPending && (
        <LadeBereich label="Dashboard wird geladen" className="flex flex-col gap-5">
          <SkelettKennzahlen anzahl={6} hoehe={104} className="sm:grid-cols-3 md:grid-cols-3 2xl:grid-cols-6" />
          <SkelettKarte hoehe={280} />
        </LadeBereich>
      )}

      {dashboards.isError && !dashboards.data && (
        <div role="alert" className="karte flex flex-col items-start gap-3 p-5">
          <p className="m-0 text-sm text-[var(--color-rot-text)]">Das Dashboard konnte nicht geladen werden.</p>
          <button
            type="button"
            className="btn"
            onClick={() => void dashboards.refetch()}
            aria-busy={dashboards.isFetching || undefined}
          >
            <Icon name="refresh" />
            Erneut versuchen
          </button>
        </div>
      )}

      {aktiv && (
        <Tabs value={aktiv.id} onValueChange={(id) => onWahl({ dashboard: id })} className="flex flex-col gap-4">
          <TabsList aria-label="Dashboards">
            {dashboards.data.map((d) => (
              <TabsTrigger key={d.id} value={d.id}>
                {d.name}
                {d.istMobil && <Icon name="smartphone" label="auf dem Handy" className="text-[16px]" />}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={aktiv.id} className="flex flex-col gap-4">
            <UebersprungeneKacheln anzahl={aktiv.uebersprungeneKacheln} />
            {aktiv.kacheln.length === 0 ? (
              <KeineKacheln />
            ) : (
              <Raster dashboard={aktiv} umgebung={{ zeitraum, jahr, heute }} />
            )}
          </TabsContent>
        </Tabs>
      )}
    </main>
  )
}

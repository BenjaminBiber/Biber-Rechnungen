import { lazy, Suspense, useId, useState } from 'react'
import { useDashboards } from '@/api/dashboards'
import type { DashboardDefinition } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { Seitenkopf } from '@/components/Seitenkopf'
import { useRolle } from '@/components/shell/useRolle'
import { LadeBereich, SkelettKarte, SkelettKennzahlen } from '@/components/ui/skelett'
import { type DashboardZeitraum } from './gemeinsam'
import { Raster } from './raster/Raster'

const zeitraeume: DashboardZeitraum[] = ['Monat', 'Quartal', 'Jahr']

/** Der Editor (mit `react-grid-layout`) liegt in einem eigenen Chunk und lädt erst beim Bearbeiten. */
const Editor = lazy(() => import('./editor/Editor'))

export type DashboardWahl = { zeitraum?: DashboardZeitraum; jahr?: number }

/** Welches der beiden Dashboards: das am Desktop oder das auf dem Handy. */
export type DashboardArt = 'desktop' | 'handy'

/** Das Desktop- bzw. Handy-Dashboard; fehlt es (alter Server), das erste. */
export function dashboardFuer(
  dashboards: readonly DashboardDefinition[],
  art: DashboardArt,
): DashboardDefinition | undefined {
  return dashboards.find((d) => d.istMobil === (art === 'handy')) ?? dashboards[0]
}

const arten = [
  { art: 'desktop', text: 'Desktop', icon: 'desktop_windows' },
  { art: 'handy', text: 'Handy', icon: 'smartphone' },
] as const

/** Umschalter im Bearbeitungsmodus zwischen Desktop- und Handy-Dashboard; `gesperrt` nennt den Grund. */
function ArtUmschalter({
  art,
  gesperrt,
  onArt,
}: {
  art: DashboardArt
  gesperrt?: string
  onArt: (art: DashboardArt) => void
}) {
  const grundId = useId()
  return (
    <>
      <div className="segment" role="group" aria-label="Dashboard">
        {arten.map((a) => (
          <button
            key={a.art}
            type="button"
            aria-pressed={a.art === art}
            // Das aktive bleibt bedienbar (nichts zu tun), damit der Fokus nicht verloren geht.
            disabled={!!gesperrt && a.art !== art}
            title={gesperrt && a.art !== art ? gesperrt : undefined}
            aria-describedby={gesperrt ? grundId : undefined}
            onClick={() => onArt(a.art)}
          >
            <Icon name={a.icon} />
            {a.text}
          </button>
        ))}
      </div>
      {gesperrt && (
        <span id={grundId} hidden>
          {gesperrt}
        </span>
      )}
    </>
  )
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

/**
 * Das Desktop-Dashboard mit Zeitraum- und Jahreswahl (`onWahl` schreibt sie in die URL). Admins bearbeiten hier
 * direkt (Zustand nur lokal, nicht in der URL); solange zeigt die Kopfzeile statt Zeitraum und Jahr den Umschalter
 * Desktop | Handy – gesperrt, solange der Entwurf ungespeicherte Änderungen hat – zusammen mit den Editor-Aktionen.
 */
export function DashboardSeite({
  zeitraum,
  jahr,
  onWahl,
  heute = new Date(),
}: {
  zeitraum: DashboardZeitraum
  jahr: number
  onWahl: (wahl: DashboardWahl) => void
  heute?: Date
}) {
  const dashboards = useDashboards()
  const { istAdmin } = useRolle()
  /** Welches Dashboard bearbeitet wird; `undefined` = lesend (dann immer das Desktop-Dashboard). */
  const [bearbeitet, setBearbeitet] = useState<DashboardArt>()
  const [entwurfGeaendert, setEntwurfGeaendert] = useState(false)
  const jahre = Array.from({ length: 5 }, (_, i) => heute.getFullYear() - i)
  const alle = dashboards.data ?? []
  const bearbeiten = bearbeitet !== undefined
  const aktiv = dashboardFuer(alle, bearbeitet ?? 'desktop')

  function bearbeitenBeenden() {
    setBearbeitet(undefined)
    setEntwurfGeaendert(false)
  }
  const umgebung = { zeitraum, jahr, heute }
  const umschalter = bearbeiten && (
    <ArtUmschalter
      art={bearbeitet}
      gesperrt={entwurfGeaendert ? 'Erst speichern oder verwerfen' : undefined}
      onArt={setBearbeitet}
    />
  )

  // Im Bearbeitungsmodus stehen Titel, Umschalter und Editor-Aktionen in einer Zeile (die Leiste des Editors).
  if (bearbeiten && aktiv)
    return (
      <main className="seite flex flex-col gap-5">
        <Suspense
          fallback={
            <>
              <Seitenkopf titel="Dashboard" className="mb-0" aktionen={umschalter} />
              <Raster dashboard={aktiv} umgebung={umgebung} />
            </>
          }
        >
          <Editor
            key={aktiv.id}
            titel="Dashboard"
            umschalter={umschalter}
            dashboard={aktiv}
            umgebung={umgebung}
            onGeaendert={setEntwurfGeaendert}
            onFertig={bearbeitenBeenden}
          />
        </Suspense>
      </main>
    )

  return (
    <main className="seite flex flex-col gap-5">
      <Seitenkopf
        titel="Dashboard"
        className="mb-0"
        aktionen={
          bearbeiten ? (
            umschalter
          ) : (
            <>
              {aktiv && istAdmin && (
                <button type="button" className="btn" onClick={() => setBearbeitet('desktop')}>
                  <Icon name="edit" />
                  Bearbeiten
                </button>
              )}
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
          )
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
        <div className="flex flex-col gap-4">
          <UebersprungeneKacheln anzahl={aktiv.uebersprungeneKacheln} />
          {aktiv.kacheln.length === 0 ? <KeineKacheln /> : <Raster dashboard={aktiv} umgebung={umgebung} />}
        </div>
      )}
    </main>
  )
}

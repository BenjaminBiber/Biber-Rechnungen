import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Icon } from '@/components/Icon'
import { LadeBereich, Skelett, SkelettListe } from '@/components/ui/skelett'
import type { BelegeSuche } from '@/features/belege/liste/suche'
import { DashboardKarte } from '../gemeinsam'

export type KachelStatus = 'laedt' | 'fehler' | 'leer' | 'daten'

/**
 * Rahmen jeder Kachel: Überschrift, Zusatz, Link „Belege ansehen“ und ein eigener Lade-, Fehler- und Leerzustand.
 * Der Fehler einer Kachel betrifft nur sie; die übrigen Kacheln laden und zeigen unabhängig davon.
 */
export function KachelHuelle({
  titel,
  zusatz,
  belege,
  status,
  onErneut,
  erneutLaeuft = false,
  leerText = 'Keine Belege im Zeitraum.',
  kompakt = false,
  children,
}: {
  titel: string
  zusatz?: ReactNode
  belege?: BelegeSuche
  status: KachelStatus
  onErneut?: () => void
  erneutLaeuft?: boolean
  leerText?: string
  /** Zahl-Kacheln: weniger Innenabstand, kleineres Skelett. */
  kompakt?: boolean
  children?: ReactNode
}) {
  const kopfZusatz =
    zusatz || belege ? (
      <span className="flex items-center gap-2">
        {zusatz}
        {belege && status === 'daten' && (
          <Link to="/belege" search={belege as never} aria-label={`Belege ansehen: ${titel}`} title="Belege ansehen">
            <Icon name="arrow_forward" className="text-[18px]" />
          </Link>
        )}
      </span>
    ) : undefined

  return (
    <DashboardKarte titel={titel} zusatz={kopfZusatz} kompakt={kompakt}>
      {status === 'laedt' && (
        <LadeBereich label={`${titel} wird geladen`} className="flex flex-1 flex-col gap-2">
          {kompakt ? <Skelett hoehe={26} breite="60%" /> : <SkelettListe zeilen={3} kompakt label={null} />}
        </LadeBereich>
      )}
      {status === 'fehler' && (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm">
          <span className="text-[var(--color-rot-text)]">Konnte nicht geladen werden.</span>
          {onErneut && (
            <button
              type="button"
              className="btn btn-klein"
              onClick={onErneut}
              aria-busy={erneutLaeuft || undefined}
              aria-label={`Erneut versuchen: ${titel}`}
            >
              <Icon name="refresh" />
              Erneut versuchen
            </button>
          )}
        </div>
      )}
      {status === 'leer' && <p className="gedaempft m-0 text-sm">{leerText}</p>}
      {status === 'daten' && children}
    </DashboardKarte>
  )
}

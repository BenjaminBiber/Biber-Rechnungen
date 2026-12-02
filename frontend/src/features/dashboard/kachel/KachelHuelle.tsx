import { Link } from '@tanstack/react-router'
import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from '@/components/Icon'
import { LadeBereich, Skelett, SkelettListe } from '@/components/ui/skelett'
import type { BelegeSuche } from '@/features/belege/liste/suche'
import { DashboardKarte } from '../gemeinsam'

export type KachelStatus = 'laedt' | 'fehler' | 'leer' | 'daten'

/**
 * Nach erfolgreichem „Erneut versuchen“ verschwindet der Knopf mitsamt Fokus. Liegt der Fokus danach im Nichts,
 * kommt er auf die Überschrift der Kachel an diesem Platz – auch wenn dort jetzt eine andere Komponente rendert.
 */
function fokusAufUeberschrift(platz: Element | null) {
  requestAnimationFrame(() => {
    const aktiv = document.activeElement
    if (aktiv && aktiv !== document.body) return
    const ueberschrift = platz?.querySelector<HTMLElement>('h2')
    if (!ueberschrift) return
    ueberschrift.tabIndex = -1
    ueberschrift.focus()
  })
}

/**
 * Rahmen jeder Kachel: Überschrift, Zusatz, Link „Belege ansehen“, Hinweise der Engine und ein eigener Lade-, Fehler-
 * und Leerzustand. Der Fehler einer Kachel betrifft nur sie; die übrigen Kacheln laden und zeigen unabhängig davon.
 */
export function KachelHuelle({
  titel,
  zusatz,
  belege,
  status,
  onErneut,
  erneutLaeuft = false,
  leerText = 'Keine Belege im Zeitraum.',
  fehlerText = 'Konnte nicht geladen werden.',
  hinweise = [],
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
  fehlerText?: string
  /** Hinweise der Engine (z. B. gelöschte Stammdaten im Filter); im Daten- und im Leerzustand sichtbar. */
  hinweise?: readonly string[]
  /** Zahl-Kacheln: weniger Innenabstand, kleineres Skelett. */
  kompakt?: boolean
  children?: ReactNode
}) {
  const karte = useRef<HTMLElement>(null)
  const erneut = useRef<Element | null>(null)

  useEffect(() => {
    if (erneut.current && status !== 'fehler' && status !== 'laedt') {
      fokusAufUeberschrift(erneut.current)
      erneut.current = null
    }
  }, [status])
  // Wird die Hülle nach dem Erfolg durch die eigentliche Karte ersetzt (Fertigkacheln), greift das beim Abbau.
  useEffect(
    () => () => {
      if (erneut.current) fokusAufUeberschrift(erneut.current)
    },
    [],
  )

  const kopfZusatz =
    zusatz || belege ? (
      <span className="flex items-center gap-2">
        {zusatz}
        {belege && status === 'daten' && (
          <Link
            to="/belege"
            search={belege as never}
            aria-label={`Belege ansehen: ${titel}`}
            title="Belege ansehen"
            // Zielgröße: 24 × 24 px am Desktop, 44 × 44 px mobil (ohne die Kopfzeile höher zu machen).
            className="inline-flex size-6 items-center justify-center rounded max-lg:-my-2.5 max-lg:-mr-2.5 max-lg:size-11"
          >
            <Icon name="arrow_forward" className="text-[18px]" />
          </Link>
        )}
      </span>
    ) : undefined

  return (
    <DashboardKarte titel={titel} zusatz={kopfZusatz} kompakt={kompakt} ref={karte}>
      {status === 'laedt' && (
        <LadeBereich label={`${titel} wird geladen`} className="flex flex-1 flex-col gap-2">
          {kompakt ? <Skelett hoehe={26} breite="60%" /> : <SkelettListe zeilen={3} kompakt label={null} />}
        </LadeBereich>
      )}
      {status === 'fehler' && (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm">
          <span className="text-[var(--color-rot-text)]">{fehlerText}</span>
          {onErneut && (
            <button
              type="button"
              className="btn btn-klein"
              onClick={() => {
                erneut.current = karte.current?.parentElement ?? null
                onErneut()
              }}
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
      {(status === 'daten' || status === 'leer') &&
        hinweise.map((h) => (
          <p key={h} className="gedaempft m-0 flex items-start gap-1.5 text-xs">
            <Icon name="info" className="text-[16px]" />
            {h}
          </p>
        ))}
    </DashboardKarte>
  )
}

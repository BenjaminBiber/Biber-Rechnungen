import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from '@/components/Icon'
import { LadeBereich, SkelettListe } from '@/components/ui/skelett'
import { DashboardKarte, type KachelZiel } from '../gemeinsam'

export type KachelZustand = 'laedt' | 'fehler' | 'leer' | 'daten'

/**
 * Nach erfolgreichem „Erneut versuchen“ verschwindet der Knopf mitsamt Fokus. Liegt der Fokus danach im Nichts,
 * kommt er auf die Überschrift der Kachel an diesem Platz – auch wenn dort jetzt eine andere Komponente rendert.
 */
export function fokusAufUeberschrift(platz: Element | null) {
  requestAnimationFrame(() => {
    const aktiv = document.activeElement
    if (aktiv && aktiv !== document.body) return
    const ueberschrift = platz?.querySelector<HTMLElement>('h2, [data-kachel-titel]')
    if (!ueberschrift) return
    ueberschrift.tabIndex = -1
    ueberschrift.focus()
  })
}

/** Fehlertext mit „Erneut versuchen“ (Lade- und Fehlerzustand aller Kacheln). */
export function KachelFehler({
  titel,
  text,
  onErneut,
  erneutLaeuft,
  onKlick,
}: {
  titel: string
  text: string
  onErneut?: () => void
  erneutLaeuft?: boolean
  /** Merkt sich vor dem Neuladen den Platz, damit der Fokus danach zurückfindet. */
  onKlick?: () => void
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 text-sm">
      <span className="text-[var(--color-rot-text)]">{text}</span>
      {onErneut && (
        <button
          type="button"
          className="btn btn-klein"
          onClick={() => {
            onKlick?.()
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
  )
}

/** Hinweise der Engine (z. B. gelöschte Stammdaten im Filter) als kleine Zeilen. */
export function KachelHinweise({ hinweise }: { hinweise: readonly string[] }) {
  return hinweise.map((h) => (
    <p key={h} className="gedaempft m-0 mt-2 flex items-start gap-1.5 text-xs">
      <Icon name="info" className="text-[16px]" />
      {h}
    </p>
  ))
}

/**
 * Rahmen jeder Kachel mit Kopf (Titel als Link, Status rechts) und eigenem Lade-, Fehler- und Leerzustand. Der Fehler
 * einer Kachel betrifft nur sie; die übrigen Kacheln laden und zeigen unabhängig davon.
 */
export function KachelHuelle({
  titel,
  ziel,
  status,
  unterzeile,
  erklaerung,
  zustand,
  onErneut,
  erneutLaeuft = false,
  leerText = 'Keine Belege im Zeitraum.',
  fehlerText = 'Konnte nicht geladen werden.',
  hinweise = [],
  children,
}: {
  titel: string
  /** Wohin der Titel führt; nur im Datenzustand ein Link. */
  ziel?: KachelZiel
  status?: ReactNode
  unterzeile?: ReactNode
  erklaerung?: string
  zustand: KachelZustand
  onErneut?: () => void
  erneutLaeuft?: boolean
  leerText?: string
  fehlerText?: string
  /** Hinweise der Engine; im Daten- und im Leerzustand sichtbar. */
  hinweise?: readonly string[]
  children?: ReactNode
}) {
  const karte = useRef<HTMLElement>(null)
  const erneut = useRef<Element | null>(null)

  useEffect(() => {
    if (erneut.current && zustand !== 'fehler' && zustand !== 'laedt') {
      fokusAufUeberschrift(erneut.current)
      erneut.current = null
    }
  }, [zustand])
  // Wird die Hülle nach dem Erfolg durch die eigentliche Karte ersetzt (Fertigkacheln), greift das beim Abbau.
  useEffect(
    () => () => {
      if (erneut.current) fokusAufUeberschrift(erneut.current)
    },
    [],
  )

  const mitDaten = zustand === 'daten' || zustand === 'leer'
  return (
    <DashboardKarte
      titel={titel}
      ziel={mitDaten ? ziel : undefined}
      status={zustand === 'daten' ? status : undefined}
      unterzeile={mitDaten ? unterzeile : undefined}
      erklaerung={erklaerung}
      zentriert={zustand === 'leer' && hinweise.length === 0}
      ref={karte}
    >
      {zustand === 'laedt' && (
        <LadeBereich label={`${titel} wird geladen`} className="flex flex-1 flex-col gap-2">
          <SkelettListe zeilen={3} kompakt label={null} />
        </LadeBereich>
      )}
      {zustand === 'fehler' && (
        <KachelFehler
          titel={titel}
          text={fehlerText}
          onErneut={onErneut}
          erneutLaeuft={erneutLaeuft}
          onKlick={() => {
            erneut.current = karte.current?.parentElement ?? null
          }}
        />
      )}
      {zustand === 'leer' && <p className="gedaempft m-0 text-[13px]">{leerText}</p>}
      {zustand === 'daten' && children}
      {mitDaten && <KachelHinweise hinweise={hinweise} />}
    </DashboardKarte>
  )
}

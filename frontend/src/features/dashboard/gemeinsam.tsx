import { Link } from '@tanstack/react-router'
import { useId, useRef, type ReactElement, type ReactNode, type Ref } from 'react'
import { Icon } from '@/components/Icon'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useScrollbereich } from './kachel/useScrollbereich'

export type DashboardZeitraum = 'Monat' | 'Quartal' | 'Jahr'

export const monatsNamen = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

export const monatsNamenLang = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
]

/** Monat „JJJJ-MM“ → Index 0–11. */
export function monatsIndex(monat: string): number {
  return Number(monat.slice(5, 7)) - 1
}

/**
 * Ziel eines Links im Dashboard (Kachel-Titel, Zeile, Kennzahl). Die Router-Typen kennen die Suchparameter jeder
 * Route; hier reicht die lose Form, wie bisher mit `as never` an `Link` übergeben.
 */
export type KachelZiel = { to: string; search?: unknown; params?: Record<string, string> }

/** `Link` zu einem `KachelZiel`. */
export function ZielLink({
  ziel,
  className,
  children,
  ...rest
}: {
  ziel: KachelZiel
  className?: string
  children: ReactNode
  'aria-label'?: string
  'aria-describedby'?: string
  /** Ziel des Fokus nach „Erneut versuchen“ (siehe `fokusAufUeberschrift`). */
  'data-kachel-titel'?: boolean
}) {
  return (
    <Link
      to={ziel.to as never}
      search={ziel.search as never}
      params={ziel.params as never}
      className={className}
      {...rest}
    >
      {children}
    </Link>
  )
}

/**
 * Tooltip für Details, die in der Kachel keinen Platz haben (Rechnungsnummer, Betrag, Vergleichszeitraum, Erklärung).
 * Erscheint bei Hover und Tastaturfokus; das Element bekommt den Text dann als Beschreibung. Wer Details auch ohne
 * Tooltip braucht (Screenreader ohne Fokus auf dem Element), bekommt sie zusätzlich als `sr-only`-Text im Element.
 */
export function Hinweis({ text, children }: { text?: ReactNode; children: ReactElement }) {
  if (!text) return children
  return (
    <TooltipProvider delayDuration={400}>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent className="max-w-[300px] leading-snug">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/** Klassen einer Listenzeile: feine Trennlinie, Hover-Fläche, links bündig mit dem Kartenrand. */
export const zeileKlassen =
  '-mx-2 flex items-center gap-3 rounded-md border-t border-[var(--color-linie)] px-2 text-text no-underline [border-top-left-radius:0] [border-top-right-radius:0] hover:bg-[var(--color-hover)] hover:text-text focus-visible:outline-offset-[-2px] max-lg:min-h-11'

/**
 * Eine Zeile einer Listen-Kachel: links der Name (14 px, 500), rechts ein Wert. Mit `ziel` ein Link, sonst ein
 * Block; `hinweis` erscheint als Tooltip und für Screenreader im Element.
 */
export function KachelZeile({
  ziel,
  hinweis,
  links,
  rechts,
  className,
}: {
  ziel?: KachelZiel
  hinweis?: string
  links: ReactNode
  rechts?: ReactNode
  className?: string
}) {
  const inhalt = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">{links}</span>
      {rechts}
      {hinweis && <span className="sr-only">, {hinweis}</span>}
    </>
  )
  const klassen = cn(zeileKlassen, 'py-3', className)
  return (
    <Hinweis text={hinweis}>
      {ziel ? (
        <ZielLink ziel={ziel} className={klassen}>
          {inhalt}
        </ZielLink>
      ) : (
        // Ohne Ziel kein Tabstopp: Der Tooltip erscheint beim Überfahren, Screenreader lesen den Hinweis im Element.
        <div className={klassen}>{inhalt}</div>
      )}
    </Hinweis>
  )
}

/** Name in einer Zeile: 14 px, 500, eine Zeile mit Auslassung. */
export function ZeilenName({ children }: { children: ReactNode }) {
  return <span className="truncate text-sm font-medium">{children}</span>
}

/**
 * Karte des Dashboards. Kopf: Titel (h2) – mit `ziel` selbst der Link, mit kleinem Pfeil –, optional eine
 * Unterzeile und rechts ein kurzer, farbiger `status`. Erklärungen stehen im Tooltip des Titels, nicht in der Karte.
 * Hat der Platz eine feste Höhe (12er-Raster, Editor), bleibt der Kopf stehen und der Inhalt scrollt darunter; wächst
 * der Platz mit (kompaktes Raster, mobil), scrollt nichts.
 */
export function DashboardKarte({
  titel,
  ziel,
  erklaerung,
  unterzeile,
  status,
  children,
  zentriert = false,
  ref,
}: {
  titel: string
  ziel?: KachelZiel
  /** Tooltip am Titel, z. B. was „Offen“ bedeutet. */
  erklaerung?: string
  unterzeile?: ReactNode
  status?: ReactNode
  children?: ReactNode
  /** Kopf und Inhalt mittig in der Höhe (kleine Kacheln mit nur einem Satz). */
  zentriert?: boolean
  ref?: Ref<HTMLElement>
}) {
  const titelId = useId()
  const inhalt = useRef<HTMLDivElement>(null)
  useScrollbereich(inhalt, titelId)
  return (
    <section
      ref={ref}
      aria-labelledby={titelId}
      className={cn(
        'karte flex h-full min-w-0 flex-col p-5 max-lg:px-4 max-lg:py-3.5',
        zentriert ? 'justify-center gap-1' : 'gap-3',
      )}
    >
      <div className="flex min-h-6 items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h2 id={titelId} className="m-0 text-base leading-6 font-semibold break-words text-text max-lg:text-[15px]">
            {ziel ? (
              <Hinweis text={erklaerung}>
                <ZielLink
                  ziel={ziel}
                  className="group inline-flex items-center gap-0.5 rounded text-text no-underline hover:text-akzent-text max-lg:-my-2.5 max-lg:min-h-11"
                >
                  {titel}
                  <Icon
                    name="chevron_right"
                    ausloeser="aus"
                    className="text-[18px] text-gedaempft transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-akzent-text"
                  />
                </ZielLink>
              </Hinweis>
            ) : erklaerung ? (
              <Hinweis text={erklaerung}>
                <span className="rounded">{titel}</span>
              </Hinweis>
            ) : (
              titel
            )}
          </h2>
          {/* Erklärung für Screenreader neben (nicht in) der Überschrift, damit deren Name kurz bleibt. */}
          {erklaerung && <p className="sr-only">{erklaerung}</p>}
          {unterzeile && <p className="gedaempft m-0 mt-0.5 text-[13px]">{unterzeile}</p>}
        </div>
        {status && <span className="num flex-none pt-0.5 text-[13px] font-medium">{status}</span>}
      </div>
      {/* -mx-2/px-2: Platz für die Zeilen, die bis an den Kartenrand reichen; pb-1 für Fokusrahmen am Ende. */}
      {children != null && (
        <div
          ref={inhalt}
          className={cn(
            '-mx-2 -mb-1 flex min-h-0 flex-col overflow-x-hidden overflow-y-auto px-2 pb-1 [scrollbar-width:thin]',
            !zentriert && 'flex-1',
          )}
          data-kachel-inhalt
        >
          {children}
        </div>
      )}
    </section>
  )
}

/** Status oben rechts: kurzer Text in einer Farbe, optional mit Punkt davor. */
export function KachelStatus({
  ton,
  punkt = false,
  children,
}: {
  ton: 'orange' | 'rot' | 'gruen' | 'gedaempft'
  punkt?: boolean
  children: ReactNode
}) {
  const farbe = ton === 'gedaempft' ? 'var(--color-gedaempft)' : `var(--color-${ton}-text)`
  return (
    <span className="inline-flex items-center gap-1.5" style={{ color: farbe }}>
      {punkt && <span aria-hidden className="size-[7px] flex-none rounded-full" style={{ background: farbe }} />}
      {children}
    </span>
  )
}

/** Betrag in großer Zahl und kleiner gesetztem Rest: „2.418“ + „,40 €“. Ganze Zahlen ohne Rest. */
export function teileZahl(text: string): { haupt: string; rest: string } {
  const komma = text.lastIndexOf(',')
  return komma < 0 ? { haupt: text, rest: '' } : { haupt: text.slice(0, komma), rest: text.slice(komma) }
}

/**
 * Weiche Kurve über die Werte für den Hintergrund einer Kennzahl-Kachel (viewBox 100 × 40): Linie und darunter eine
 * nach unten auslaufende Fläche. Werte gleich → flache Linie am Boden. Weniger als zwei Werte → nichts.
 */
export function kurvenPfad(werte: readonly number[]): { linie: string; flaeche: string } | null {
  if (werte.length < 2) return null
  const max = Math.max(...werte)
  const min = Math.min(...werte)
  const spanne = max - min || 1
  const p = werte.map((w, i) => [(i / (werte.length - 1)) * 100, 5 + (1 - (w - min) / spanne) * 27])
  const z = (n: number) => n.toFixed(1)
  let d = `M${z(p[0][0])},${z(p[0][1])}`
  for (let i = 1; i < p.length; i++) {
    const mitte = z((p[i - 1][0] + p[i][0]) / 2)
    d += ` C${mitte},${z(p[i - 1][1])} ${mitte},${z(p[i][1])} ${z(p[i][0])},${z(p[i][1])}`
  }
  return { linie: d, flaeche: `${d} L100,40 L0,40 Z` }
}

/** Verlaufskurve im Hintergrund einer Kennzahl-Kachel; rein dekorativ (die Zahl steht in der Kachel). */
export function Verlaufskurve({
  werte,
  farbe,
  className,
}: {
  werte: readonly number[]
  farbe: string
  className?: string
}) {
  const pfad = kurvenPfad(werte)
  if (!pfad) return null
  return (
    <span
      aria-hidden
      className={cn('pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden', className)}
      style={{ color: farbe }}
      data-verlauf
    >
      <svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full [mask-image:linear-gradient(to_bottom,#000,transparent)]"
      >
        <path d={pfad.flaeche} fill="currentColor" opacity={0.24} />
      </svg>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <path
          d={pfad.linie}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          opacity={0.6}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  )
}

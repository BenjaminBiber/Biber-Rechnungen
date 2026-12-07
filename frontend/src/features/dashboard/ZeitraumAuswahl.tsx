import { useState, type ReactNode } from 'react'
import { Icon } from '@/components/Icon'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { monatsNamen, type DashboardZeitraum } from './gemeinsam'
import { istKuenftig, schrittText, verschoben, zeitraumArten, zeitraumText, type ZeitraumWahl } from './zeitraum'

/** Wie viele Jahre die Auswahl „Jahr“ zurückreicht. */
const JAHRE = 6

/** Segment Monat | Quartal | Jahr; beim Wechsel bleibt der Abschnitt, der den gewählten Monat enthält. */
function ArtSegment({ wahl, onWahl }: { wahl: ZeitraumWahl; onWahl: (w: ZeitraumWahl) => void }) {
  return (
    <div className="segment" role="group" aria-label="Zeitraum">
      {zeitraumArten.map((z) => (
        <button
          key={z}
          type="button"
          aria-pressed={z === wahl.zeitraum}
          className="max-lg:h-10 max-lg:flex-1"
          onClick={() => onWahl({ ...wahl, zeitraum: z })}
        >
          {z}
        </button>
      ))}
    </div>
  )
}

/** Raster im Popover: Monate oder Quartale eines Jahres (mit Jahreswechsel) bzw. die letzten Jahre. */
function AbschnittRaster({
  wahl,
  heute,
  onWahl,
}: {
  wahl: ZeitraumWahl
  heute: Date
  onWahl: (w: ZeitraumWahl) => void
}) {
  const [jahr, setJahr] = useState(wahl.jahr)
  const knopf = (w: ZeitraumWahl, text: string, label: string) => {
    const gewaehlt = w.jahr === wahl.jahr && zeitraumText(w) === zeitraumText(wahl)
    return (
      <button
        key={text}
        type="button"
        aria-pressed={gewaehlt}
        aria-label={label}
        disabled={istKuenftig(w, heute)}
        onClick={() => onWahl(w)}
        className={cn(
          'h-9 rounded-md border-0 bg-transparent text-sm font-medium text-text hover:bg-[var(--color-hover)] disabled:cursor-not-allowed disabled:text-[var(--color-gedaempft)] disabled:opacity-60 disabled:hover:bg-transparent max-lg:h-11',
          gewaehlt && 'bg-[var(--color-akzent)] text-[var(--color-auf-akzent)] hover:bg-[var(--color-akzent-hover)]',
        )}
      >
        {text}
      </button>
    )
  }

  if (wahl.zeitraum === 'Jahr') {
    const jahre = Array.from({ length: JAHRE }, (_, i) => heute.getFullYear() - JAHRE + 1 + i)
    return (
      <div className="grid grid-cols-3 gap-1">
        {jahre.map((j) => knopf({ ...wahl, jahr: j }, String(j), String(j)))}
      </div>
    )
  }

  const naechstesGesperrt = jahr >= heute.getFullYear()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <button
          type="button"
          className="grid size-8 place-items-center rounded-md border-0 bg-transparent text-[var(--color-gedaempft-stark)] hover:bg-[var(--color-hover)] max-lg:size-11"
          aria-label="Vorheriges Jahr"
          onClick={() => setJahr(jahr - 1)}
        >
          <Icon name="chevron_left" ausloeser="aus" />
        </button>
        <span className="num text-sm font-semibold" aria-live="polite">
          {jahr}
        </span>
        <button
          type="button"
          className="grid size-8 place-items-center rounded-md border-0 bg-transparent text-[var(--color-gedaempft-stark)] hover:bg-[var(--color-hover)] disabled:opacity-40 max-lg:size-11"
          aria-label="Nächstes Jahr"
          disabled={naechstesGesperrt}
          onClick={() => setJahr(jahr + 1)}
        >
          <Icon name="chevron_right" ausloeser="aus" />
        </button>
      </div>
      {wahl.zeitraum === 'Monat' ? (
        <div className="grid grid-cols-3 gap-1">
          {monatsNamen.map((name, i) =>
            knopf(
              { zeitraum: 'Monat', jahr, monat: i + 1 },
              name,
              zeitraumText({ zeitraum: 'Monat', jahr, monat: i + 1 }),
            ),
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1">
          {[1, 2, 3, 4].map((q) => knopf({ zeitraum: 'Quartal', jahr, monat: q * 3 }, `Q${q}`, `Q${q} ${jahr}`))}
        </div>
      )}
    </div>
  )
}

/**
 * Zeitraumwahl im Kopf des Dashboards: am Desktop Segment Monat | Quartal | Jahr (nur mit `mitArt`), daneben
 * [‹ | Kalender „November 2026“ | ›]; mobil ein 44 px hoher Knopf mit dem Zeitraum und rechts runde Vor/Zurück-Knöpfe,
 * das Segment steht dort im Popover. Künftige Abschnitte sind gesperrt.
 */
export function ZeitraumAuswahl({
  wahl,
  heute,
  onWahl,
  mitArt = true,
  mobil = false,
}: {
  wahl: ZeitraumWahl
  heute: Date
  onWahl: (w: ZeitraumWahl) => void
  /** Segment Monat | Quartal | Jahr zeigen (nur sinnvoll, wenn eine Kachel dem Dashboard-Zeitraum folgt). */
  mitArt?: boolean
  mobil?: boolean
}) {
  const [offen, setOffen] = useState(false)
  const text = zeitraumText(wahl)
  const zurueck = verschoben(wahl, -1)
  const vor = verschoben(wahl, 1)
  const vorGesperrt = istKuenftig(vor, heute)
  const waehlen = (w: ZeitraumWahl) => {
    setOffen(false)
    onWahl(w)
  }
  const artWaehlen = (w: ZeitraumWahl) => onWahl(w)

  const popover = (ausloeser: ReactNode) => (
    <Popover open={offen} onOpenChange={setOffen}>
      <PopoverTrigger asChild>{ausloeser}</PopoverTrigger>
      <PopoverContent align={mobil ? 'start' : 'center'} className="flex w-[264px] flex-col gap-3 p-3">
        {mobil && mitArt && <ArtSegment wahl={wahl} onWahl={artWaehlen} />}
        <AbschnittRaster key={`${wahl.zeitraum}-${wahl.jahr}`} wahl={wahl} heute={heute} onWahl={waehlen} />
      </PopoverContent>
    </Popover>
  )
  const ansage = (
    <span className="sr-only" role="status">
      {text}
    </span>
  )

  if (mobil)
    return (
      <div className="flex items-center gap-1">
        {popover(
          <button
            type="button"
            aria-label={`Zeitraum wählen: ${text}`}
            className="flex h-11 items-center gap-2 rounded-[10px] border border-[var(--color-eingabe-rand)] bg-[var(--color-karte)] pr-2.5 pl-3 text-[15px] font-medium text-text"
          >
            <Icon name="calendar_month" ausloeser="aus" className="text-[var(--color-gedaempft-stark)]" />
            {text}
            <Icon name="expand_more" ausloeser="aus" className="text-[var(--color-gedaempft)]" />
          </button>,
        )}
        <span className="flex-1" />
        <SchrittKnopf richtung="zurueck" zeitraum={wahl.zeitraum} onClick={() => onWahl(zurueck)} mobil />
        <SchrittKnopf
          richtung="vor"
          zeitraum={wahl.zeitraum}
          gesperrt={vorGesperrt}
          onClick={() => onWahl(vor)}
          mobil
        />
        {ansage}
      </div>
    )

  return (
    <>
      {mitArt && <ArtSegment wahl={wahl} onWahl={artWaehlen} />}
      <div
        role="group"
        aria-label={`${wahl.zeitraum} wählen`}
        className="inline-flex h-9 items-stretch overflow-hidden rounded-[var(--radius-button)] border border-[var(--color-eingabe-rand)] bg-[var(--color-karte)]"
      >
        <SchrittKnopf richtung="zurueck" zeitraum={wahl.zeitraum} onClick={() => onWahl(zurueck)} />
        {popover(
          <button
            type="button"
            aria-label={`Zeitraum wählen: ${text}`}
            className="flex items-center gap-2 border-0 border-x border-solid border-[var(--color-linie)] bg-transparent px-3 text-sm font-medium whitespace-nowrap text-text hover:bg-[var(--color-hover)]"
          >
            <Icon name="calendar_month" ausloeser="aus" className="text-[var(--color-gedaempft-stark)]" />
            {text}
          </button>,
        )}
        <SchrittKnopf richtung="vor" zeitraum={wahl.zeitraum} gesperrt={vorGesperrt} onClick={() => onWahl(vor)} />
      </div>
      {ansage}
    </>
  )
}

function SchrittKnopf({
  richtung,
  zeitraum,
  gesperrt = false,
  onClick,
  mobil = false,
}: {
  richtung: 'vor' | 'zurueck'
  zeitraum: DashboardZeitraum
  gesperrt?: boolean
  onClick: () => void
  mobil?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={schrittText(zeitraum, richtung)}
      disabled={gesperrt}
      onClick={onClick}
      className={cn(
        'grid place-items-center border-0 bg-transparent p-0 text-[var(--color-gedaempft-stark)] hover:bg-[var(--color-hover)] disabled:cursor-not-allowed disabled:text-[var(--color-schalter-aus)] disabled:hover:bg-transparent',
        mobil ? 'size-11 rounded-full text-text [&_.material-symbols-outlined]:text-2xl' : 'w-8',
      )}
    >
      <Icon name={richtung === 'vor' ? 'chevron_right' : 'chevron_left'} ausloeser="aus" />
    </button>
  )
}

import type { DiVerbrauch } from '@/api/typen'
import { formatZahl } from '@/lib/format'
import { DashboardKarte, monatsIndex, monatsNamenLang } from './gemeinsam'

/** Ab diesem Anteil wird der Ring orange; bei 100 % rot (die Warteschlange pausiert). */
const WARNUNG_AB_PROZENT = 80
const RADIUS = 48
const UMFANG = 2 * Math.PI * RADIUS

function ringFarbe(prozent: number): string {
  if (prozent >= 100) return 'var(--color-gefahr)'
  return prozent >= WARNUNG_AB_PROZENT ? 'var(--color-diagramm-3)' : 'var(--color-akzent)'
}

/**
 * „Document Intelligence“: Ring mit dem Anteil der verbrauchten Seiten am Monatslimit, darunter Seiten und Monat. Die
 * Warteschlange erscheint nur, wenn sie pausiert oder etwas wartet.
 */
export function DiVerbrauchKarte({
  titel = 'Document Intelligence',
  verbrauch,
}: {
  titel?: string
  verbrauch: DiVerbrauch
}) {
  const monat = monatsNamenLang[monatsIndex(verbrauch.monat)]
  const anteil = Math.min(100, Math.max(0, verbrauch.prozent))
  const warteschlange = verbrauch.pausiert || verbrauch.wartend > 0
  return (
    <DashboardKarte
      titel={titel}
      ziel={{ to: '/einstellungen/document-intelligence' }}
      erklaerung="Seiten, die Azure Document Intelligence in diesem Monat ausgelesen hat, gegen das Limit."
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-2.5">
        <div
          className="grid place-items-center"
          role="meter"
          aria-label="Verbrauch Document Intelligence"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={anteil}
          aria-valuetext={`${verbrauch.prozent} Prozent`}
        >
          <svg viewBox="0 0 112 112" aria-hidden className="size-[112px] [grid-area:1/1]">
            <circle cx="56" cy="56" r={RADIUS} fill="none" stroke="var(--color-linie)" strokeWidth={8} />
            <circle
              cx="56"
              cy="56"
              r={RADIUS}
              fill="none"
              stroke={ringFarbe(verbrauch.prozent)}
              strokeWidth={8}
              strokeLinecap={anteil > 0 ? 'round' : 'butt'}
              strokeDasharray={`${((anteil / 100) * UMFANG).toFixed(1)} ${UMFANG.toFixed(1)}`}
              transform="rotate(-90 56 56)"
            />
          </svg>
          <span className="num text-2xl font-semibold tracking-[-0.01em] [grid-area:1/1]">{verbrauch.prozent} %</span>
        </div>
        <div className="text-center">
          <div className="num font-medium">
            {formatZahl(verbrauch.seiten, 0)} von {formatZahl(verbrauch.limit, 0)} Seiten
          </div>
          <div className="gedaempft text-[13px]">im {monat}</div>
          {warteschlange && (
            <div
              className="num mt-1 text-[13px]"
              style={{ color: verbrauch.pausiert ? 'var(--color-rot-text)' : 'var(--color-gedaempft-stark)' }}
            >
              {verbrauch.pausiert ? 'Warteschlange pausiert · ' : ''}
              {verbrauch.wartend} wartend
            </div>
          )}
        </div>
      </div>
    </DashboardKarte>
  )
}

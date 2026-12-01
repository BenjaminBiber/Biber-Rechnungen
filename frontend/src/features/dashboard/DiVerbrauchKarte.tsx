import { Link } from '@tanstack/react-router'
import type { DiVerbrauch } from '@/api/typen'
import { formatZahl } from '@/lib/format'
import { DashboardKarte, monatsIndex, monatsNamenLang } from './gemeinsam'

/** Ab diesem Anteil wird der Balken orange; bei 100 % rot (die Warteschlange pausiert). */
const WARNUNG_AB_PROZENT = 80

function balkenFarbe(prozent: number): string {
  if (prozent >= 100) return 'var(--color-gefahr)'
  return prozent >= WARNUNG_AB_PROZENT ? 'var(--color-orange-text)' : 'var(--color-akzent)'
}

/** „Document Intelligence“: verbrauchte Seiten des Monats gegen das Limit und Stand der Warteschlange. */
export function DiVerbrauchKarte({
  titel = 'Document Intelligence',
  verbrauch,
}: {
  titel?: string
  verbrauch: DiVerbrauch
}) {
  const monat = `${monatsNamenLang[monatsIndex(verbrauch.monat)]} ${verbrauch.monat.slice(0, 4)}`
  const anteil = Math.min(100, verbrauch.prozent)
  return (
    <DashboardKarte titel={titel} zusatz={<Link to="/einstellungen/document-intelligence">Einstellungen</Link>}>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span>{monat}</span>
        <span className="num">
          {formatZahl(verbrauch.seiten, 0)} / {formatZahl(verbrauch.limit, 0)} Seiten · {verbrauch.prozent} %
        </span>
      </div>
      <div
        className="h-2.5 rounded-[5px] bg-[var(--color-linie)]"
        role="meter"
        aria-label="Verbrauch Document Intelligence"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={anteil}
      >
        <span
          className="block h-2.5 rounded-[5px]"
          style={{ width: `${anteil}%`, background: balkenFarbe(verbrauch.prozent) }}
        />
      </div>
      <span
        className="text-[13px]"
        style={{ color: verbrauch.pausiert ? 'var(--color-rot-text)' : 'var(--color-gedaempft-stark)' }}
      >
        {verbrauch.pausiert ? 'Warteschlange pausiert' : 'Warteschlange aktiv'} · {verbrauch.wartend} wartend
      </span>
    </DashboardKarte>
  )
}

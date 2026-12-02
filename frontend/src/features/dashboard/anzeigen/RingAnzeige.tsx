import { Link } from '@tanstack/react-router'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import type { AuswertungKennzahl } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { formatWert } from '../texte'
import { SrTabelle } from './SrTabelle'
import { TabelleAnzeige } from './TabelleAnzeige'
import { TooltipKarte } from './TooltipKarte'
import { buendeln, WEITERE, type AnzeigeProps } from './typen'
import { useZeileOeffnen, useZeilenSuche } from './useZeileOeffnen'

/** Ein Segment des Rings: eine Zeile oder „Weitere“ (dann ohne Zeilenindex und ohne Link). */
type Segment = { schluessel: string; name: string; wert: number; farbe: string; index: number | null }

function RingTooltip({
  active,
  payload,
  kennzahl,
}: {
  active?: boolean
  payload?: Array<{ payload: Segment }>
  kennzahl: AuswertungKennzahl
}) {
  if (!active || !payload?.length) return null
  const segment = payload[0].payload
  return <TooltipKarte titel={`${segment.name}: ${formatWert(kennzahl, segment.wert)}`} />
}

/**
 * Anteile als Ring; die Legende daneben nennt jeden Wert und führt in die Belegliste. Mehr als 8 Zeilen fasst
 * „Weitere“ zusammen (wie die Unterteilungen), damit die Farben eindeutig bleiben. Negative Werte (Gutschriften)
 * lassen sich nicht als Anteil zeichnen: dann ein Hinweis und die Tabelle.
 */
export function RingAnzeige(props: AnzeigeProps) {
  const { ergebnis } = props
  if (ergebnis.zeilen.some((z) => z.wert < 0))
    return (
      <>
        <p className="gedaempft m-0 flex items-center gap-1.5 text-xs">
          <Icon name="info" />
          Ring nicht möglich: negative Werte
        </p>
        <TabelleAnzeige {...props} />
      </>
    )
  return <Ring {...props} />
}

function Ring(props: AnzeigeProps) {
  const { kachel, ergebnis } = props
  const { oeffnen, klickbar } = useZeileOeffnen(props)
  const { fuerZeile } = useZeilenSuche(props)
  const reihen = buendeln(ergebnis.zeilen.map((z) => ({ ...z, gewicht: z.wert })))
  const behalten = new Set(reihen.map((r) => r.schluessel))
  const weitere = ergebnis.zeilen.filter((z) => !behalten.has(z.schluessel)).reduce((s, z) => s + z.wert, 0)
  const segmente: Segment[] = reihen.map((r) => {
    const index = ergebnis.zeilen.findIndex((z) => z.schluessel === r.schluessel)
    return {
      schluessel: r.schluessel,
      name: r.bezeichnung,
      farbe: r.farbe,
      wert: r.schluessel === WEITERE && index < 0 ? weitere : ergebnis.zeilen[index].wert,
      index: index < 0 ? null : index,
    }
  })
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-wrap items-center gap-4">
      <div className="h-[160px] min-w-[140px] flex-1" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" debounce={120}>
          <PieChart accessibilityLayer={false}>
            <Pie
              data={segmente}
              dataKey="wert"
              nameKey="name"
              innerRadius="58%"
              outerRadius="92%"
              isAnimationActive={false}
              onClick={(_, i) => oeffnen(segmente[i]?.index)}
            >
              {segmente.map((s) => (
                <Cell
                  key={s.schluessel}
                  fill={s.farbe}
                  stroke="var(--color-karte)"
                  style={{ cursor: s.index != null && klickbar(s.index) ? 'pointer' : 'default' }}
                />
              ))}
            </Pie>
            <Tooltip content={<RingTooltip kennzahl={kachel.kennzahl} />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="m-0 flex min-w-[160px] flex-1 list-none flex-col gap-1 p-0 text-sm">
        {segmente.map((s) => {
          const suche = s.index == null ? null : fuerZeile(ergebnis.zeilen[s.index])
          const inhalt = (
            <>
              <span className="inline-block size-2.5 shrink-0 rounded-sm" style={{ background: s.farbe }} />
              <span className="min-w-0 flex-1 truncate" title={s.name}>
                {s.name}
              </span>
              <span className="num">{formatWert(kachel.kennzahl, s.wert)}</span>
            </>
          )
          return (
            <li key={s.schluessel}>
              {suche ? (
                <Link
                  to="/belege"
                  search={suche as never}
                  className="flex items-center gap-2 text-text no-underline hover:text-text"
                >
                  {inhalt}
                </Link>
              ) : (
                <span className="flex items-center gap-2">{inhalt}</span>
              )}
            </li>
          )
        })}
      </ul>
      <SrTabelle {...props} />
    </div>
  )
}

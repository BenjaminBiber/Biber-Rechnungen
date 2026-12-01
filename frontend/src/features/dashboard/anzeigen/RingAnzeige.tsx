import { Link } from '@tanstack/react-router'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { zeilenSuche } from '../links'
import { diagrammFarbe, formatWert } from '../texte'
import { SrTabelle } from './SrTabelle'
import type { AnzeigeProps } from './typen'
import { useZeileOeffnen } from './useZeileOeffnen'

/** Anteile als Ring; die Legende daneben nennt jeden Wert und führt in die Belegliste. */
export function RingAnzeige(props: AnzeigeProps) {
  const { kachel, ergebnis } = props
  const oeffnen = useZeileOeffnen(props)
  const segmente = ergebnis.zeilen.map((z, i) => ({
    name: z.bezeichnung,
    wert: Math.abs(z.wert),
    farbe: z.farbe ?? diagrammFarbe(i),
  }))
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-wrap items-center gap-4">
      <div className="h-[160px] min-w-[140px] flex-1 cursor-pointer" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" debounce={120}>
          <PieChart>
            <Pie
              data={segmente}
              dataKey="wert"
              nameKey="name"
              innerRadius="58%"
              outerRadius="92%"
              isAnimationActive={false}
              onClick={(_, index) => oeffnen(index)}
            >
              {segmente.map((s) => (
                <Cell key={s.name} fill={s.farbe} stroke="var(--color-karte)" />
              ))}
            </Pie>
            <Tooltip formatter={(v: unknown) => formatWert(kachel.kennzahl, Number(v))} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="m-0 flex min-w-[160px] flex-1 list-none flex-col gap-1 p-0 text-sm">
        {ergebnis.zeilen.map((z, i) => {
          const suche = zeilenSuche(kachel, ergebnis.zeitraum, z)
          const inhalt = (
            <>
              <span className="inline-block size-2.5 shrink-0 rounded-sm" style={{ background: segmente[i].farbe }} />
              <span className="min-w-0 flex-1 truncate">{z.bezeichnung}</span>
              <span className="num">{formatWert(kachel.kennzahl, z.wert)}</span>
            </>
          )
          return (
            <li key={z.schluessel}>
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

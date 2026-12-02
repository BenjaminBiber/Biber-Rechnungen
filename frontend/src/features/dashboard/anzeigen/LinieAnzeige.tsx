import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AuswertungKennzahl } from '@/api/typen'
import { formatZahl } from '@/lib/format'
import { formatWert } from '../texte'
import { SrTabelle } from './SrTabelle'
import { TooltipKarte } from './TooltipKarte'
import { achsenText, type AnzeigeProps } from './typen'
import { aktiverIndex, useZeileOeffnen } from './useZeileOeffnen'

type Punkt = { name: string; wert: number; vorjahr: number | null | undefined }

function LinieTooltip({
  active,
  payload,
  kennzahl,
}: {
  active?: boolean
  payload?: Array<{ payload: Punkt }>
  kennzahl: AuswertungKennzahl
}) {
  if (!active || !payload?.length) return null
  const punkt = payload[0].payload
  return (
    <TooltipKarte titel={`${punkt.name}: ${formatWert(kennzahl, punkt.wert)}`}>
      {punkt.vorjahr != null && <div className="gedaempft">Vorjahr: {formatWert(kennzahl, punkt.vorjahr)}</div>}
    </TooltipKarte>
  )
}

/** Verlauf über die Zeitachse; mit Vorjahresvergleich als gestrichelte zweite Linie. */
export function LinieAnzeige(props: AnzeigeProps) {
  const { kachel, ergebnis } = props
  const { oeffnen, ueber, zeiger } = useZeileOeffnen(props)
  const mitVorjahr = ergebnis.zeilen.some((z) => z.vorjahr != null)
  const punkte: Punkt[] = ergebnis.zeilen.map((z) => ({
    name: achsenText(kachel, z, ergebnis.zeilen),
    wert: z.wert,
    vorjahr: z.vorjahr,
  }))
  return (
    <>
      <div className={`min-h-[160px] min-w-0 flex-1 ${zeiger ? 'cursor-pointer' : ''}`} aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" debounce={120}>
          <LineChart
            data={punkte}
            accessibilityLayer={false}
            margin={{ top: 12, right: 8, bottom: 0, left: 0 }}
            onClick={(zustand) => oeffnen(aktiverIndex(zustand))}
            onMouseMove={(zustand) => ueber(aktiverIndex(zustand))}
            onMouseLeave={() => ueber(null)}
          >
            <CartesianGrid vertical={false} stroke="var(--color-linie)" />
            <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: 'var(--color-schalter-aus)' }} fontSize={11} />
            <YAxis
              tickFormatter={(v: number) => formatZahl(v, 0)}
              allowDecimals={kachel.kennzahl !== 'Anzahl'}
              tickLine={false}
              axisLine={false}
              fontSize={11}
              width={48}
            />
            <Tooltip content={<LinieTooltip kennzahl={kachel.kennzahl} />} />
            {mitVorjahr && (
              <Line
                dataKey="vorjahr"
                name="Vorjahr"
                stroke="var(--color-schalter-aus)"
                strokeDasharray="4 4"
                dot={false}
                isAnimationActive={false}
              />
            )}
            <Line dataKey="wert" name={ergebnis.zeitraum.bezeichnung} stroke="var(--color-akzent)" strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <SrTabelle {...props} />
    </>
  )
}

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatZahl } from '@/lib/format'
import { formatWert } from '../texte'
import { SrTabelle } from './SrTabelle'
import { achsenText, type AnzeigeProps } from './typen'
import { useZeileOeffnen } from './useZeileOeffnen'

/** Verlauf über die Zeitachse; mit Vorjahresvergleich als gestrichelte zweite Linie. */
export function LinieAnzeige(props: AnzeigeProps) {
  const { kachel, ergebnis } = props
  const oeffnen = useZeileOeffnen(props)
  const mitVorjahr = ergebnis.zeilen.some((z) => z.vorjahr != null)
  const punkte = ergebnis.zeilen.map((z) => ({ name: achsenText(kachel, z), wert: z.wert, vorjahr: z.vorjahr }))
  return (
    <>
      <div className="min-h-[160px] min-w-0 flex-1 cursor-pointer" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" debounce={120}>
          <LineChart
            data={punkte}
            margin={{ top: 12, right: 8, bottom: 0, left: 0 }}
            onClick={(zustand) => oeffnen(zustand?.activeIndex)}
          >
            <CartesianGrid vertical={false} stroke="var(--color-linie)" />
            <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: 'var(--color-schalter-aus)' }} fontSize={11} />
            <YAxis
              tickFormatter={(v: number) => formatZahl(v, 0)}
              tickLine={false}
              axisLine={false}
              fontSize={11}
              width={48}
            />
            <Tooltip formatter={(v: unknown) => formatWert(kachel.kennzahl, Number(v))} />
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

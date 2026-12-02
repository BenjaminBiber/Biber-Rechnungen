import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AuswertungKennzahl } from '@/api/typen'
import { formatZahl } from '@/lib/format'
import { useIstMobil } from '@/lib/useIstMobil'
import { formatWert } from '../texte'
import { SrTabelle } from './SrTabelle'
import { TooltipKarte } from './TooltipKarte'
import { achsenText, reihenAus, teilWerte, type AnzeigeProps, type Reihe } from './typen'
import { useZeileOeffnen } from './useZeileOeffnen'

type Punkt = Record<string, number | string> & { name: string; summe: number; vorjahr: number }

function BalkenTooltip({
  active,
  payload,
  reihen,
  kennzahl,
  mitVorjahr,
}: {
  active?: boolean
  payload?: Array<{ payload: Punkt }>
  reihen: Reihe[]
  kennzahl: AuswertungKennzahl
  mitVorjahr: boolean
}) {
  if (!active || !payload?.length) return null
  const punkt = payload[0].payload
  return (
    <TooltipKarte titel={`${punkt.name}: ${formatWert(kennzahl, punkt.summe)}`}>
      {reihen
        .filter((r) => Number(punkt[r.schluessel] ?? 0) !== 0)
        .map((r) => (
          <div key={r.schluessel} className="flex items-center gap-2">
            <span className="inline-block size-2.5 rounded-sm" style={{ background: r.farbe }} />
            <span className="flex-1">{r.bezeichnung}</span>
            <span className="num">{formatWert(kennzahl, Number(punkt[r.schluessel]))}</span>
          </div>
        ))}
      {mitVorjahr && <div className="gedaempft mt-1">Vorjahr: {formatWert(kennzahl, punkt.vorjahr)}</div>}
    </TooltipKarte>
  )
}

/** Balken je Zeile; mit Unterteilung gestapelt. Das Vorjahr steht im Tooltip und in der Screenreader-Tabelle. */
export function BalkenAnzeige(props: AnzeigeProps) {
  const { kachel, ergebnis } = props
  const { oeffnen, klickbar } = useZeileOeffnen(props)
  const istMobil = useIstMobil()
  const reihen = reihenAus(ergebnis.zeilen)
  const mitVorjahr = ergebnis.zeilen.some((z) => z.vorjahr != null)
  const punkte: Punkt[] = ergebnis.zeilen.map((z) => {
    const punkt: Punkt = { name: achsenText(kachel, z, ergebnis.zeilen), summe: z.wert, vorjahr: z.vorjahr ?? 0 }
    for (const [schluessel, wert] of teilWerte(z, reihen)) punkt[schluessel] = wert
    return punkt
  })
  const stapel =
    reihen.length > 0 ? reihen : [{ schluessel: 'summe', bezeichnung: 'Summe', farbe: 'var(--color-akzent)' }]

  return (
    <>
      {/* Für Tastatur und Screenreader zählt die Tabelle darunter; das Diagramm selbst ist nur fürs Auge. */}
      {/* Geklickt wird der Balken selbst: Er kennt seinen Index, auch bei einem Tipp ohne vorheriges Überfahren. */}
      <div className="min-h-[160px] min-w-0 flex-1" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" debounce={120}>
          <BarChart data={punkte} accessibilityLayer={false} margin={{ top: 18, right: 0, bottom: 0, left: 0 }}>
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
            <Tooltip
              content={<BalkenTooltip reihen={reihen} kennzahl={kachel.kennzahl} mitVorjahr={mitVorjahr} />}
              cursor={{ fill: 'var(--color-hover)' }}
            />
            {stapel.map((r, i) => (
              <Bar
                key={r.schluessel}
                dataKey={r.schluessel}
                name={r.bezeichnung}
                stackId="wert"
                fill={r.farbe}
                maxBarSize={56}
                onClick={(_, index) => oeffnen(index)}
              >
                {punkte.map((p, index) => (
                  <Cell key={`${p.name}-${index}`} cursor={klickbar(index) ? 'pointer' : 'default'} />
                ))}
                {/* Auf schmalen Bildschirmen überlappen die Summen über den Balken; dort reicht der Tooltip. */}
                {i === stapel.length - 1 && !istMobil && (
                  <LabelList
                    dataKey="summe"
                    position="top"
                    fontSize={11}
                    fill="var(--color-gedaempft-stark)"
                    formatter={(v: unknown) => (Number(v) !== 0 ? formatZahl(Number(v), 0) : '')}
                  />
                )}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {reihen.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-[var(--color-gedaempft-stark)]">
          {reihen.map((r) => (
            <li key={r.schluessel} className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm" style={{ background: r.farbe }} />
              {r.bezeichnung}
            </li>
          ))}
        </ul>
      )}
      <SrTabelle {...props} />
    </>
  )
}

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
} from 'recharts'
import type { AuswertungKennzahl } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { formatProzent } from '@/lib/format'
import { useIstMobil } from '@/lib/useIstMobil'
import { teileZahl } from '../gemeinsam'
import { formatWert } from '../texte'
import { vergleichTon } from './ZahlAnzeige'
import { ACHSE_BREITE, ANIMATION_MS, achsenWert, runderAchse, useErsteAnimation } from './diagramm'
import { SrTabelle } from './SrTabelle'
import { TooltipKarte } from './TooltipKarte'
import { achsenText, reihenAus, teilWerte, type AnzeigeProps, type Reihe } from './typen'
import { useZeileOeffnen } from './useZeileOeffnen'

type Punkt = Record<string, number | string> & { name: string; summe: number; vorjahr: number }

/** Abstand zwischen gestapelten Segmenten: ein Rand in Kartenfarbe (2 px) statt einer Lücke im Datenmodell. */
const SEGMENT_RAND = 2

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

/** Ist `schluessel` das oberste Segment mit Wert in diesem Balken? Nur das bekommt die runden Ecken. */
function istOberstes(punkt: Punkt, stapel: readonly Reihe[], index: number): boolean {
  return stapel.slice(index + 1).every((r) => Number(punkt[r.schluessel] ?? 0) === 0)
}

/**
 * Balken je Zeile; mit Unterteilung gestapelt (Segmente durch 2 px in Kartenfarbe getrennt, oben 4 px gerundet).
 * Keine Summen über den Balken: Summe und Vorjahr stehen im Tooltip und in der Screenreader-Tabelle. Auf dem Handy
 * ohne Unterteilung: oben die Summe mit Vorjahresvergleich, die Balken einfarbig, der letzte Monat mit Werten im
 * Akzent, als Achse nur Anfangsbuchstaben.
 */
export function BalkenAnzeige(props: AnzeigeProps) {
  const { titel, kachel, ergebnis } = props
  const { oeffnen, klickbar } = useZeileOeffnen(props)
  const istMobil = useIstMobil()
  const animieren = useErsteAnimation(`balken:${titel}`)
  const reihen = reihenAus(ergebnis.zeilen)
  const mitVorjahr = ergebnis.zeilen.some((z) => z.vorjahr != null)
  const kompakt = istMobil && reihen.length === 0
  const punkte: Punkt[] = ergebnis.zeilen.map((z) => {
    const name = achsenText(kachel, z, ergebnis.zeilen)
    const punkt: Punkt = { name, summe: z.wert, vorjahr: z.vorjahr ?? 0 }
    for (const [schluessel, wert] of teilWerte(z, reihen)) punkt[schluessel] = wert
    return punkt
  })
  const stapel: Reihe[] =
    reihen.length > 0 ? reihen : [{ schluessel: 'summe', bezeichnung: 'Summe', farbe: 'var(--color-akzent)' }]
  const letzterMitWert = punkte.findLastIndex((p) => p.summe !== 0)
  const format = achsenWert(kachel.kennzahl)
  const achse = runderAchse(
    punkte.map((p) => p.summe),
    kachel.kennzahl === 'Anzahl',
  )

  return (
    <>
      {kompakt && <KompakteSumme {...props} />}
      {/* Für Tastatur und Screenreader zählt die Tabelle darunter; das Diagramm selbst ist nur fürs Auge. */}
      {/* Geklickt wird der Balken selbst: Er kennt seinen Index, auch bei einem Tipp ohne vorheriges Überfahren. */}
      <div className={`${kompakt ? 'min-h-[120px]' : 'min-h-[160px]'} min-w-0 flex-1`} aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" debounce={120}>
          <BarChart
            data={punkte}
            accessibilityLayer={false}
            margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
            barCategoryGap={kompakt ? '16%' : '28%'}
          >
            {!kompakt && <CartesianGrid vertical={false} stroke="var(--color-linie)" />}
            <XAxis
              dataKey="name"
              tickLine={false}
              axisLine={kompakt ? false : { stroke: 'var(--color-linie)' }}
              fontSize={11}
              interval={0}
              tickFormatter={kompakt ? (n: string) => n.charAt(0) : undefined}
              tick={
                kompakt
                  ? (roh: unknown) => {
                      const t = roh as { x: number; y: number; index: number; payload: { value: string } }
                      return (
                        <text
                          x={t.x}
                          y={t.y + 12}
                          textAnchor="middle"
                          fontSize={11}
                          fontWeight={t.index === letzterMitWert ? 600 : 400}
                          fill={t.index === letzterMitWert ? 'var(--color-akzent-text)' : 'var(--color-gedaempft)'}
                        >
                          {t.payload.value.charAt(0)}
                        </text>
                      )
                    }
                  : { fill: 'var(--color-gedaempft)' }
              }
            />
            {!kompakt && (
              <YAxis
                tickFormatter={format}
                allowDecimals={false}
                domain={achse?.domain}
                ticks={achse?.ticks}
                tickLine={false}
                axisLine={false}
                fontSize={11}
                tick={{ fill: 'var(--color-gedaempft)' }}
                width={ACHSE_BREITE}
              />
            )}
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
                maxBarSize={kompakt ? 26 : 40}
                stroke={reihen.length > 0 ? 'var(--color-karte)' : undefined}
                strokeWidth={reihen.length > 0 ? SEGMENT_RAND : 0}
                isAnimationActive={animieren}
                animationDuration={ANIMATION_MS}
                onClick={(_, index) => oeffnen(index)}
                shape={(form: BarShapeProps) => (
                  <Rectangle {...form} radius={istOberstes(form.payload as Punkt, stapel, i) ? [4, 4, 0, 0] : 0} />
                )}
              >
                {punkte.map((p, index) => (
                  <Cell
                    key={`${p.name}-${index}`}
                    cursor={klickbar(index) ? 'pointer' : 'default'}
                    fill={
                      kompakt
                        ? index === letzterMitWert
                          ? 'var(--color-akzent)'
                          : 'color-mix(in srgb, var(--color-akzent) 35%, var(--color-karte))'
                        : r.farbe
                    }
                  />
                ))}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {reihen.length > 0 && (
        // Bündig unter der Zeichenfläche, nicht unter der Achse.
        <ul
          className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-[var(--color-gedaempft-stark)]"
          style={{ paddingLeft: istMobil ? 0 : ACHSE_BREITE }}
        >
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

/** Handy: Summe des Zeitraums groß, daneben die Veränderung zum Vorjahr (nur fürs Auge; die Tabelle nennt alles). */
function KompakteSumme({ kachel, ergebnis }: AnzeigeProps) {
  const { haupt, rest } = teileZahl(formatWert(kachel.kennzahl, ergebnis.summe))
  const aenderung = ergebnis.zeitraum.vergleichsbezeichnung ? ergebnis.aenderungProzent : null
  const ton = aenderung != null ? vergleichTon(kachel, aenderung) : 'neutral'
  const farbe =
    ton === 'gut'
      ? 'var(--color-gruen-text)'
      : ton === 'schlecht'
        ? 'var(--color-orange-text)'
        : 'var(--color-gedaempft-stark)'
  return (
    <div className="num flex items-baseline gap-2" aria-hidden="true">
      <span className="text-[22px] leading-tight font-semibold tracking-[-0.01em]">
        {haupt}
        <span className="text-sm font-medium text-[var(--color-gedaempft-stark)]">{rest}</span>
      </span>
      {aenderung != null && (
        <span className="inline-flex items-center gap-0.5 text-xs font-medium" style={{ color: farbe }}>
          <Icon name={aenderung >= 0 ? 'trending_up' : 'trending_down'} ausloeser="aus" className="text-[14px]" />
          {formatProzent(Math.abs(aenderung) / 100)}
        </span>
      )}
      {aenderung != null && <span className="text-xs text-[var(--color-gedaempft)]">ggü. Vorjahr</span>}
    </div>
  )
}

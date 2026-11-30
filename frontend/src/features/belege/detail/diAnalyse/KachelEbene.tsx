import { deckkraft, type Kachel } from './kacheln'

/** Punkte im Raum 0..1 als SVG-`points`. */
function punkte(kachel: Kachel): string {
  return kachel.punkte.map((p) => `${p.x},${p.y}`).join(' ')
}

/** Randstärke in px (`vector-effect: non-scaling-stroke`): Zellen als feines Raster, die Auswahl kräftig. */
function strich(kachel: Kachel): number {
  if (kachel.gewaehlt) return 2.5
  return kachel.art === 'zelle' ? 0.5 : 1.5
}

/** Schlüssel der Kachel unter dem Ereignis (Delegation über `data-kachel`); `null` neben den Kacheln. */
function kachelVon(ziel: EventTarget): string | null {
  return ziel instanceof Element ? (ziel.closest('[data-kachel]')?.getAttribute('data-kachel') ?? null) : null
}

/**
 * Kacheln über dem Blatt: eine SVG-Ebene im Raum 0..1, die sich mit `preserveAspectRatio="none"` auf die Seite
 * streckt. Nur für die Maus (`aria-hidden`); Tastatur und Screenreader wählen über die Liste.
 * Die gewählten Kacheln bekommen obenauf einen zweiten Umriss ohne Mausereignisse: Die Auswahl bleibt sichtbar,
 * auch wenn Unterfelder oder Zellen über ihr liegen, und diese bleiben klickbar.
 */
export function KachelEbene({
  kacheln,
  ueber,
  onWaehlen,
  onUeber,
}: {
  kacheln: Kachel[]
  ueber: string | null
  onWaehlen: (schluessel: string) => void
  onUeber: (schluessel: string | null) => void
}) {
  return (
    <svg
      data-testid="kachel-ebene"
      aria-hidden
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
      onClick={(e) => {
        const schluessel = kachelVon(e.target)
        if (schluessel) onWaehlen(schluessel)
      }}
      onMouseOver={(e) => onUeber(kachelVon(e.target))}
      onMouseLeave={() => onUeber(null)}
    >
      {kacheln.map((kachel, i) => (
        <polygon
          // Ein Feld kann mehrere Bereiche auf derselben Seite haben.
          key={`${kachel.schluessel}#${i}`}
          data-kachel={kachel.schluessel}
          data-gewaehlt={kachel.gewaehlt || undefined}
          data-ueber={kachel.schluessel === ueber || undefined}
          points={punkte(kachel)}
          fill={`var(--color-${kachel.farbe}-text)`}
          fillOpacity={deckkraft(kachel, kachel.schluessel === ueber)}
          stroke={`var(--color-${kachel.farbe}-text)`}
          strokeWidth={strich(kachel)}
          vectorEffect="non-scaling-stroke"
          className="cursor-pointer"
        />
      ))}
      <g pointerEvents="none">
        {kacheln
          .filter((kachel) => kachel.gewaehlt)
          .map((kachel, i) => (
            <polygon
              key={`${kachel.schluessel}#${i}`}
              data-umriss={kachel.schluessel}
              points={punkte(kachel)}
              fill="none"
              stroke={`var(--color-${kachel.farbe}-text)`}
              strokeWidth={2.5}
              vectorEffect="non-scaling-stroke"
            />
          ))}
      </g>
    </svg>
  )
}

import { Icon } from '@/components/Icon'
import { knopf, ZOOM_MAX, ZOOM_MIN, ZOOM_SCHRITT, zoomBegrenzen } from './anzeigebereich'

/** Verkleinern, Zoomstufe, Vergrößern und Drehen – im Panel „Original“ und in der Großansicht. */
export function ZoomUndDrehen({
  zoom,
  onZoom,
  onDrehen,
}: {
  zoom: number
  onZoom: (zoom: number) => void
  onDrehen: () => void
}) {
  return (
    <>
      <button
        type="button"
        className={knopf}
        aria-label="Verkleinern"
        disabled={zoom <= ZOOM_MIN}
        onClick={() => onZoom(zoomBegrenzen(zoom - ZOOM_SCHRITT))}
      >
        <Icon name="zoom_out" />
      </button>
      <span className="min-w-[44px] text-center tabular-nums" aria-label="Zoom">
        {Math.round(zoom)} %
      </span>
      <button
        type="button"
        className={knopf}
        aria-label="Vergrößern"
        disabled={zoom >= ZOOM_MAX}
        onClick={() => onZoom(zoomBegrenzen(zoom + ZOOM_SCHRITT))}
      >
        <Icon name="zoom_in" />
      </button>
      <button type="button" className={knopf} aria-label="Drehen" onClick={onDrehen}>
        <Icon name="rotate_right" />
      </button>
    </>
  )
}

/** „Seite x / y“ mit Blättern, die Knöpfe nur bei mehr als einer Seite. */
export function Seitenwahl({
  seite,
  seiten,
  onSeite,
}: {
  seite: number
  seiten: number
  onSeite: (seite: number) => void
}) {
  return (
    <div className="flex items-center gap-1">
      {seiten > 1 && (
        <button
          type="button"
          className={knopf}
          aria-label="Vorherige Seite"
          disabled={seite <= 1}
          onClick={() => onSeite(seite - 1)}
        >
          <Icon name="chevron_left" />
        </button>
      )}
      <span className="gedaempft text-[13px]">
        Seite {seite} / {seiten}
      </span>
      {seiten > 1 && (
        <button
          type="button"
          className={knopf}
          aria-label="Nächste Seite"
          disabled={seite >= seiten}
          onClick={() => onSeite(seite + 1)}
        >
          <Icon name="chevron_right" />
        </button>
      )}
    </div>
  )
}

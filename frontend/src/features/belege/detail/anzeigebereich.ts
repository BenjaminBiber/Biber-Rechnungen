import { useEffect, useEffectEvent, useState } from 'react'

export const ZOOM_MIN = 50
export const ZOOM_MAX = 300
export const ZOOM_SCHRITT = 25
/** Höchstbreite der Seite bei 100 %; sonst füllt sie den Anzeigebereich. */
export const BLATT_BREITE = 820

/** Kleiner Symbolknopf der Blattsteuerung (Zoom, Drehen, Blättern, Öffnen). */
export const knopf =
  'inline-flex size-8 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gedaempft-stark no-underline hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40'

export function zoomBegrenzen(zoom: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom))
}

/** Breite der Seite in px: der Anzeigebereich abzüglich Rand, höchstens `BLATT_BREITE`, mindestens 120, gezoomt. */
export function blattBreite(bereich: number, zoom: number): number {
  return Math.max(120, Math.min(BLATT_BREITE, bereich - 32)) * (zoom / 100)
}

/**
 * Anzeigebereich der Seite: seine Breite (ohne ResizeObserver, z. B. in jsdom, die Blattbreite) und
 * Zoomen mit Umschalt- oder Strg/⌘-Taste + Mausrad, solange der Mauszeiger darüber steht.
 * Als Callback-Ref, damit beides nach dem Umschalten von „Erkannte Felder“ zurück wieder greift.
 * Genutzt vom Panel „Original“ und von der Großansicht „Erkannte Felder auf dem Beleg“.
 */
export function useAnzeigebereich(onZoom: (faktor: number) => void) {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const [breite, setBreite] = useState(BLATT_BREITE)

  useEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return
    const beobachter = new ResizeObserver(([eintrag]) => setBreite(eintrag.contentRect.width))
    beobachter.observe(element)
    return () => beobachter.disconnect()
  }, [element])

  const beiRad = useEffectEvent((e: WheelEvent) => {
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    // Mit Umschalt melden manche Browser das Mausrad als waagerechtes Scrollen (deltaX).
    const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX
    onZoom(Math.exp(-delta * (e.deltaMode === 1 ? 0.05 : 0.0025)))
  })
  useEffect(() => {
    if (!element) return
    const horcher = (e: WheelEvent) => beiRad(e)
    element.addEventListener('wheel', horcher, { passive: false })
    return () => element.removeEventListener('wheel', horcher)
  }, [element])

  return { ref: setElement, breite }
}

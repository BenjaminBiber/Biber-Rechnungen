import type { Layout, LayoutItem } from 'react-grid-layout'
import { verticalCompactor } from 'react-grid-layout/core'
import type { Kachel, KachelLayout } from '@/api/typen'
import { kachelRegeln } from '../regeln'

/*
 * Reine Layout-Helfer des Editors. Eingaben bleiben unverändert (gearbeitet wird auf Kopien); jedes Ergebnis ist
 * vertikal verdichtet und damit gültig für `KachelRegeln` (im Raster, keine Überlappung).
 */

const { spalten, maxHoehe } = kachelRegeln.layout

/** Mindestgröße einer Kachel: je Anzeigeart, Fertigkacheln einheitlich. */
export function mindestgroesse(kachel: Kachel): { b: number; h: number } {
  const { mindestgroesse: jeAnzeige, fertigMindestgroesse } = kachelRegeln.layout
  const anzeige = kachel.art === 'Auswertung' ? kachel.auswertung?.anzeige : undefined
  return (anzeige && jeAnzeige[anzeige]) || fertigMindestgroesse
}

/** Layout für `ReactGridLayout`: Lage, Größe und die Grenzen je Kachel. */
export function rasterLayout(kacheln: readonly Kachel[]): LayoutItem[] {
  return kacheln.map((k) => {
    const min = mindestgroesse(k)
    const { x, y, b, h } = k.layout
    return { i: k.id, x, y, w: b, h, minW: min.b, minH: min.h, maxH: maxHoehe }
  })
}

/** Hält Breite, Höhe und Lage in den Grenzen des Rasters. */
function begrenzen(kachel: Kachel, { x, y, b, h }: KachelLayout): KachelLayout {
  const min = mindestgroesse(kachel)
  const breite = Math.min(Math.max(b, min.b), spalten)
  return {
    x: Math.min(Math.max(x, 0), spalten - breite),
    y: Math.max(y, 0),
    b: breite,
    h: Math.min(Math.max(h, min.h), maxHoehe),
  }
}

/** Verdichtet ein (kopiertes) Layout und schreibt es in die Kacheln zurück; die Reihenfolge bleibt. */
function zurueck(kacheln: readonly Kachel[], layout: Layout): Kachel[] {
  const verdichtet = verticalCompactor.compact(layout, spalten)
  return kacheln.map((k) => {
    const l = verdichtet.find((item) => item.i === k.id)
    if (!l) return k
    const neu = { x: l.x, y: l.y, b: l.w, h: l.h }
    return JSON.stringify(neu) === JSON.stringify(k.layout) ? k : { ...k, layout: neu }
  })
}

/** Kacheln vertikal verdichten (Lücken schließen sich nach oben). */
export function verdichten(kacheln: readonly Kachel[]): Kachel[] {
  return zurueck(kacheln, rasterLayout(kacheln))
}

/** Erste freie Zeile unter allen Kacheln. */
export function unten(kacheln: readonly Kachel[]): number {
  return Math.max(0, ...kacheln.map((k) => k.layout.y + k.layout.h))
}

/** Ergebnis aus `onDragStop`/`onResizeStop` des Rasters übernehmen. */
export function layoutUebernehmen(kacheln: readonly Kachel[], layout: Layout): Kachel[] {
  const neu = kacheln.map((k) => {
    const l = layout.find((item) => item.i === k.id)
    return l ? { ...k, layout: begrenzen(k, { x: l.x, y: l.y, b: l.w, h: l.h }) } : k
  })
  return zurueck(kacheln, rasterLayout(neu))
}

const ueberlappt = (p: LayoutItem, q: LayoutItem) =>
  p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h

/**
 * Macht Platz für `fest`: Was mit ihr überlappt, rutscht unter sie, was dadurch überlappt, rutscht weiter – nur nach
 * unten, `fest` selbst bleibt liegen. Anders als `moveElement` der Bibliothek tauscht das nie Kacheln nach oben;
 * die Reihenfolge der übrigen Kacheln bleibt also erhalten, und das Ergebnis hängt nicht vom Weg dorthin ab.
 */
function platzMachen(layout: LayoutItem[], fest: LayoutItem) {
  const offen = [fest]
  for (let oben = offen.shift(); oben; oben = offen.shift()) {
    for (const l of layout) {
      if (l === oben || l === fest || !ueberlappt(l, oben)) continue
      l.y = oben.y + oben.h
      offen.push(l)
    }
  }
}

/**
 * Setzt eine Kachel auf `ziel` (in den Grenzen); was dann überlappt, rutscht nach unten (`platzMachen`). Zum Schluss
 * wird verdichtet.
 */
function anwenden(kacheln: readonly Kachel[], id: string, ziel: (layout: KachelLayout) => KachelLayout): Kachel[] {
  const kachel = kacheln.find((k) => k.id === id)
  if (!kachel) return verdichten(kacheln)
  const { x, y, b, h } = begrenzen(kachel, ziel(kachel.layout))
  const layout = rasterLayout(kacheln)
  const item = layout.find((l) => l.i === id)!
  Object.assign(item, { x, y, w: b, h })
  platzMachen(layout, item)
  return zurueck(kacheln, layout)
}

/**
 * Verschiebt eine Kachel um `dx` Spalten und `dy` Zeilen; an der Grenze bleibt die Anordnung gleich. Senkrecht
 * würde die Verdichtung einen Schritt um eine Zeile meist zurücknehmen; deshalb wächst der Schritt, bis die Kachel
 * selbst in der gewünschten Richtung angekommen ist (sie tauscht dann mit ihrer Nachbarin darüber bzw. darunter).
 * Ein Zwischenschritt, der nur andere Kacheln umsortiert und die Kachel an ihren Platz zurückfallen lässt, zählt nicht.
 */
export function bewegen(kacheln: readonly Kachel[], id: string, dx: number, dy: number): Kachel[] {
  const vorher = verdichten(kacheln)
  const alt = vorher.find((k) => k.id === id)?.layout
  if (!alt) return vorher
  const schritte = dy === 0 ? 1 : unten(kacheln) + 1
  for (let faktor = 1; faktor <= schritte; faktor++) {
    const ergebnis = anwenden(kacheln, id, (l) => ({ ...l, x: l.x + dx, y: l.y + dy * faktor }))
    const neu = ergebnis.find((k) => k.id === id)!.layout
    if (Math.sign(neu.x - alt.x) === Math.sign(dx) && Math.sign(neu.y - alt.y) === Math.sign(dy)) return ergebnis
  }
  return vorher
}

/** Ändert Breite und Höhe einer Kachel; was dann überlappt, rutscht nach unten. */
export function groesseAendern(kacheln: readonly Kachel[], id: string, db: number, dh: number): Kachel[] {
  // Breiter nur bis zum rechten Rand: die Kachel rückt dafür nicht nach links.
  return anwenden(kacheln, id, (l) => ({ ...l, b: Math.min(l.b + db, spalten - l.x), h: l.h + dh }))
}

/** Setzt Lage und Größe einer Kachel direkt (Zahlenfelder im Panel). */
export function platzieren(kacheln: readonly Kachel[], id: string, layout: KachelLayout): Kachel[] {
  return anwenden(kacheln, id, () => layout)
}

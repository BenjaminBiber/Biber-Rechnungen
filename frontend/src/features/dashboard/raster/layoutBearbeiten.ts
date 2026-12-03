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

/** Schreibt ein Layout in die Kacheln zurück; die Reihenfolge bleibt, unveränderte Kacheln bleiben dieselben. */
function uebernehmen(kacheln: readonly Kachel[], layout: Layout): Kachel[] {
  return kacheln.map((k) => {
    const l = layout.find((item) => item.i === k.id)
    if (!l) return k
    const neu = { x: l.x, y: l.y, b: l.w, h: l.h }
    return JSON.stringify(neu) === JSON.stringify(k.layout) ? k : { ...k, layout: neu }
  })
}

/** Verdichtet ein (kopiertes) Layout und schreibt es in die Kacheln zurück. */
function zurueck(kacheln: readonly Kachel[], layout: Layout): Kachel[] {
  return uebernehmen(kacheln, verticalCompactor.compact(layout, spalten))
}

/** Kacheln vertikal verdichten (Lücken schließen sich nach oben). */
export function verdichten(kacheln: readonly Kachel[]): Kachel[] {
  return zurueck(kacheln, rasterLayout(kacheln))
}

/** Erste freie Zeile unter allen Kacheln. */
export function unten(kacheln: readonly Kachel[]): number {
  return Math.max(0, ...kacheln.map((k) => k.layout.y + k.layout.h))
}

/** Ergebnis aus `onResizeStop` des Rasters übernehmen. */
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
 * Macht Platz für die festen Kacheln: Was mit einer von ihnen überlappt, rutscht unter sie, was dadurch überlappt,
 * rutscht weiter – nur nach unten, die festen bleiben liegen. Anders als `moveElement` der Bibliothek tauscht das nie
 * Kacheln nach oben; die Reihenfolge der übrigen Kacheln bleibt also erhalten, und das Ergebnis hängt nicht vom Weg
 * dorthin ab.
 */
function platzMachen(layout: LayoutItem[], ...feste: LayoutItem[]) {
  const offen = [...feste]
  for (let oben = offen.shift(); oben; oben = offen.shift()) {
    for (const l of layout) {
      if (l === oben || feste.includes(l) || !ueberlappt(l, oben)) continue
      l.y = oben.y + oben.h
      // Dort kann eine andere feste Kachel liegen (eine höhere Nachbarin derselben Zeile).
      for (let f = feste.find((q) => ueberlappt(l, q)); f; f = feste.find((q) => ueberlappt(l, q))) l.y = f.y + f.h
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

/*
 * Verschieben schließt Lücken: Die Zeile, aus der eine Kachel kommt, rückt auf und teilt sich den frei gewordenen
 * Platz; danach rücken alle Kacheln nach links und oben zusammen. Eine „Zeile“ sind die Kacheln mit derselben
 * Oberkante. Wer nur die Größe ändert (`groesseAendern`, `layoutUebernehmen`), lässt frei gewordenen Platz frei.
 */

const istFrei = (layout: readonly LayoutItem[], l: LayoutItem) =>
  l.x >= 0 && l.x + l.w <= spalten && !layout.some((q) => q.i !== l.i && ueberlappt(l, q))

/** Rückt `kacheln` (ohne Angabe alle) von links nach rechts so weit nach links, wie Platz ist. */
function nachLinks(layout: readonly LayoutItem[], kacheln: readonly LayoutItem[] = layout) {
  for (const l of [...kacheln].sort((p, q) => p.x - q.x || p.y - q.y)) {
    while (istFrei(layout, { ...l, x: l.x - 1 })) l.x--
  }
}

/** Vertikal verdichten und nach links aufrücken, bis sich nichts mehr bewegt. */
function packen(layout: Layout): LayoutItem[] {
  const lage = (l: Layout) => l.map(({ i, x, y }) => `${i}:${x},${y}`).join()
  const verdichtet = (l: Layout) => verticalCompactor.compact(l, spalten).map((item) => ({ ...item }))
  let aktuell = verdichtet(layout)
  // Jede Runde bewegt Kacheln nur nach links oder oben, endet also; die Grenze ist nur ein Netz.
  for (let runde = 0; runde < 100; runde++) {
    const vorher = lage(aktuell)
    nachLinks(aktuell)
    aktuell = verdichtet(aktuell)
    if (lage(aktuell) === vorher) break
  }
  return aktuell
}

/** Macht `l` eine Spalte breiter; Zeilennachbarn, die dadurch im Weg sind, rücken eine Spalte weiter. */
function waechst(layout: readonly LayoutItem[], reihe: readonly LayoutItem[], l: LayoutItem): boolean {
  const geschoben: LayoutItem[] = []
  l.w++
  let kante = l
  for (const q of reihe) {
    if (q.x <= l.x || !ueberlappt(q, kante)) continue
    q.x++
    geschoben.push(q)
    kante = q
  }
  if ([l, ...geschoben].every((q) => istFrei(layout, q))) return true
  l.w--
  for (const q of geschoben) q.x--
  return false
}

/**
 * Die Zeile, aus der eine Kachel der Breite `platz` kam: Die übrigen rücken nach links auf und werden reihum je eine
 * Spalte breiter, bis der frei gewordene Platz verteilt ist – nur dorthin, wo wirklich frei ist.
 */
function auffuellen(layout: readonly LayoutItem[], reihe: readonly LayoutItem[], platz: number) {
  nachLinks(layout, reihe)
  const vonLinks = [...reihe].sort((p, q) => p.x - q.x)
  for (let rest = platz, gewachsen = true; rest > 0 && gewachsen;) {
    gewachsen = false
    for (const l of vonLinks) {
      if (rest === 0 || !waechst(layout, vonLinks, l)) continue
      rest--
      gewachsen = true
    }
  }
}

/**
 * Ordnet `item` innerhalb seiner Zeile neu ein. Nach rechts überholt es eine Nachbarin, sobald seine rechte Kante
 * über ihre Mitte reicht, nach links, sobald seine linke Kante vor ihrer Mitte liegt. Die Zeile steht danach
 * lückenlos ab ihrem linken Rand.
 */
function einordnen(nachbarn: readonly LayoutItem[], item: LayoutItem, x: number): LayoutItem[] {
  const mitte = (l: LayoutItem) => l.x + l.w / 2
  const davor = nachbarn.filter((l) => (x > item.x ? mitte(l) < x + item.w : mitte(l) <= x))
  const folge = [...davor, item, ...nachbarn.filter((l) => !davor.includes(l))]
  let kante = Math.min(item.x, ...nachbarn.map((l) => l.x))
  for (const l of folge) {
    l.x = kante
    kante += l.w
  }
  return folge
}

/**
 * Verschiebt eine Kachel an die Stelle (`x`, `y`) und schließt die Lücken: Bleibt sie in ihrer Zeile, ändert sich nur
 * die Reihenfolge der Zeile. Verlässt sie die Zeile, rücken die übrigen auf und teilen sich den frei gewordenen
 * Platz; am Ziel rutscht nach unten, was überlappt. Zum Schluss rücken alle Kacheln nach links und oben zusammen.
 */
export function verschieben(kacheln: readonly Kachel[], id: string, ziel: { x: number; y: number }): Kachel[] {
  const kachel = kacheln.find((k) => k.id === id)
  if (!kachel) return verdichten(kacheln)
  const alt = kachel.layout
  const { x, y } = begrenzen(kachel, { ...alt, ...ziel })
  let layout = rasterLayout(kacheln)
  const item = layout.find((l) => l.i === id)!
  const inZeile = (l: LayoutItem) => l.i !== id && l.y === alt.y
  const vonLinks = (p: LayoutItem, q: LayoutItem) => p.x - q.x

  if (y === alt.y && layout.some(inZeile)) {
    platzMachen(layout, ...einordnen(layout.filter(inZeile).sort(vonLinks), item, x))
  } else {
    // Ohne die Kachel verdichten: Was unter ihr lag und in ihren Platz passt, rückt zuerst nach.
    const ohne = layout.filter((l) => l.i !== id)
    layout = verticalCompactor.compact(ohne, spalten).map((l) => ({ ...l }))
    // Verteilt wird nur, was vom alten Platz der Kachel jetzt noch frei ist – nicht, was vorher schon frei war.
    const belegt = (spalte: number) =>
      layout.some((l) => l.x <= spalte && spalte < l.x + l.w && l.y <= alt.y && alt.y < l.y + l.h)
    const platz = Array.from({ length: alt.b }, (_, i) => alt.x + i).filter((spalte) => !belegt(spalte)).length
    if (y !== alt.y) auffuellen(layout, layout.filter(inZeile), platz)
    Object.assign(item, { x, y })
    layout.push(item)
    platzMachen(layout, item)
    // Die neue Zeile rückt gleich zusammen; was nach unten gerutscht ist, steht ihr dabei nicht im Weg.
    const neueZeile = layout.filter((l) => l.y === y)
    nachLinks(
      layout.filter((l) => l.y <= y),
      neueZeile,
    )
    platzMachen(layout, ...neueZeile)
  }
  return uebernehmen(kacheln, packen(layout))
}

/**
 * Verschiebt eine Kachel um einen Schritt in Richtung (`dx`, `dy`): waagerecht tauscht sie mit ihrer Nachbarin in der
 * Zeile, senkrecht wandert sie in die Zeile darüber bzw. darunter. Weil `verschieben` Lücken schließt, ändert ein
 * Schritt um eine Spalte oder Zeile meist nichts; deshalb wächst der Schritt, bis die Kachel selbst in der gewünschten
 * Richtung angekommen ist. Geht das nicht (Rand, letzte Kachel der Zeile), bleibt die Anordnung gleich.
 */
export function bewegen(kacheln: readonly Kachel[], id: string, dx: number, dy: number): Kachel[] {
  const vorher = verdichten(kacheln)
  const alt = vorher.find((k) => k.id === id)?.layout
  if (!alt || (dx === 0 && dy === 0)) return vorher
  const schritte = dy === 0 ? spalten : unten(kacheln) + 1
  for (let faktor = 1; faktor <= schritte; faktor++) {
    const ergebnis = verschieben(vorher, id, { x: alt.x + dx * (dy === 0 ? faktor : 1), y: alt.y + dy * faktor })
    const neu = ergebnis.find((k) => k.id === id)!.layout
    const angekommen =
      dy === 0 ? Math.sign(neu.x - alt.x) === Math.sign(dx) : Math.sign(neu.y - alt.y) === Math.sign(dy)
    if (angekommen) return ergebnis
  }
  return vorher
}

/** Ändert Breite und Höhe einer Kachel; was dann überlappt, rutscht nach unten. */
export function groesseAendern(kacheln: readonly Kachel[], id: string, db: number, dh: number): Kachel[] {
  // Breiter nur bis zum rechten Rand: die Kachel rückt dafür nicht nach links.
  return anwenden(kacheln, id, (l) => ({ ...l, b: Math.min(l.b + db, spalten - l.x), h: l.h + dh }))
}

/**
 * Setzt Lage und Größe einer Kachel direkt (Zahlenfelder im Panel). Eine neue Größe lässt frei gewordenen Platz frei;
 * eine neue Lage ist ein Verschieben und schließt Lücken.
 */
export function platzieren(kacheln: readonly Kachel[], id: string, layout: KachelLayout): Kachel[] {
  const alt = kacheln.find((k) => k.id === id)?.layout
  if (!alt) return verdichten(kacheln)
  // Die Breite zuerst, damit die Kachel am Ziel in die Spalten passt.
  const groesse = anwenden(kacheln, id, (l) => ({ ...l, b: layout.b, h: layout.h }))
  if (layout.x === alt.x && layout.y === alt.y) return groesse
  return verschieben(groesse, id, layout)
}

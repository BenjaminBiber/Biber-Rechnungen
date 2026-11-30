import type { ERechnungKnoten } from '@/api/typen'

/** Eine sichtbare Zeile des Baums. */
export interface BaumZeile {
  knoten: ERechnungKnoten
  tiefe: number
}

/** Ergebnis eines Filters: Treffer, Treffer samt Vorfahren und die beim Filtern aufgeklappten Vorfahren. */
export interface FilterErgebnis {
  relevant: Set<string>
  treffer: Set<string>
  aufgeklappt: Set<string>
}

function* alle(knoten: ERechnungKnoten): Generator<ERechnungKnoten> {
  yield knoten
  for (const kind of knoten.kinder) yield* alle(kind)
}

const istPosition = (knoten: ERechnungKnoten) => knoten.begriffe.some((b) => b.id === 'BG-25')

/** Wurzel und alle Vorfahren übernommener Felder; Positionen (BG-25) bleiben zu, auch was in ihnen steht. */
export function startAufgeklappt(wurzel: ERechnungKnoten): Set<string> {
  const auf = new Set<string>([wurzel.pfad])
  const besuchen = (knoten: ERechnungKnoten, vorfahren: string[]) => {
    if (knoten.verwendetFuer) for (const pfad of vorfahren) auf.add(pfad)
    if (istPosition(knoten)) return
    for (const kind of knoten.kinder) besuchen(kind, [...vorfahren, knoten.pfad])
  }
  besuchen(wurzel, [])
  return auf
}

export function allePfadeMitKindern(wurzel: ERechnungKnoten): Set<string> {
  return new Set([...alle(wurzel)].filter((k) => k.kinder.length > 0).map((k) => k.pfad))
}

function texte(knoten: ERechnungKnoten): string[] {
  return [
    knoten.name,
    knoten.wert ?? '',
    knoten.verwendetFuer ?? '',
    knoten.anhang?.dateiname ?? '',
    ...knoten.begriffe.map((b) => b.bezeichnung),
    ...knoten.attribute.flatMap((a) => [a.name, a.wert, ...a.begriffe.map((b) => b.bezeichnung)]),
  ]
}

function ids(knoten: ERechnungKnoten): string[] {
  return [...knoten.begriffe, ...knoten.attribute.flatMap((a) => a.begriffe)].map((b) => b.id.toLowerCase())
}

/**
 * Filtert nach Bezeichnung, Elementname, Wert und Attributen (ohne Groß-/Kleinschreibung); eine BT/BG-Nummer
 * („BT-1“) trifft nur genau diesen Begriff. `null` ohne Suchtext.
 */
export function filtern(wurzel: ERechnungKnoten, suche: string): FilterErgebnis | null {
  const q = suche.trim().toLocaleLowerCase('de')
  if (!q) return null
  const nachId = /^b[gt]-\d+$/.test(q)
  const passt = (knoten: ERechnungKnoten) =>
    nachId ? ids(knoten).includes(q) : texte(knoten).some((t) => t.toLocaleLowerCase('de').includes(q))
  const ergebnis: FilterErgebnis = { relevant: new Set(), treffer: new Set(), aufgeklappt: new Set() }
  const besuchen = (knoten: ERechnungKnoten, vorfahren: string[]) => {
    if (passt(knoten)) {
      ergebnis.treffer.add(knoten.pfad)
      ergebnis.relevant.add(knoten.pfad)
      for (const pfad of vorfahren) {
        ergebnis.relevant.add(pfad)
        ergebnis.aufgeklappt.add(pfad)
      }
    }
    for (const kind of knoten.kinder) besuchen(kind, [...vorfahren, knoten.pfad])
  }
  besuchen(wurzel, [])
  return ergebnis
}

/**
 * Zeilen in Dokumentreihenfolge: Kinder nur unter aufgeklappten Knoten. Mit Filter nur Treffer und ihre
 * Vorfahren; unter einem Treffer erscheint alles, sobald er aufgeklappt ist.
 */
export function sichtbareZeilen(
  wurzel: ERechnungKnoten,
  aufgeklappt: Set<string>,
  filter: FilterErgebnis | null,
): BaumZeile[] {
  const zeilen: BaumZeile[] = []
  const besuchen = (knoten: ERechnungKnoten, tiefe: number, unterTreffer: boolean) => {
    if (filter && !unterTreffer && !filter.relevant.has(knoten.pfad)) return
    zeilen.push({ knoten, tiefe })
    if (knoten.kinder.length === 0 || !aufgeklappt.has(knoten.pfad)) return
    const darunter = unterTreffer || (filter?.treffer.has(knoten.pfad) ?? false)
    for (const kind of knoten.kinder) besuchen(kind, tiefe + 1, darunter)
  }
  besuchen(wurzel, 0, false)
  return zeilen
}

export function groesse(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`
}

export function kurz(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

import type { AuswertungErgebnis, AuswertungKachel, AuswertungKennzahl, AuswertungZeile } from '@/api/typen'
import { monatsIndex, monatsNamen } from '../gemeinsam'
import { diagrammFarbe } from '../texte'

/** Was jeder Renderer bekommt: Kachel-Titel, Definition und das Ergebnis der Engine. */
export type AnzeigeProps = {
  titel: string
  kachel: AuswertungKachel
  ergebnis: AuswertungErgebnis
}

const MONAT = /^(\d{4})-(\d{2})$/

/**
 * Kurze Achsenbeschriftung: „Nov“ statt „November 2026“ bei Monaten, sonst die Bezeichnung der Engine. Umfassen die
 * Zeilen mehr als ein Kalenderjahr (z. B. „Letzte 12 Monate“), mit zweistelligem Jahr („Jan 25“).
 */
export function achsenText(
  kachel: AuswertungKachel,
  zeile: AuswertungZeile,
  zeilen: readonly AuswertungZeile[] = [zeile],
): string {
  const monat = MONAT.exec(zeile.schluessel)
  if (kachel.gruppierung !== 'Monat' || !monat) return zeile.bezeichnung
  const jahre = new Set(zeilen.flatMap((z) => MONAT.exec(z.schluessel)?.[1] ?? []))
  const name = monatsNamen[monatsIndex(zeile.schluessel)]
  return jahre.size > 1 ? `${name} ${monat[1].slice(2)}` : name
}

/** Beschriftung der Fußzeile: beim Durchschnitt ist der Gesamtwert keine Summe. */
export function gesamtText(kennzahl: AuswertungKennzahl): string {
  return kennzahl === 'DurchschnittBrutto' ? 'Durchschnitt' : 'Summe'
}

/** Hinweis statt Summe, wenn ein Beleg in mehreren Gruppen zählt (Tag-Gruppierung). */
export const MEHRFACH_HINWEIS = 'Ein Beleg kann in mehreren Gruppen zählen, deshalb keine Summe.'

export type Reihe = { schluessel: string; bezeichnung: string; farbe: string }

/** Höchstens so viele Reihen; ab der achten fasst „Weitere“ den Rest zusammen. */
export const MAX_REIHEN = 8
export const WEITERE = 'weitere'

type Eintrag = { schluessel: string; bezeichnung: string; farbe?: string | null; gewicht: number }

/**
 * Einträge in ihrer Reihenfolge mit fester Farbe. Bei mehr als `MAX_REIHEN` bleiben die sieben größten (Gewicht),
 * der Rest wird zu „Weitere“ – so bleiben die Farben eindeutig.
 */
export function buendeln(eintraege: readonly Eintrag[]): Reihe[] {
  let alle = [...eintraege]
  const zuViele = alle.length > MAX_REIHEN
  if (zuViele) {
    const behalten = new Set([...alle].sort((a, b) => b.gewicht - a.gewicht).slice(0, MAX_REIHEN - 1))
    alle = alle.filter((r) => behalten.has(r))
  }
  const reihen = alle.map((r, i) => ({
    schluessel: r.schluessel,
    bezeichnung: r.bezeichnung,
    farbe: r.farbe ?? diagrammFarbe(i),
  }))
  return zuViele ? [...reihen, { schluessel: WEITERE, bezeichnung: 'Weitere', farbe: diagrammFarbe(7) }] : reihen
}

/** Unterteilungen über alle Zeilen in der Reihenfolge ihres ersten Auftretens (Gewicht: Summe der Beträge). */
export function reihenAus(zeilen: readonly AuswertungZeile[]): Reihe[] {
  const gesehen = new Map<string, Eintrag>()
  for (const z of zeilen) {
    for (const t of z.teile) {
      const reihe = gesehen.get(t.schluessel)
      if (reihe) reihe.gewicht += Math.abs(t.wert)
      else gesehen.set(t.schluessel, { ...t, gewicht: Math.abs(t.wert) })
    }
  }
  return buendeln([...gesehen.values()])
}

/** Werte der Teile einer Zeile je Reihe; Teile ohne eigene Reihe zählen zu „Weitere“. */
export function teilWerte(zeile: AuswertungZeile, reihen: readonly Reihe[]): Map<string, number> {
  const bekannt = new Set(reihen.map((r) => r.schluessel))
  const werte = new Map<string, number>()
  for (const t of zeile.teile) {
    const schluessel = bekannt.has(t.schluessel) ? t.schluessel : WEITERE
    werte.set(schluessel, (werte.get(schluessel) ?? 0) + t.wert)
  }
  return werte
}

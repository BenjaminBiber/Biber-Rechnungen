import type { AuswertungErgebnis, AuswertungKachel, AuswertungZeile } from '@/api/typen'
import { monatsIndex, monatsNamen } from '../gemeinsam'
import { diagrammFarbe } from '../texte'

/** Was jeder Renderer bekommt: Kachel-Titel, Definition und das Ergebnis der Engine. */
export type AnzeigeProps = {
  titel: string
  kachel: AuswertungKachel
  ergebnis: AuswertungErgebnis
}

/** Kurze Achsenbeschriftung: „Nov“ statt „November 2026“ bei Monaten, sonst die Bezeichnung der Engine. */
export function achsenText(kachel: AuswertungKachel, zeile: AuswertungZeile): string {
  if (kachel.gruppierung === 'Monat' && /^\d{4}-\d{2}$/.test(zeile.schluessel))
    return monatsNamen[monatsIndex(zeile.schluessel)]
  return zeile.bezeichnung
}

export type Reihe = { schluessel: string; bezeichnung: string; farbe: string }

/** Höchstens so viele Reihen; ab der achten fasst „Weitere“ den Rest zusammen. */
export const MAX_REIHEN = 8
export const WEITERE = 'weitere'

/**
 * Unterteilungen über alle Zeilen in der Reihenfolge ihres ersten Auftretens, mit fester Farbe. Bei mehr als
 * `MAX_REIHEN` Teilen bleiben die sieben größten (Summe der Beträge), der Rest wird zu „Weitere“.
 */
export function reihenAus(zeilen: readonly AuswertungZeile[]): Reihe[] {
  type Roh = { schluessel: string; bezeichnung: string; farbe?: string | null; gewicht: number }
  const gesehen = new Map<string, Roh>()
  for (const z of zeilen) {
    for (const t of z.teile) {
      const reihe = gesehen.get(t.schluessel)
      if (reihe) reihe.gewicht += Math.abs(t.wert)
      else gesehen.set(t.schluessel, { ...t, gewicht: Math.abs(t.wert) })
    }
  }
  let alle = [...gesehen.values()]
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

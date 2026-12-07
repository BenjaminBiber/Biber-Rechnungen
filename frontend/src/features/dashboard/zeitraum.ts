import type { DashboardZeitraum } from './gemeinsam'
import { monatsNamenLang } from './gemeinsam'

/**
 * Wahl im Seitenkopf: Art des Zeitraums und welcher Abschnitt (Monat 1–12 im Jahr). Bei „Quartal“ zählt das Quartal
 * des Monats, bei „Jahr“ nur das Jahr. Steht so in der URL (`zeitraum`, `jahr`, `monat`).
 */
export type ZeitraumWahl = { zeitraum: DashboardZeitraum; jahr: number; monat: number }

export const zeitraumArten: readonly DashboardZeitraum[] = ['Monat', 'Quartal', 'Jahr']

const zwei = (n: number) => String(n).padStart(2, '0')
const letzterTag = (jahr: number, monat: number) => new Date(Date.UTC(jahr, monat, 0)).getUTCDate()

/** Lokales Datum als „JJJJ-MM-TT“. */
export function isoDatum(datum: Date): string {
  return `${datum.getFullYear()}-${zwei(datum.getMonth() + 1)}-${zwei(datum.getDate())}`
}

/** Erster und letzter Monat des gewählten Abschnitts (als Monatszahl im Jahr der Wahl). */
function monate({ zeitraum, monat }: ZeitraumWahl): { erster: number; letzter: number } {
  if (zeitraum === 'Jahr') return { erster: 1, letzter: 12 }
  if (zeitraum === 'Quartal') {
    const letzter = Math.ceil(monat / 3) * 3
    return { erster: letzter - 2, letzter }
  }
  return { erster: monat, letzter: monat }
}

/** „November 2026“, „Q4 2026“ oder „2026“. */
export function zeitraumText(wahl: ZeitraumWahl): string {
  if (wahl.zeitraum === 'Jahr') return String(wahl.jahr)
  if (wahl.zeitraum === 'Quartal') return `Q${Math.ceil(wahl.monat / 3)} ${wahl.jahr}`
  return `${monatsNamenLang[wahl.monat - 1]} ${wahl.jahr}`
}

/** Wort für Knöpfe und Ansagen: „Monat“, „Quartal“, „Jahr“ mit passendem Artikel. */
export function schrittText(zeitraum: DashboardZeitraum, richtung: 'vor' | 'zurueck'): string {
  const name = { Monat: 'Monat', Quartal: 'Quartal', Jahr: 'Jahr' }[zeitraum]
  const artikel =
    zeitraum === 'Monat'
      ? richtung === 'vor'
        ? 'Nächster'
        : 'Vorheriger'
      : richtung === 'vor'
        ? 'Nächstes'
        : 'Vorheriges'
  return `${artikel} ${name}`
}

/** Beginnt der Abschnitt nach heute? Künftige Zeiträume lassen sich nicht wählen. */
export function istKuenftig(wahl: ZeitraumWahl, heute: Date): boolean {
  const { erster } = monate(wahl)
  return wahl.jahr * 12 + erster > heute.getFullYear() * 12 + heute.getMonth() + 1
}

/** Der Abschnitt, der heute enthält. */
export function aktuelleWahl(zeitraum: DashboardZeitraum, heute: Date): ZeitraumWahl {
  return { zeitraum, jahr: heute.getFullYear(), monat: heute.getMonth() + 1 }
}

/** Künftige Wahl → der laufende Abschnitt derselben Art. */
export function begrenzt(wahl: ZeitraumWahl, heute: Date): ZeitraumWahl {
  return istKuenftig(wahl, heute) ? aktuelleWahl(wahl.zeitraum, heute) : wahl
}

/** Einen Abschnitt vor oder zurück (Monat ± 1, Quartal ± 3 Monate, Jahr ± 1). */
export function verschoben(wahl: ZeitraumWahl, schritte: number): ZeitraumWahl {
  if (wahl.zeitraum === 'Jahr') return { ...wahl, jahr: wahl.jahr + schritte }
  const index = wahl.jahr * 12 + (wahl.monat - 1) + schritte * (wahl.zeitraum === 'Quartal' ? 3 : 1)
  return { ...wahl, jahr: Math.floor(index / 12), monat: (index % 12) + 1 }
}

/**
 * Bezugszeitpunkt für die API: letzter Tag des Abschnitts, höchstens heute. So rechnet „Jahr bis Stichtag“ im
 * laufenden Jahr bis heute und in einem vergangenen Monat bis zu dessen Ende.
 */
export function stichtag(wahl: ZeitraumWahl, heute: Date): string {
  const { letzter } = monate(wahl)
  const ende = `${wahl.jahr}-${zwei(letzter)}-${zwei(letzterTag(wahl.jahr, letzter))}`
  const tag = isoDatum(heute)
  return ende < tag ? ende : tag
}

/** Wahl aus der URL; fehlende Teile kommen von heute, künftige werden auf heute begrenzt. */
export function wahlAus(
  suche: { zeitraum?: DashboardZeitraum; jahr?: number; monat?: number },
  heute: Date,
): ZeitraumWahl {
  const jetzt = aktuelleWahl(suche.zeitraum ?? 'Monat', heute)
  const jahr = suche.jahr ?? jetzt.jahr
  // Ein Jahr ohne Monat (alte Links „?jahr=2025“): dessen letzter Monat, im laufenden Jahr der heutige.
  const monat = suche.monat ?? (jahr === jetzt.jahr ? jetzt.monat : 12)
  return begrenzt({ zeitraum: jetzt.zeitraum, jahr, monat }, heute)
}

import type {
  AuswertungAnzeige,
  AuswertungGruppierung,
  AuswertungKachel,
  AuswertungKennzahl,
  AuswertungZeitraum,
} from '@/api/typen'
import { erlaubteGruppierungen, kachelRegeln, limitErlaubt, unterteilungErlaubt, vorjahrErlaubt } from '../regeln'
import { kennzahlText } from '../texte'

export { kennzahlText }

export const gruppierungText: Record<AuswertungGruppierung, string> = {
  Keine: 'Keine',
  Monat: 'Monat',
  Quartal: 'Quartal',
  Jahr: 'Jahr',
  Kategorie: 'Kategorie',
  Oberkategorie: 'Oberkategorie',
  Korrespondent: 'Korrespondent',
  Tag: 'Tag',
  Zahlstatus: 'Zahlstatus',
  Belegart: 'Belegart',
}

export const zeitraumText: Record<AuswertungZeitraum, string> = {
  Dashboard: 'Wie das Dashboard (Umschalter)',
  Monat: 'Aktueller Monat',
  Quartal: 'Aktuelles Quartal',
  Jahr: 'Gewähltes Jahr',
  JahrBisStichtag: 'Jahr bis heute',
  Letzte12Monate: 'Letzte 12 Monate',
  Vorjahr: 'Vorjahr',
  Gesamt: 'Gesamt',
}

export const anzeigeText: Record<AuswertungAnzeige, string> = {
  Zahl: 'Zahl',
  Balken: 'Balken',
  Linie: 'Linie',
  Ring: 'Ring',
  Rangliste: 'Rangliste',
  Tabelle: 'Tabelle',
}

const r = kachelRegeln
const alleGruppierungen = Object.keys(gruppierungText) as AuswertungGruppierung[]

/** „a, b oder c“ */
function aufzaehlung(teile: string[]): string {
  return teile.length < 2 ? teile.join('') : `${teile.slice(0, -1).join(', ')} oder ${teile.at(-1)}`
}

const ringOhne = (kennzahl: AuswertungKennzahl) => r.ringOhneKennzahlen.includes(kennzahl as never)

/**
 * Übernimmt eine Feldänderung und korrigiert, was dadurch ungültig würde (Reihenfolge wie im Plan): Anzeige,
 * Unterteilung, Limit, Vorjahresvergleich, Nebenkennzahl. Jede einzelne Änderung an einer gültigen Kachel bleibt
 * so gültig für `pruefeKachel`.
 */
export function kachelAnpassen(kachel: AuswertungKachel, aenderung: Partial<AuswertungKachel>): AuswertungKachel {
  const k: AuswertungKachel = { ...kachel, ...aenderung }
  if (!erlaubteGruppierungen(k.anzeige).includes(k.gruppierung) || (k.anzeige === 'Ring' && ringOhne(k.kennzahl)))
    k.anzeige = k.gruppierung === 'Keine' ? 'Zahl' : 'Balken'
  if (
    k.unterteilung &&
    (!unterteilungErlaubt(k) ||
      k.unterteilung === k.gruppierung ||
      !r.unterteilung.dimensionen.includes(k.unterteilung as never))
  )
    k.unterteilung = null
  if (k.limit != null)
    k.limit = limitErlaubt(k.gruppierung) ? Math.min(Math.max(k.limit, r.limit.minimum), r.limit.maximum) : null
  if (k.vergleichVorjahr && !vorjahrErlaubt(k.zeitraum)) k.vergleichVorjahr = false
  if (k.nebenkennzahl === k.kennzahl) k.nebenkennzahl = null
  return k
}

/** Alle Anzeigearten; gesperrte mit dem Grund, warum sie zur Kachel nicht passen. */
export function anzeigeOptionen(kachel: AuswertungKachel): { wert: AuswertungAnzeige; grund?: string }[] {
  return (Object.keys(anzeigeText) as AuswertungAnzeige[]).map((wert) => {
    const erlaubt = erlaubteGruppierungen(wert)
    if (!erlaubt.includes(kachel.gruppierung)) {
      if (erlaubt.length === 1 && erlaubt[0] === 'Keine') return { wert, grund: 'Nur ohne Gruppierung' }
      if (erlaubt.length === alleGruppierungen.length - 1 && !erlaubt.includes('Keine'))
        return { wert, grund: 'Nur mit Gruppierung' }
      return { wert, grund: `Nur bei ${aufzaehlung(erlaubt.map((g) => gruppierungText[g]))}` }
    }
    if (wert === 'Ring' && ringOhne(kachel.kennzahl)) return { wert, grund: 'Nicht mit Durchschnitt' }
    return { wert }
  })
}

/** Mögliche Unterteilungen; gesperrte mit Grund. „Keine“ ist immer möglich und steht nicht in der Liste. */
export function unterteilungOptionen(kachel: AuswertungKachel): { wert: AuswertungGruppierung; grund?: string }[] {
  const { anzeigen, ohneGruppierungen } = r.unterteilung
  let grundAlle: string | undefined
  if (!anzeigen.includes(kachel.anzeige as never)) grundAlle = 'Nur bei Balken und Tabelle'
  else if (ohneGruppierungen.includes(kachel.gruppierung as never))
    grundAlle = `Nicht bei Gruppierung „${gruppierungText[kachel.gruppierung]}“`
  else if (!unterteilungErlaubt(kachel)) grundAlle = 'Nicht mit Durchschnitt'
  return r.unterteilung.dimensionen.map((wert) => {
    const dimension = wert as AuswertungGruppierung
    if (grundAlle) return { wert: dimension, grund: grundAlle }
    if (dimension === kachel.gruppierung) return { wert: dimension, grund: 'Gleich der Gruppierung' }
    return { wert: dimension }
  })
}

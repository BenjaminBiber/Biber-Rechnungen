import type {
  AuswertungErgebnis,
  AuswertungKachel,
  AuswertungsZeitraum,
  AuswertungZeile,
  Belegart,
  Zahlstatus,
} from '@/api/typen'
import type { BelegeSuche } from '@/features/belege/liste/suche'

const zwei = (n: number) => String(n).padStart(2, '0')
const letzterTag = (jahr: number, monat: number) => new Date(Date.UTC(jahr, monat, 0)).getUTCDate()

/** Zeitschlüssel der Engine („2026-03“, „2026-Q1“, „2026“) → erster und letzter Tag. */
export function zeitschluesselGrenzen(schluessel: string): { von: string; bis: string } | null {
  const monat = /^(\d{4})-(\d{2})$/.exec(schluessel)
  if (monat) {
    const [j, m] = [Number(monat[1]), Number(monat[2])]
    return { von: `${j}-${zwei(m)}-01`, bis: `${j}-${zwei(m)}-${zwei(letzterTag(j, m))}` }
  }
  const quartal = /^(\d{4})-Q([1-4])$/.exec(schluessel)
  if (quartal) {
    const [j, q] = [Number(quartal[1]), Number(quartal[2])]
    const ende = q * 3
    return { von: `${j}-${zwei(ende - 2)}-01`, bis: `${j}-${zwei(ende)}-${zwei(letzterTag(j, ende))}` }
  }
  const jahr = /^(\d{4})$/.exec(schluessel)
  if (jahr) return { von: `${jahr[1]}-01-01`, bis: `${jahr[1]}-12-31` }
  return null
}

/** Suchparameter der Belegliste für dieselbe Menge, die die Kachel auswertet (Filter und aufgelöster Zeitraum). */
export function kachelSuche(kachel: AuswertungKachel, zeitraum: AuswertungsZeitraum): BelegeSuche {
  const { filter } = kachel
  const suche: BelegeSuche = {}
  if (filter.ansicht !== 'Alle') suche.ansicht = filter.ansicht
  if (zeitraum.von) suche.von = zeitraum.von
  if (zeitraum.bis) suche.bis = zeitraum.bis
  if (filter.richtung) suche.richtung = filter.richtung
  if (filter.belegarten.length) suche.belegarten = filter.belegarten
  if (filter.zahlstatus) suche.zahlstatus = filter.zahlstatus
  if (filter.kategorieIds.length) suche.kategorien = filter.kategorieIds
  if (filter.korrespondentIds.length) suche.korrespondenten = filter.korrespondentIds
  if (filter.tagIds.length) suche.tags = filter.tagIds
  return suche
}

/** Sammelzeilen der Engine und der Anzeige; sie lassen sich nicht als Filter der Belegliste ausdrücken. */
const SAMMEL_SCHLUESSEL = new Set(['sonstige', 'ohne', 'gesamt', 'weitere'])

/** Zeitachse der Engine: Gruppierungen, deren Zeilen Zeitabschnitte sind. */
export function istZeitachse(gruppierung: AuswertungKachel['gruppierung']): boolean {
  return gruppierung === 'Monat' || gruppierung === 'Quartal' || gruppierung === 'Jahr'
}

/** Schnitt zweier Zeiträume (ISO-Daten sind als Text vergleichbar); fehlende Grenze = unbegrenzt, leer = `null`. */
function schnitt(
  abschnitt: { von: string; bis: string },
  zeitraum: AuswertungsZeitraum,
): { von: string; bis: string } | null {
  const von = zeitraum.von && zeitraum.von > abschnitt.von ? zeitraum.von : abschnitt.von
  const bis = zeitraum.bis && zeitraum.bis < abschnitt.bis ? zeitraum.bis : abschnitt.bis
  return von <= bis ? { von, bis } : null
}

/**
 * Suchparameter für eine Zeile (Balken, Ranglisteneintrag, Tabellenzeile): die Kachelmenge, eingeschränkt auf die
 * Gruppe. `null`, wenn sich die Gruppe nicht genau als Filter der Belegliste ausdrücken lässt – lieber kein Link als
 * einer auf eine größere Menge.
 *
 * `kategorienMitUnter`: IDs der Kategorien, die Unterkategorien haben. Der Listenfilter `kategorien` schließt
 * Unterkategorien ein, die Gruppierung `Kategorie` zählt aber genau die eine Kategorie; solche Zeilen bleiben ohne Link.
 */
export function zeilenSuche(
  kachel: AuswertungKachel,
  zeitraum: AuswertungsZeitraum,
  zeile: AuswertungZeile,
  kategorienMitUnter?: ReadonlySet<string>,
): BelegeSuche | null {
  if (SAMMEL_SCHLUESSEL.has(zeile.schluessel)) return null
  const basis = kachelSuche(kachel, zeitraum)
  const { filter } = kachel
  switch (kachel.gruppierung) {
    case 'Keine':
      return basis
    case 'Monat':
    case 'Quartal':
    case 'Jahr': {
      // Die Engine summiert nur innerhalb des Kachel-Zeitraums; angeschnittene Abschnitte am Rand gelten nur teilweise.
      const grenzen = zeitschluesselGrenzen(zeile.schluessel)
      const teil = grenzen && schnitt(grenzen, zeitraum)
      return teil ? { ...basis, ...teil } : null
    }
    case 'Kategorie':
      if (!zeile.id || kategorienMitUnter?.has(zeile.id)) return null
      return { ...basis, kategorien: [zeile.id] }
    case 'Oberkategorie':
      // Der Listenfilter auf die Oberkategorie ersetzte den Kategorie-Filter der Kachel und zeigte mehr.
      if (!zeile.id || filter.kategorieIds.length > 0) return null
      return { ...basis, kategorien: [zeile.id] }
    case 'Korrespondent':
      return zeile.id ? { ...basis, korrespondenten: [zeile.id] } : null
    case 'Tag':
      // Der Listenfilter `tags` verknüpft mit UND: die Tags der Kachel bleiben, der Tag der Zeile kommt dazu.
      return zeile.id ? { ...basis, tags: [...new Set([...filter.tagIds, zeile.id])] } : null
    case 'Zahlstatus':
      // Die Gruppe „Offen“ meint „offen, nicht überfällig“; der Listenfilter `zahlstatus=Offen` zeigt auch die
      // überfälligen. Lieber kein Link als einer auf eine größere Menge.
      return zeile.schluessel === 'Offen' ? null : { ...basis, zahlstatus: zeile.schluessel as Zahlstatus }
    case 'Belegart':
      return { ...basis, belegarten: [zeile.schluessel as Belegart] }
  }
}

/** Zeilenindex aus einem Diagramm-Ereignis; recharts liefert außerhalb der Balken `null` (und `Number(null)` wäre 0). */
export function zeileIndex(wert: unknown): number | null {
  if (typeof wert === 'number') return Number.isInteger(wert) && wert >= 0 ? wert : null
  if (typeof wert === 'string' && /^\d+$/.test(wert)) return Number(wert)
  return null
}

/** Ziel eines Klicks auf Balken, Punkt oder Segment mit diesem Index; `null`, wenn der Klick nichts tun soll. */
export function zeileZiel(
  kachel: AuswertungKachel,
  ergebnis: AuswertungErgebnis,
  index: unknown,
  kategorienMitUnter?: ReadonlySet<string>,
): BelegeSuche | null {
  const i = zeileIndex(index)
  const zeile = i == null ? undefined : ergebnis.zeilen[i]
  return zeile ? zeilenSuche(kachel, ergebnis.zeitraum, zeile, kategorienMitUnter) : null
}

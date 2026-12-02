import type { AuswertungKachel, AuswertungsZeitraum, AuswertungZeile, Belegart, Zahlstatus } from '@/api/typen'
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

/**
 * Suchparameter für eine Zeile (Balken, Ranglisteneintrag, Tabellenzeile): die Kachelmenge, eingeschränkt auf die
 * Gruppe. `null`, wenn sich die Gruppe nicht als Filter der Belegliste ausdrücken lässt („Sonstige“, „Ohne …“).
 */
export function zeilenSuche(
  kachel: AuswertungKachel,
  zeitraum: AuswertungsZeitraum,
  zeile: AuswertungZeile,
): BelegeSuche | null {
  const basis = kachelSuche(kachel, zeitraum)
  switch (kachel.gruppierung) {
    case 'Keine':
      return basis
    case 'Monat':
    case 'Quartal':
    case 'Jahr': {
      const grenzen = zeitschluesselGrenzen(zeile.schluessel)
      return grenzen ? { ...basis, ...grenzen } : null
    }
    case 'Kategorie':
    case 'Oberkategorie':
      return zeile.id ? { ...basis, kategorien: [zeile.id] } : null
    case 'Korrespondent':
      return zeile.id ? { ...basis, korrespondenten: [zeile.id] } : null
    case 'Tag':
      return zeile.id ? { ...basis, tags: [zeile.id] } : null
    case 'Zahlstatus':
      // Die Gruppe „Offen“ meint „offen, nicht überfällig“; der Listenfilter `zahlstatus=Offen` zeigt auch die
      // überfälligen. Lieber kein Link als einer auf eine größere Menge.
      return zeile.schluessel === 'Offen' ? null : { ...basis, zahlstatus: zeile.schluessel as Zahlstatus }
    case 'Belegart':
      return { ...basis, belegarten: [zeile.schluessel as Belegart] }
  }
}

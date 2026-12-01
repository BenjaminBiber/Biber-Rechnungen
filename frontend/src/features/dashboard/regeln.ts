import type {
  AuswertungAnzeige,
  AuswertungGruppierung,
  AuswertungKachel,
  AuswertungKennzahl,
  AuswertungZeitraum,
} from '@/api/typen'

/** Spiegel von `KachelRegeln` im Backend; `regeln.test.ts` vergleicht ihn mit `docs/api/kachel-regeln.json`. */
export const kachelRegeln = {
  anzeigen: {
    Zahl: ['Keine'],
    Balken: [
      'Monat',
      'Quartal',
      'Jahr',
      'Kategorie',
      'Oberkategorie',
      'Korrespondent',
      'Tag',
      'Zahlstatus',
      'Belegart',
    ],
    Linie: ['Monat', 'Quartal', 'Jahr'],
    Ring: ['Kategorie', 'Oberkategorie', 'Korrespondent', 'Zahlstatus', 'Belegart'],
    Rangliste: ['Kategorie', 'Oberkategorie', 'Korrespondent', 'Tag', 'Zahlstatus', 'Belegart'],
    Tabelle: [
      'Keine',
      'Monat',
      'Quartal',
      'Jahr',
      'Kategorie',
      'Oberkategorie',
      'Korrespondent',
      'Tag',
      'Zahlstatus',
      'Belegart',
    ],
  },
  zeitachsen: ['Monat', 'Quartal', 'Jahr'],
  ringOhneKennzahlen: ['DurchschnittBrutto'],
  unterteilung: {
    anzeigen: ['Balken', 'Tabelle'],
    dimensionen: ['Kategorie', 'Oberkategorie', 'Korrespondent', 'Zahlstatus', 'Belegart'],
    ohneGruppierungen: ['Keine', 'Tag'],
    ohneKennzahlen: ['DurchschnittBrutto'],
  },
  ohneVorjahr: ['Gesamt'],
  limit: { minimum: 1, maximum: 50 },
  maxFilterIds: 50,
  layout: {
    spalten: 12,
    maxHoehe: 24,
    maxY: 999,
    mindestgroesse: {
      Zahl: { b: 2, h: 2 },
      Balken: { b: 4, h: 3 },
      Linie: { b: 4, h: 3 },
      Ring: { b: 3, h: 3 },
      Rangliste: { b: 3, h: 3 },
      Tabelle: { b: 3, h: 3 },
    },
    fertigMindestgroesse: { b: 3, h: 3 },
  },
  dashboard: { maxKacheln: 40, maxTitelLaenge: 100, maxNameLaenge: 100 },
} satisfies {
  anzeigen: Record<AuswertungAnzeige, AuswertungGruppierung[]>
  zeitachsen: AuswertungGruppierung[]
  ringOhneKennzahlen: AuswertungKennzahl[]
  unterteilung: {
    anzeigen: AuswertungAnzeige[]
    dimensionen: AuswertungGruppierung[]
    ohneGruppierungen: AuswertungGruppierung[]
    ohneKennzahlen: AuswertungKennzahl[]
  }
  ohneVorjahr: AuswertungZeitraum[]
  limit: { minimum: number; maximum: number }
  maxFilterIds: number
  layout: {
    spalten: number
    maxHoehe: number
    maxY: number
    mindestgroesse: Record<AuswertungAnzeige, { b: number; h: number }>
    fertigMindestgroesse: { b: number; h: number }
  }
  dashboard: { maxKacheln: number; maxTitelLaenge: number; maxNameLaenge: number }
}

const r = kachelRegeln
const enthaelt = <T>(liste: readonly T[], wert: T) => liste.includes(wert)

export const erlaubteGruppierungen = (anzeige: AuswertungAnzeige): AuswertungGruppierung[] => r.anzeigen[anzeige]

export const istZeitachse = (gruppierung: AuswertungGruppierung) => enthaelt(r.zeitachsen, gruppierung)

/** Ob die Kachel überhaupt eine Unterteilung haben darf (unabhängig von der gewählten Dimension). */
export const unterteilungErlaubt = (kachel: AuswertungKachel) =>
  enthaelt(r.unterteilung.anzeigen, kachel.anzeige) &&
  !enthaelt(r.unterteilung.ohneGruppierungen, kachel.gruppierung) &&
  !enthaelt(r.unterteilung.ohneKennzahlen, kachel.kennzahl)

export const limitErlaubt = (gruppierung: AuswertungGruppierung) =>
  gruppierung !== 'Keine' && !istZeitachse(gruppierung)

export const vorjahrErlaubt = (zeitraum: AuswertungZeitraum) => !enthaelt(r.ohneVorjahr, zeitraum)

/** Meldung zur Unterteilung, sonst `undefined`; Reihenfolge der Fälle wie in `KachelRegeln.Pruefen`. */
function unterteilungFehler(kachel: AuswertungKachel): string | undefined {
  const { unterteilung, gruppierung, kennzahl, anzeige } = kachel
  if (!unterteilung) return undefined
  if (!enthaelt(r.unterteilung.anzeigen, anzeige)) return 'Eine Unterteilung gibt es nur bei Balken und Tabelle.'
  if (!enthaelt(r.unterteilung.dimensionen, unterteilung)) return `Nach „${unterteilung}“ kann nicht unterteilt werden.`
  if (unterteilung === gruppierung) return 'Die Unterteilung muss sich von der Gruppierung unterscheiden.'
  if (enthaelt(r.unterteilung.ohneGruppierungen, gruppierung))
    return `Bei der Gruppierung „${gruppierung}“ gibt es keine Unterteilung.`
  if (enthaelt(r.unterteilung.ohneKennzahlen, kennzahl))
    return `Bei der Kennzahl „${kennzahl}“ gibt es keine Unterteilung.`
  return undefined
}

/**
 * Meldungen je Feld; leer = zulässig. Dieselben Feldnamen und dieselbe Reihenfolge wie `KachelRegeln.Pruefen`
 * (ohne die Prüfung unbekannter Werte und fehlender Filterlisten – das deckt das Typsystem ab).
 */
export function pruefeKachel(kachel: AuswertungKachel): Partial<Record<string, string>> {
  const fehler: Partial<Record<string, string>> = {}

  if (!enthaelt(r.anzeigen[kachel.anzeige], kachel.gruppierung)) {
    fehler.anzeige = `Die Anzeigeart „${kachel.anzeige}“ passt nicht zur Gruppierung „${kachel.gruppierung}“.`
  } else if (kachel.anzeige === 'Ring' && enthaelt(r.ringOhneKennzahlen, kachel.kennzahl)) {
    fehler.anzeige = `Die Anzeigeart „Ring“ passt nicht zur Kennzahl „${kachel.kennzahl}“.`
  }

  const unterteilung = unterteilungFehler(kachel)
  if (unterteilung) fehler.unterteilung = unterteilung

  if (kachel.nebenkennzahl === kachel.kennzahl) {
    fehler.nebenkennzahl = 'Die Nebenkennzahl muss sich von der Kennzahl unterscheiden.'
  }

  if (kachel.vergleichVorjahr && !vorjahrErlaubt(kachel.zeitraum)) {
    fehler.vergleichVorjahr = `Beim Zeitraum „${kachel.zeitraum}“ gibt es keinen Vorjahresvergleich.`
  }

  if (kachel.limit != null) {
    if (!limitErlaubt(kachel.gruppierung)) {
      fehler.limit = 'Ein Limit gibt es nur bei einer Gruppierung, die keine Zeitachse ist.'
    } else if (kachel.limit < r.limit.minimum || kachel.limit > r.limit.maximum) {
      fehler.limit = `Das Limit muss zwischen ${r.limit.minimum} und ${r.limit.maximum} liegen.`
    }
  }

  const { kategorieIds, korrespondentIds, tagIds } = kachel.filter
  if ([kategorieIds, korrespondentIds, tagIds].some((ids) => ids.length > r.maxFilterIds)) {
    fehler.filter = `Je Filterliste sind höchstens ${r.maxFilterIds} Einträge erlaubt.`
  }

  return fehler
}

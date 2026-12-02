import type { AuswertungKachel, FertigKachel, Kachel } from '@/api/typen'
import { unten } from '../raster/layoutBearbeiten'

/** Eintrag im Dialog „Kachel hinzufügen“. */
export type Vorlage = {
  id: string
  titel: string
  beschreibung: string
  icon: string
  erzeugen: () => Pick<Kachel, 'titel' | 'art' | 'auswertung' | 'fertig'>
  groesse: { b: number; h: number }
}

const basis: AuswertungKachel = {
  kennzahl: 'Brutto',
  nebenkennzahl: null,
  gruppierung: 'Keine',
  unterteilung: null,
  zeitraum: 'Jahr',
  vergleichVorjahr: false,
  limit: null,
  leereGruppeAusblenden: false,
  filter: {
    richtung: 'Eingang',
    belegarten: [],
    ansicht: 'Alle',
    zahlstatus: null,
    kategorieIds: [],
    korrespondentIds: [],
    tagIds: [],
  },
  anzeige: 'Zahl',
}

function auswertung(
  id: string,
  titel: string,
  beschreibung: string,
  icon: string,
  groesse: Vorlage['groesse'],
  teil: Partial<AuswertungKachel>,
): Vorlage {
  return {
    id,
    titel,
    beschreibung,
    icon,
    groesse,
    erzeugen: () => ({
      titel,
      art: 'Auswertung',
      auswertung: { ...basis, ...teil, filter: { ...basis.filter } },
      fertig: null,
    }),
  }
}

export const auswertungsVorlagen: Vorlage[] = [
  auswertung(
    'kennzahl',
    'Kennzahl',
    'Eine Summe im Zeitraum des Dashboards',
    'pin',
    { b: 3, h: 2 },
    {
      zeitraum: 'Dashboard',
    },
  ),
  auswertung(
    'verlauf',
    'Verlauf pro Monat',
    'Balken je Monat im gewählten Jahr',
    'bar_chart',
    { b: 6, h: 5 },
    {
      gruppierung: 'Monat',
      anzeige: 'Balken',
    },
  ),
  auswertung(
    'linie',
    'Verlauf als Linie',
    'Linie je Monat im gewählten Jahr',
    'show_chart',
    { b: 6, h: 5 },
    {
      gruppierung: 'Monat',
      anzeige: 'Linie',
    },
  ),
  auswertung(
    'verteilung',
    'Verteilung',
    'Anteile je Kategorie als Ring',
    'donut_large',
    { b: 4, h: 5 },
    {
      gruppierung: 'Kategorie',
      anzeige: 'Ring',
    },
  ),
  auswertung(
    'rangliste',
    'Rangliste',
    'Die fünf größten Korrespondenten',
    'format_list_numbered',
    { b: 4, h: 5 },
    {
      gruppierung: 'Korrespondent',
      limit: 5,
      anzeige: 'Rangliste',
    },
  ),
  auswertung(
    'tabelle',
    'Tabelle',
    'Summen je Kategorie als Tabelle',
    'table',
    { b: 6, h: 5 },
    {
      gruppierung: 'Kategorie',
      anzeige: 'Tabelle',
    },
  ),
]

/** Fertigkacheln mit den Titeln aus `StandardDashboards`. */
const fertig = {
  ZuPruefenListe: { titel: 'Zu prüfen', beschreibung: 'Belege mit offenen Befunden', icon: 'fact_check', h: 5 },
  OffenUndUeberfaellig: {
    titel: 'Offen und überfällig',
    beschreibung: 'Offene Rechnungen nach Fälligkeit',
    icon: 'schedule',
    h: 5,
  },
  Skonto: { titel: 'Skonto', beschreibung: 'Skonto, das noch genutzt werden kann', icon: 'savings', h: 5 },
  AblageUndSicherung: {
    titel: 'Ablage und Sicherung',
    beschreibung: 'Stand von Ablage und Sicherung',
    icon: 'inventory_2',
    h: 5,
  },
  Preisaenderungen: {
    titel: 'Preisänderungen',
    beschreibung: 'Auffällige Preise bei Artikeln',
    icon: 'trending_up',
    h: 5,
  },
  Vorsteuer: { titel: 'Vorsteuer', beschreibung: 'Vorsteuer je Voranmeldungszeitraum', icon: 'receipt_long', h: 5 },
  DiVerbrauch: {
    titel: 'Document Intelligence',
    beschreibung: 'Verbrauch der Texterkennung',
    icon: 'memory',
    h: 3,
  },
} satisfies Record<FertigKachel, { titel: string; beschreibung: string; icon: string; h: number }>

export const fertigVorlagen: Vorlage[] = (Object.keys(fertig) as FertigKachel[]).map((art) => {
  const { titel, beschreibung, icon, h } = fertig[art]
  return {
    id: art,
    titel,
    beschreibung,
    icon,
    groesse: { b: 4, h },
    erzeugen: () => ({ titel, art: 'Fertig', auswertung: null, fertig: art }),
  }
})

/** Neue Kachel aus einer Vorlage: neue ID, links in der ersten freien Zeile. */
export function neueKachel(vorlage: Vorlage, kacheln: readonly Kachel[]): Kachel {
  return {
    id: crypto.randomUUID(),
    ...vorlage.erzeugen(),
    layout: { x: 0, y: unten(kacheln), ...vorlage.groesse },
  }
}

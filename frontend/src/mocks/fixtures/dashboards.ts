import type { AuswertungKachel, DashboardDefinition, FertigKachel, Kachel } from '@/api/typen'
import { dashboardIds, kachelIds as k } from './ids'

const basis: AuswertungKachel = {
  kennzahl: 'Brutto',
  nebenkennzahl: null,
  gruppierung: 'Keine',
  unterteilung: null,
  zeitraum: 'Dashboard',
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

type Lage = [x: number, y: number, b: number, h: number]

function auswertung(id: string, titel: string, [x, y, b, h]: Lage, teil: Partial<AuswertungKachel>): Kachel {
  return { id, titel, art: 'Auswertung', layout: { x, y, b, h }, auswertung: { ...basis, ...teil }, fertig: null }
}

function fertig(id: string, titel: string, [x, y, b, h]: Lage, art: FertigKachel): Kachel {
  return { id, titel, art: 'Fertig', layout: { x, y, b, h }, auswertung: null, fertig: art }
}

const stand = (ansicht: 'Offen' | 'Ueberfaellig'): Partial<AuswertungKachel> => ({
  nebenkennzahl: 'Anzahl',
  zeitraum: 'Gesamt',
  filter: { ...basis.filter, belegarten: ['Rechnung'], ansicht },
})

const zaehler = (ansicht: 'Inbox' | 'ZuPruefen'): Partial<AuswertungKachel> => ({
  kennzahl: 'Anzahl',
  zeitraum: 'Gesamt',
  filter: { ...basis.filter, richtung: null, ansicht },
})

const kostenProMonat: Partial<AuswertungKachel> = {
  gruppierung: 'Monat',
  zeitraum: 'Jahr',
  vergleichVorjahr: true,
  anzeige: 'Balken',
}

/** Spiegel von `StandardDashboards` (Titel, Lage, Definitionen) mit festen IDs. */
export const dashboards: DashboardDefinition[] = [
  {
    id: dashboardIds.ueberblick,
    name: 'Überblick',
    reihenfolge: 0,
    istMobil: false,
    version: 1,
    uebersprungeneKacheln: 0,
    kacheln: [
      auswertung(k.kosten, 'Kosten', [0, 0, 2, 2], { vergleichVorjahr: true }),
      auswertung(k.kostenJahr, 'Kosten im Jahr', [2, 0, 2, 2], { zeitraum: 'JahrBisStichtag', vergleichVorjahr: true }),
      auswertung(k.offen, 'Offen', [4, 0, 2, 2], stand('Offen')),
      auswertung(k.ueberfaellig, 'Überfällig', [6, 0, 2, 2], stand('Ueberfaellig')),
      auswertung(k.inbox, 'Inbox', [8, 0, 2, 2], zaehler('Inbox')),
      auswertung(k.zuPruefen, 'Zu prüfen', [10, 0, 2, 2], zaehler('ZuPruefen')),
      auswertung(k.kostenProMonat, 'Gesamtkosten pro Monat', [0, 2, 8, 5], {
        ...kostenProMonat,
        unterteilung: 'Kategorie',
      }),
      auswertung(k.topKorrespondenten, 'Top-Korrespondenten', [8, 2, 4, 5], {
        gruppierung: 'Korrespondent',
        zeitraum: 'Jahr',
        limit: 5,
        leereGruppeAusblenden: true,
        anzeige: 'Rangliste',
      }),
      fertig(k.zuPruefenListe, 'Zu prüfen', [0, 7, 4, 5], 'ZuPruefenListe'),
      fertig(k.offenUndUeberfaellig, 'Offen und überfällig', [4, 7, 4, 5], 'OffenUndUeberfaellig'),
      fertig(k.skonto, 'Skonto', [8, 7, 4, 5], 'Skonto'),
      fertig(k.ablage, 'Ablage und Sicherung', [0, 12, 4, 5], 'AblageUndSicherung'),
      fertig(k.preisaenderungen, 'Preisänderungen', [4, 12, 4, 5], 'Preisaenderungen'),
      fertig(k.vorsteuer, 'Vorsteuer', [8, 12, 4, 5], 'Vorsteuer'),
      fertig(k.diVerbrauch, 'Document Intelligence', [0, 17, 4, 3], 'DiVerbrauch'),
    ],
  },
  {
    id: dashboardIds.mobil,
    name: 'Mobil',
    reihenfolge: 1,
    istMobil: true,
    version: 1,
    uebersprungeneKacheln: 0,
    kacheln: [
      auswertung(k.mobilInbox, 'Inbox', [0, 0, 6, 2], zaehler('Inbox')),
      auswertung(k.mobilZuPruefen, 'Zu prüfen', [6, 0, 6, 2], zaehler('ZuPruefen')),
      auswertung(k.mobilOffen, 'Offen', [0, 2, 6, 2], stand('Offen')),
      auswertung(k.mobilUeberfaellig, 'Überfällig', [6, 2, 6, 2], stand('Ueberfaellig')),
      auswertung(k.mobilKosten, 'Gesamtkosten pro Monat', [0, 4, 12, 5], kostenProMonat),
      fertig(k.mobilZuPruefenListe, 'Zu prüfen', [0, 9, 12, 5], 'ZuPruefenListe'),
    ],
  },
]

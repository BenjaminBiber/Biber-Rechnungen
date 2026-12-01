import { HttpResponse } from 'msw'
import type { AuswertungAbfrage, AuswertungErgebnis, AuswertungZeile } from '@/api/typen'
import { db } from '../db'
import { jsonKoerper, route, type Route } from './gemeinsam'

const monatsnamen = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
]

const zeile = (
  teil: Partial<AuswertungZeile> & Pick<AuswertungZeile, 'schluessel' | 'bezeichnung' | 'wert'>,
): AuswertungZeile => ({
  id: null,
  farbe: null,
  logo: null,
  nebenwert: null,
  vorjahr: null,
  anzahlBelege: 0,
  teile: [],
  ...teil,
})

/**
 * Vereinfachte Engine des Mocks: Kosten pro Monat, Top-Korrespondenten und die Kosten-Kennzahl des Designs.
 * Rechnet aus den Dashboard-Fixtures, damit Vorschau und festes Dashboard im Mock dieselben Zahlen zeigen.
 */
export function auswertung({ kachel, jahr }: AuswertungAbfrage): AuswertungErgebnis {
  const dashboard = db.dashboard
  const jahrText = String(jahr ?? new Date().getFullYear())
  let zeilen: AuswertungZeile[]
  if (kachel.gruppierung === 'Monat') {
    zeilen = dashboard.kostenProMonat.map((m) =>
      zeile({
        schluessel: m.monat,
        bezeichnung: `${monatsnamen[Number(m.monat.slice(5)) - 1]} ${m.monat.slice(0, 4)}`,
        wert: m.summe,
        vorjahr: kachel.vergleichVorjahr ? m.summeVorjahr : null,
        teile: kachel.unterteilung
          ? m.nachKategorie.map((k) => ({
              schluessel: k.kategorie?.id ?? 'ohne',
              bezeichnung: k.kategorie?.name ?? 'Ohne Kategorie',
              id: k.kategorie?.id ?? null,
              farbe: k.farbe,
              wert: k.summe,
            }))
          : [],
      }),
    )
  } else if (kachel.gruppierung === 'Korrespondent') {
    zeilen = dashboard.topKorrespondenten.slice(0, kachel.limit ?? undefined).map((t) =>
      zeile({
        schluessel: t.korrespondent.id,
        bezeichnung: t.korrespondent.name,
        id: t.korrespondent.id,
        logo: t.logo,
        wert: t.summe,
        anzahlBelege: t.anzahlBelege,
      }),
    )
  } else if (kachel.gruppierung === 'Keine') {
    zeilen = [
      zeile({
        schluessel: 'gesamt',
        bezeichnung: 'Gesamt',
        wert: dashboard.kosten.betrag ?? 0,
        anzahlBelege: dashboard.kosten.anzahl,
      }),
    ]
  } else {
    zeilen = []
  }
  const summe = zeilen.reduce((s, z) => s + z.wert, 0)
  return {
    zeitraum: {
      von: `${jahrText}-01-01`,
      bis: `${jahrText}-12-31`,
      bezeichnung: jahrText,
      vergleichsbezeichnung: null,
    },
    zeilen,
    summe,
    summeVorjahr: null,
    aenderungProzent: kachel.vergleichVorjahr ? dashboard.kosten.aenderungProzent : null,
    anzahlBelege: zeilen.reduce((s, z) => s + z.anzahlBelege, 0),
    mehrfachzuordnung: kachel.gruppierung === 'Tag',
    hinweise: [],
  }
}

export const auswertungRouten: Route[] = [
  route('post', '/api/auswertung/abfrage', 'Lesen', async ({ request }) =>
    HttpResponse.json(auswertung(await jsonKoerper<AuswertungAbfrage>(request))),
  ),
]

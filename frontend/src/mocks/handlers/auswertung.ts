import { HttpResponse } from 'msw'
import type {
  AuswertungAbfrage,
  AuswertungErgebnis,
  AuswertungsZeitraum,
  AuswertungZeile,
  AuswertungZeitraum,
  DashboardKennzahl,
  DashboardZeitraum,
} from '@/api/typen'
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
const monatskurz = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

const zwei = (n: number) => String(n).padStart(2, '0')
const iso = (j: number, m: number, t: number) => `${j}-${zwei(m)}-${zwei(t)}`
const letzterTag = (j: number, m: number) => new Date(Date.UTC(j, m, 0)).getUTCDate()

type Aufgeloest = AuswertungsZeitraum & { art: Exclude<AuswertungZeitraum, 'Dashboard'> }

/**
 * Spiegel von `AuswertungsZeit.Aufloesen` (Backend): „Dashboard“ folgt dem Umschalter. Stichtag ist der übergebene
 * Bezugszeitpunkt (höchstens heute), sonst heute im laufenden Jahr, der 31.12. (vergangen) bzw. der 1.1. (künftig).
 * „Heute“ ist das lokale Datum.
 */
export function zeitraumAufloesen(
  zeitraum: AuswertungZeitraum,
  dashboard: DashboardZeitraum,
  jahr: number,
  heute = new Date(),
  stichtag?: string | null,
): Aufgeloest {
  const art = zeitraum === 'Dashboard' ? dashboard : zeitraum
  const [j, m, t] = stichtagTeile(jahr, heute, stichtag)
  return aufloesenAb(art, j, m, t)
}

/** Stichtag als [Jahr, Monat, Tag] wie `AuswertungsZeit.Stichtag`. */
function stichtagTeile(jahr: number, heute: Date, stichtag?: string | null): [number, number, number] {
  const heuteIso = iso(heute.getFullYear(), heute.getMonth() + 1, heute.getDate())
  if (stichtag) {
    const tag = stichtag < heuteIso ? stichtag : heuteIso
    return [Number(tag.slice(0, 4)), Number(tag.slice(5, 7)), Number(tag.slice(8, 10))]
  }
  const heuteJahr = heute.getFullYear()
  return jahr === heuteJahr
    ? [jahr, heute.getMonth() + 1, heute.getDate()]
    : jahr < heuteJahr
      ? [jahr, 12, 31]
      : [jahr, 1, 1]
}

function aufloesenAb(art: Aufgeloest['art'] | DashboardZeitraum, j: number, m: number, t: number): Aufgeloest {
  switch (art) {
    case 'Monat':
      return {
        art,
        von: iso(j, m, 1),
        bis: iso(j, m, letzterTag(j, m)),
        bezeichnung: `${monatsnamen[m - 1]} ${j}`,
        vergleichsbezeichnung: `${monatskurz[m - 1]} ${j - 1}`,
      }
    case 'Quartal': {
      const q = Math.floor((m - 1) / 3) + 1
      return {
        art,
        von: iso(j, q * 3 - 2, 1),
        bis: iso(j, q * 3, letzterTag(j, q * 3)),
        bezeichnung: `Q${q} ${j}`,
        vergleichsbezeichnung: `Q${q} ${j - 1}`,
      }
    }
    case 'Jahr':
    case 'Vorjahr': {
      const jj = art === 'Jahr' ? j : j - 1
      return { art, von: iso(jj, 1, 1), bis: iso(jj, 12, 31), bezeichnung: `${jj}`, vergleichsbezeichnung: `${jj - 1}` }
    }
    case 'JahrBisStichtag': {
      const bereich = m === 1 ? 'Jan' : `Jan–${monatskurz[m - 1]}`
      return {
        art,
        von: iso(j, 1, 1),
        bis: iso(j, m, t),
        bezeichnung: `${bereich} ${j}`,
        vergleichsbezeichnung: `${bereich} ${j - 1}`,
      }
    }
    case 'Letzte12Monate': {
      const start = new Date(Date.UTC(j, m - 12, 1))
      const [vj, vm] = [start.getUTCFullYear(), start.getUTCMonth() + 1]
      const spanne = (a: number, b: number) => `${monatskurz[vm - 1]} ${a} – ${monatskurz[m - 1]} ${b}`
      return {
        art,
        von: iso(vj, vm, 1),
        bis: iso(j, m, letzterTag(j, m)),
        bezeichnung: spanne(vj, j),
        vergleichsbezeichnung: spanne(vj - 1, j - 1),
      }
    }
    default:
      return { art: 'Gesamt', von: null, bis: null, bezeichnung: 'Gesamt', vergleichsbezeichnung: null }
  }
}

/** Monatsschlüssel „JJJJ-MM“ von `von` bis `bis` (beide ISO-Daten). */
function monateZwischen(von: string, bis: string): string[] {
  const monate: string[] = []
  let j = Number(von.slice(0, 4))
  let m = Number(von.slice(5, 7))
  const ende = bis.slice(0, 7)
  while (`${j}-${zwei(m)}` <= ende) {
    monate.push(`${j}-${zwei(m)}`)
    if (m === 12) {
      j += 1
      m = 1
    } else m += 1
  }
  return monate
}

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
 * Die Kennzahl des festen Dashboards, die einer Zahl-Kachel ohne Gruppierung entspricht. Abkürzung des Mocks: Die
 * Werte kommen aus der Fixture des festen Dashboards (Monats- bzw. Jahreswert), nicht aus den Belegen – Tests dürfen
 * daraus keine Gleichheit mit `/api/dashboard` folgern.
 */
function kennzahlFuer({ kachel }: AuswertungAbfrage, zeitraum: Aufgeloest): DashboardKennzahl {
  const dashboard = db.dashboard
  switch (kachel.filter.ansicht) {
    case 'Offen':
      return dashboard.offen
    case 'Ueberfaellig':
      return dashboard.ueberfaellig
    case 'Inbox':
      return dashboard.inbox
    case 'ZuPruefen':
      return dashboard.zuPruefen
    default:
      return zeitraum.art === 'Jahr' || zeitraum.art === 'JahrBisStichtag' ? dashboard.kostenJahr : dashboard.kosten
  }
}

/**
 * Spiegel von `AuswertungsZeit.VerlaufMonate` und `AuswertungsAbfrage.VerlaufAsync`: Jahr, Vorjahr und „Jahr bis
 * Stichtag“ laufen aufgelaufen von Januar bis zum Stichtagsmonat, alle anderen Zeiträume über die 12 Monate bis dahin;
 * „Gesamt“ hat keinen Verlauf. Werte nur für Kosten (Monatssummen der Fixture, 2025 aus dem Vorjahreswert); für
 * Bestände und Belegzahlen hat die Fixture keine Monatswerte, dort fehlt die Kurve.
 */
function verlaufFuer(
  { kachel }: AuswertungAbfrage,
  zeitraum: Aufgeloest,
  [sj, sm]: [number, number, number],
): AuswertungErgebnis['verlauf'] {
  const bestand = kachel.filter.ansicht && kachel.filter.ansicht !== 'Alle'
  if (zeitraum.art === 'Gesamt' || !zeitraum.bis || bestand || kachel.kennzahl === 'Anzahl') return null
  const bis = Math.min(Number(zeitraum.bis.slice(0, 4)) * 12 + Number(zeitraum.bis.slice(5, 7)) - 1, sj * 12 + sm - 1)
  const aufgelaufen = zeitraum.art === 'Jahr' || zeitraum.art === 'Vorjahr' || zeitraum.art === 'JahrBisStichtag'
  const von = aufgelaufen ? Math.floor(bis / 12) * 12 : bis - 11
  const monate = new Map(db.dashboard.kostenProMonat.map((m) => [Number(m.monat.slice(5)), m]))
  let summe = 0
  const punkte: { monat: string; wert: number }[] = []
  for (let i = von; i <= bis; i++) {
    const [j, m] = [Math.floor(i / 12), (i % 12) + 1]
    const fixture = monate.get(m)
    const wert = j === 2026 ? fixture?.summe : j === 2025 ? fixture?.summeVorjahr : undefined
    if (wert == null) return null
    summe = aufgelaufen ? summe + wert : wert
    punkte.push({ monat: `${j}-${zwei(m)}`, wert: summe })
  }
  return { aufgelaufen, punkte }
}

/**
 * Vereinfachte Engine des Mocks: Kosten pro Monat, Top-Korrespondenten und die Kennzahlen des festen Dashboards.
 * Der Zeitraum wird wie im Backend aufgelöst (Grenzen und Bezeichnungen), damit der Linkbau testbar ist; die Werte
 * stammen aus den Dashboard-Fixtures.
 */
export function auswertung(abfrage: AuswertungAbfrage, heute = new Date()): AuswertungErgebnis {
  const { kachel } = abfrage
  const dashboard = db.dashboard
  const jahr = abfrage.jahr ?? heute.getFullYear()
  const aufgeloest = zeitraumAufloesen(kachel.zeitraum, abfrage.zeitraum, jahr, heute, abfrage.stichtag)
  const { art, ...zeitraum } = aufgeloest
  const vergleich = kachel.vergleichVorjahr && art !== 'Gesamt'
  const ergebnisZeitraum: AuswertungsZeitraum = {
    ...zeitraum,
    vergleichsbezeichnung: vergleich ? zeitraum.vergleichsbezeichnung : null,
  }
  if (kachel.gruppierung === 'Keine') {
    const kennzahl = kennzahlFuer(abfrage, aufgeloest)
    const anzahl = kachel.kennzahl === 'Anzahl'
    const wert = anzahl ? kennzahl.anzahl : (kennzahl.betrag ?? 0)
    return {
      zeitraum: ergebnisZeitraum,
      zeilen: [
        zeile({
          schluessel: 'gesamt',
          bezeichnung: 'Gesamt',
          wert,
          nebenwert: kachel.nebenkennzahl === 'Anzahl' ? kennzahl.anzahl : null,
          anzahlBelege: kennzahl.anzahl,
        }),
      ],
      summe: wert,
      summeVorjahr: null,
      aenderungProzent: vergleich ? kennzahl.aenderungProzent : null,
      anzahlBelege: kennzahl.anzahl,
      mehrfachzuordnung: false,
      hinweise: [],
      verlauf:
        kachel.anzeige === 'Zahl'
          ? verlaufFuer(abfrage, aufgeloest, stichtagTeile(jahr, heute, abfrage.stichtag))
          : null,
    }
  }
  let zeilen: AuswertungZeile[]
  if (kachel.gruppierung === 'Monat') {
    // Monate des aufgelösten Zeitraums; die Werte je Kalendermonat stammen aus der Fixture (Jahr 2026).
    const nachMonat = new Map(dashboard.kostenProMonat.map((m) => [Number(m.monat.slice(5)), m]))
    const schluessel =
      zeitraum.von && zeitraum.bis
        ? monateZwischen(zeitraum.von, zeitraum.bis)
        : dashboard.kostenProMonat.map((m) => m.monat)
    zeilen = schluessel.map((s) => {
      const m = nachMonat.get(Number(s.slice(5)))
      return zeile({
        schluessel: s,
        bezeichnung: `${monatsnamen[Number(s.slice(5)) - 1]} ${s.slice(0, 4)}`,
        wert: m?.summe ?? 0,
        vorjahr: kachel.vergleichVorjahr ? (m?.summeVorjahr ?? 0) : null,
        anzahlBelege: m && m.summe !== 0 ? 1 : 0,
        teile:
          kachel.unterteilung && m
            ? m.nachKategorie.map((k) => ({
                schluessel: k.kategorie?.id ?? 'ohne',
                bezeichnung: k.kategorie?.name ?? 'Ohne Kategorie',
                id: k.kategorie?.id ?? null,
                farbe: k.farbe,
                wert: k.summe,
              }))
            : [],
      })
    })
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
  } else {
    zeilen = []
  }
  const summe = zeilen.reduce((s, z) => s + z.wert, 0)
  return {
    zeitraum: ergebnisZeitraum,
    zeilen,
    summe,
    summeVorjahr: null,
    aenderungProzent: vergleich ? dashboard.kosten.aenderungProzent : null,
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

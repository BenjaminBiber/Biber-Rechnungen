import type { DiAnalyse, DiBereich, DiFeld, DiTabelle, DiZeile } from '@/api/typen'
import { belegIds } from './ids'

/*
 * DI-Analyse für Beleg b2 wie aus GET /api/belege/{id}/di-analyse. Koordinaten auf 0..1 der Seite; die Textzeilen
 * liegen auf dem Text der Mock-PDF (`mocks/dateien`, A4 595 × 842 pt), Felder und Tabelle stehen frei darunter.
 */

const runden = (n: number) => Math.round(n * 100_000) / 100_000

/** Rechteck als Polygon, im Uhrzeigersinn ab oben links. */
function bereich(x: number, y: number, breite: number, hoehe: number, seite = 1): DiBereich {
  return {
    seite,
    polygon: [
      { x: runden(x), y: runden(y) },
      { x: runden(x + breite), y: runden(y) },
      { x: runden(x + breite), y: runden(y + hoehe) },
      { x: runden(x), y: runden(y + hoehe) },
    ],
  }
}

function feld(
  name: string,
  pfad: string,
  typ: string,
  wert: string | null,
  konfidenz: number | null,
  bereiche: DiBereich[],
  weiteres: Partial<DiFeld> = {},
): DiFeld {
  return {
    name,
    pfad,
    typ,
    text: wert,
    wert,
    wertDetails: [],
    konfidenz,
    bereiche,
    verwendetFuer: null,
    kinder: [],
    ...weiteres,
  }
}

const deutsch = (betrag: number) =>
  betrag.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Betrag wie aus der Projektion: Wert `264.00 EUR`, Text `264,00 €`, Bestandteile wie bei DI. */
function geld(
  name: string,
  pfad: string,
  betrag: number,
  konfidenz: number,
  bereiche: DiBereich[],
  weiteres: Partial<DiFeld> = {},
): DiFeld {
  return feld(name, pfad, 'currency', `${betrag.toFixed(2)} EUR`, konfidenz, bereiche, {
    text: `${deutsch(betrag)} €`,
    wertDetails: [
      { schluessel: 'Amount', wert: String(betrag) },
      { schluessel: 'CurrencyCode', wert: 'EUR' },
      { schluessel: 'CurrencySymbol', wert: '€' },
    ],
    ...weiteres,
  })
}

/** Eintrag `Items[i]` in der Tabellenzeile ab `y`, Unterfelder in den Spalten der Tabelle. */
function position(
  i: number,
  bezeichnung: string,
  menge: number,
  einzelpreis: number,
  gesamt: number,
  y: number,
): DiFeld {
  const pfad = `Items[${i}]`
  return feld(`[${i}]`, pfad, 'dictionary', null, 0.9, [bereich(0.121, y, 0.758, 0.03)], {
    text: `${bezeichnung} ${menge} ${deutsch(einzelpreis)} ${deutsch(gesamt)}`,
    verwendetFuer: 'Position',
    kinder: [
      geld('Amount', `${pfad}.Amount`, gesamt, 0.9, [bereich(0.78, y, 0.099, 0.03)], {
        verwendetFuer: 'Position: Gesamt',
      }),
      feld('Description', `${pfad}.Description`, 'string', bezeichnung, 0.92, [bereich(0.121, y, 0.399, 0.03)], {
        verwendetFuer: 'Position: Bezeichnung',
      }),
      feld('Quantity', `${pfad}.Quantity`, 'number', String(menge), 0.95, [bereich(0.52, y, 0.12, 0.03)], {
        verwendetFuer: 'Position: Menge',
      }),
      geld('UnitPrice', `${pfad}.UnitPrice`, einzelpreis, 0.89, [bereich(0.64, y, 0.14, 0.03)], {
        verwendetFuer: 'Position: Einzelpreis',
      }),
    ],
  })
}

/** Spaltengrenzen der Positionstabelle. */
const spalten = [0.121, 0.52, 0.64, 0.78, 0.879]

const tabellenText = [
  ['Bezeichnung', 'Menge', 'Einzelpreis', 'Gesamt'],
  ['Kopierpapier A4, 80 g/m²', '5', '24,90', '124,50'],
  ['Toner schwarz TN-2420', '1', '97,35', '97,35'],
]

const tabelle: DiTabelle = {
  zeilen: 3,
  spalten: 4,
  bereiche: [bereich(0.121, 0.37, 0.758, 0.09)],
  zellen: tabellenText.flatMap((zeile, z) =>
    zeile.map((text, s) => ({
      zeile: z,
      spalte: s,
      zeilenSpan: 1,
      spaltenSpan: 1,
      art: z === 0 ? 'columnHeader' : 'content',
      text,
      bereiche: [bereich(spalten[s], 0.37 + z * 0.03, spalten[s + 1] - spalten[s], 0.03)],
    })),
  ),
}

const zeilen: DiZeile[] = [
  { text: 'Beispielbeleg', seite: 1, polygon: bereich(0.121, 0.075, 0.25, 0.028).polygon },
  { text: 'Biber-Rechnungen Mock', seite: 1, polygon: bereich(0.121, 0.122, 0.21, 0.014).polygon },
]

/** Analyse von b2 (Bürowelt Krämer KG, 2026-48817); Summen und Positionen passen zum Beleg. */
export const b2Analyse: DiAnalyse = {
  analysiertAm: '2026-11-19T07:16:00Z',
  modell: 'prebuilt-invoice',
  apiVersion: '2024-11-30',
  konfidenzSchwelle: 0.8,
  seiten: [{ nummer: 1, breite: 8.2639, hoehe: 11.6944, einheit: 'inch', winkel: 0 }],
  felder: [
    feld('InvoiceId', 'InvoiceId', 'string', '2026-48817', 0.97, [bereich(0.62, 0.18, 0.2, 0.02)], {
      verwendetFuer: 'Rechnungsnummer',
    }),
    feld('InvoiceDate', 'InvoiceDate', 'date', '2026-11-19', 0.95, [bereich(0.62, 0.205, 0.2, 0.02)], {
      text: '19.11.2026',
      verwendetFuer: 'Rechnungsdatum',
    }),
    geld('SubTotal', 'SubTotal', 221.85, 0.93, [bereich(0.78, 0.48, 0.099, 0.02)], { verwendetFuer: 'Netto' }),
    geld('TotalTax', 'TotalTax', 42.15, 0.92, [bereich(0.78, 0.505, 0.099, 0.02)], { verwendetFuer: 'Steuer' }),
    geld('InvoiceTotal', 'InvoiceTotal', 264, 0.74, [bereich(0.78, 0.53, 0.099, 0.02)], {
      verwendetFuer: 'Brutto, Währung',
    }),
    feld('Items', 'Items', 'list', null, null, [], {
      verwendetFuer: 'Positionen',
      kinder: [
        position(0, 'Kopierpapier A4, 80 g/m²', 5, 24.9, 124.5, 0.4),
        position(1, 'Toner schwarz TN-2420', 1, 97.35, 97.35, 0.43),
      ],
    }),
    feld('VendorName', 'VendorName', 'string', 'Bürowelt Krämer KG', 0.96, [bereich(0.121, 0.075, 0.27, 0.025)], {
      verwendetFuer: 'Aussteller',
    }),
    feld(
      'VendorAddress',
      'VendorAddress',
      'address',
      'Gewerbestraße 14, 79108 Freiburg, DEU',
      0.9,
      [bereich(0.121, 0.1, 0.27, 0.04)],
      {
        text: 'Gewerbestraße 14 79108 Freiburg',
        wertDetails: [
          { schluessel: 'HouseNumber', wert: '14' },
          { schluessel: 'Road', wert: 'Gewerbestraße' },
          { schluessel: 'PostalCode', wert: '79108' },
          { schluessel: 'City', wert: 'Freiburg' },
          { schluessel: 'CountryRegion', wert: 'DEU' },
          { schluessel: 'StreetAddress', wert: 'Gewerbestraße 14' },
        ],
        verwendetFuer: 'Anschrift Aussteller',
      },
    ),
    feld('CustomerId', 'CustomerId', 'string', 'K-10442', 0.88, [bereich(0.62, 0.23, 0.2, 0.02)]),
    feld('PurchaseOrder', 'PurchaseOrder', 'string', 'BE-2211', 0.41, []),
  ],
  tabellen: [tabelle],
  zeilen,
}

/** Gespeicherte Analysen je Beleg-Id; Belege ohne Eintrag liefern 404. */
export const diAnalysen: Record<string, DiAnalyse> = { [belegIds.b2]: b2Analyse }

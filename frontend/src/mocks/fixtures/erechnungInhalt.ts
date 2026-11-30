import type { BelegDetail, ERechnungAnhang, ERechnungInhalt, ERechnungKnoten } from '@/api/typen'

type Begriff = [id: string, bezeichnung: string]

/** Kurzform eines Knotens; Pfade und Indizes ergänzt `baueKnoten` wie KoSIT `xr:src-path`. */
export interface KnotenBau {
  name: string
  wert?: string
  begriffe?: Begriff[]
  verwendetFuer?: string
  attribute?: Array<[name: string, wert: string, begriffe?: Begriff[]]>
  anhang?: ERechnungAnhang
  kinder?: KnotenBau[]
}

const begriffe = (liste: Begriff[] = []) => liste.map(([id, bezeichnung]) => ({ id, bezeichnung }))

export function baueKnoten(bau: KnotenBau, elternPfad = '', index?: number): ERechnungKnoten {
  const pfad = `${elternPfad}/${bau.name}${index ? `[${index}]` : ''}`
  const kinder = bau.kinder ?? []
  const anzahl = new Map<string, number>()
  for (const k of kinder) anzahl.set(k.name, (anzahl.get(k.name) ?? 0) + 1)
  const gesehen = new Map<string, number>()
  return {
    pfad,
    name: bau.name,
    wert: kinder.length > 0 || bau.anhang ? null : (bau.wert ?? ''),
    attribute: (bau.attribute ?? []).map(([name, wert, b]) => ({ name, wert, begriffe: begriffe(b) })),
    begriffe: begriffe(bau.begriffe),
    verwendetFuer: bau.verwendetFuer ?? null,
    anhang: bau.anhang ?? null,
    kinder: kinder.map((k) => {
      const n = (gesehen.get(k.name) ?? 0) + 1
      gesehen.set(k.name, n)
      return baueKnoten(k, pfad, (anzahl.get(k.name) ?? 0) > 1 ? n : undefined)
    }),
  }
}

function zaehlen(knoten: ERechnungKnoten): number {
  return 1 + knoten.kinder.reduce((summe, k) => summe + zaehlen(k), 0)
}

const betrag = (wert: number) => wert.toFixed(2)
const datum = (iso: string) => iso.replaceAll('-', '')

/** Inhalt im CII-Aufbau aus den Daten eines Mock-Belegs; `null` ohne eingebettete XML. */
export function erechnungInhalt(beleg: BelegDetail): ERechnungInhalt | null {
  const xml = beleg.dateien.find((d) => d.rolle === 'EingebettetesXml')
  if (!beleg.istERechnung || !xml) return null
  const eur: [string, string] = ['currencyID', beleg.waehrung]
  const wurzel = baueKnoten({
    name: 'rsm:CrossIndustryInvoice',
    kinder: [
      {
        name: 'rsm:ExchangedDocumentContext',
        begriffe: [['BG-2', 'Prozesssteuerung']],
        kinder: [
          {
            name: 'ram:GuidelineSpecifiedDocumentContextParameter',
            kinder: [
              {
                name: 'ram:ID',
                wert: 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
                begriffe: [['BT-24', 'Spezifikationskennung']],
              },
            ],
          },
        ],
      },
      {
        name: 'rsm:ExchangedDocument',
        kinder: [
          {
            name: 'ram:ID',
            wert: beleg.rechnungsnummer ?? '',
            begriffe: [['BT-1', 'Rechnungsnummer']],
            verwendetFuer: 'Rechnungsnummer',
          },
          {
            name: 'ram:TypeCode',
            wert: '380',
            begriffe: [['BT-3', 'Code für den Rechnungstyp']],
            verwendetFuer: 'Belegart',
          },
          {
            name: 'ram:IssueDateTime',
            kinder: [
              {
                name: 'udt:DateTimeString',
                wert: datum(beleg.rechnungsdatum ?? ''),
                attribute: [['format', '102']],
                begriffe: [['BT-2', 'Rechnungsdatum']],
                verwendetFuer: 'Rechnungsdatum',
              },
            ],
          },
        ],
      },
      {
        name: 'rsm:SupplyChainTradeTransaction',
        kinder: [
          ...beleg.positionen.map((p): KnotenBau => ({
            name: 'ram:IncludedSupplyChainTradeLineItem',
            begriffe: [['BG-25', 'Rechnungsposition']],
            verwendetFuer: 'Positionen',
            kinder: [
              {
                name: 'ram:AssociatedDocumentLineDocument',
                kinder: [
                  {
                    name: 'ram:LineID',
                    wert: String(p.nr),
                    begriffe: [['BT-126', 'Kennung der Rechnungsposition']],
                    verwendetFuer: 'Position: Nr.',
                  },
                ],
              },
              {
                name: 'ram:SpecifiedTradeProduct',
                begriffe: [['BG-31', 'Artikelinformationen']],
                kinder: [
                  {
                    name: 'ram:Name',
                    wert: p.text,
                    begriffe: [['BT-153', 'Artikelname']],
                    verwendetFuer: 'Position: Bezeichnung',
                  },
                ],
              },
              {
                name: 'ram:SpecifiedLineTradeDelivery',
                kinder: [
                  {
                    name: 'ram:BilledQuantity',
                    wert: String(p.menge ?? 1),
                    attribute: [['unitCode', p.einheit ?? 'C62', [['BT-130', 'Einheit']]]],
                    begriffe: [['BT-129', 'Menge']],
                    verwendetFuer: 'Position: Menge',
                  },
                ],
              },
              {
                name: 'ram:SpecifiedLineTradeSettlement',
                kinder: [
                  {
                    name: 'ram:SpecifiedTradeSettlementLineMonetarySummation',
                    kinder: [
                      {
                        name: 'ram:LineTotalAmount',
                        wert: betrag(p.gesamt),
                        begriffe: [['BT-131', 'Nettobetrag der Rechnungsposition']],
                        verwendetFuer: 'Position: Gesamt',
                      },
                    ],
                  },
                ],
              },
            ],
          })),
          {
            name: 'ram:ApplicableHeaderTradeAgreement',
            kinder: [
              {
                name: 'ram:SellerTradeParty',
                begriffe: [['BG-4', 'Verkäufer']],
                verwendetFuer: 'Aussteller',
                kinder: [
                  {
                    name: 'ram:Name',
                    wert: beleg.korrespondent?.name ?? '',
                    begriffe: [['BT-27', 'Name']],
                    verwendetFuer: 'Aussteller: Name',
                  },
                ],
              },
              {
                name: 'ram:AdditionalReferencedDocument',
                begriffe: [['BG-24', 'Rechnungsbegründende Unterlagen']],
                kinder: [
                  {
                    name: 'ram:IssuerAssignedID',
                    wert: 'LS-4711',
                    begriffe: [['BT-122', 'Kennung der rechnungsbegründenden Unterlage']],
                  },
                  {
                    name: 'ram:AttachmentBinaryObject',
                    attribute: [
                      ['mimeCode', 'application/pdf'],
                      ['filename', 'lieferschein.pdf'],
                    ],
                    begriffe: [['BT-125', 'Anhangsdokument']],
                    anhang: { bytes: 48_213, dateiname: 'lieferschein.pdf', mimeType: 'application/pdf' },
                  },
                ],
              },
            ],
          },
          {
            name: 'ram:ApplicableHeaderTradeSettlement',
            kinder: [
              {
                name: 'ram:InvoiceCurrencyCode',
                wert: beleg.waehrung,
                begriffe: [['BT-5', 'Code für die Rechnungswährung']],
                verwendetFuer: 'Währung',
              },
              {
                name: 'ram:SpecifiedTradeSettlementHeaderMonetarySummation',
                begriffe: [['BG-22', 'Gesamtbeträge']],
                kinder: [
                  {
                    name: 'ram:TaxBasisTotalAmount',
                    wert: betrag(beleg.netto ?? 0),
                    begriffe: [['BT-109', 'Summe ohne Umsatzsteuer']],
                    verwendetFuer: 'Netto',
                  },
                  {
                    name: 'ram:TaxTotalAmount',
                    wert: betrag(beleg.steuer ?? 0),
                    attribute: [eur],
                    begriffe: [['BT-110', 'Summe Umsatzsteuer']],
                    verwendetFuer: 'Steuer',
                  },
                  {
                    name: 'ram:GrandTotalAmount',
                    wert: betrag(beleg.brutto ?? 0),
                    begriffe: [['BT-112', 'Gesamtbetrag einschließlich Umsatzsteuer']],
                    verwendetFuer: 'Brutto',
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  })
  return {
    syntax: 'Cii',
    profil: 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
    datei: xml.pfad.split('/').pop() ?? 'rechnung.xml',
    rolle: 'EingebettetesXml',
    beschriftung: 'Vollstaendig',
    elemente: zaehlen(wurzel),
    wurzel,
  }
}

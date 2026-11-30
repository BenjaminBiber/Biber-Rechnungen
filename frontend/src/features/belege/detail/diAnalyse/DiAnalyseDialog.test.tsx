import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/mocks/db'
import { b2Analyse } from '@/mocks/fixtures/diAnalysen'
import { szenario } from '@/mocks/szenarien'
import { b2, kopfGeladen, pdfMock, renderBelegDetail } from '../testHilfe'

vi.mock('react-pdf', () => import('../testHilfe').then((m) => m.reactPdfMock))

const TITEL = 'Erkannte Felder auf dem Beleg'

/** Öffnet die Großansicht von b2 über die Panel-Aktion und wartet, bis die Analyse geladen ist. */
async function oeffnen() {
  const app = renderBelegDetail()
  await kopfGeladen()
  const panel = screen.getByRole('complementary', { name: 'Original' })
  await app.nutzer.click(within(panel).getByRole('button', { name: TITEL }))
  const dialog = await screen.findByRole('dialog', { name: TITEL })
  return { ...app, dialog }
}

const geladen = (dialog: HTMLElement) => within(dialog).findByRole('list', { name: 'Felder' })
const kachel = (dialog: HTMLElement, schluessel: string) =>
  dialog.querySelector<SVGPolygonElement>(`[data-kachel="${schluessel}"]`)
const kachelSchluessel = (dialog: HTMLElement) =>
  [...dialog.querySelectorAll('[data-kachel]')].map((k) => k.getAttribute('data-kachel'))
const eintrag = (dialog: HTMLElement, schluessel: string) =>
  dialog.querySelector<HTMLButtonElement>(`button[data-schluessel="${schluessel}"]`)
const eintraege = (dialog: HTMLElement) =>
  [...within(dialog).getByRole('list', { name: 'Felder' }).querySelectorAll('[data-schluessel]')].map((e) =>
    e.getAttribute('data-schluessel'),
  )
const details = (dialog: HTMLElement) => within(dialog).getByRole('region', { name: 'Details' })

describe('Großansicht „Erkannte Felder auf dem Beleg“', () => {
  beforeEach(() => {
    pdfMock.seiten = 1
  })

  it('zeigt Kopf, Blatt mit Kacheln und die Felder mit Kurzwert, Konfidenz und Zuordnung', async () => {
    const { dialog } = await oeffnen()
    await geladen(dialog)
    expect(
      within(dialog).getByText('2026-11-19_2026-48817.pdf · analysiert am 19.11.2026, 08:16 · prebuilt-invoice'),
    ).toBeInTheDocument()
    expect(within(dialog).getByTestId('pdf-seite')).toHaveAttribute('data-seite', '1')
    expect(kachelSchluessel(dialog)).toEqual([
      'feld:InvoiceId',
      'feld:InvoiceDate',
      'feld:SubTotal',
      'feld:TotalTax',
      'feld:InvoiceTotal',
      'feld:Items[0]',
      'feld:Items[1]',
      'feld:VendorName',
      'feld:VendorAddress',
      'feld:CustomerId',
    ])
    expect(eintraege(dialog)).toEqual([
      'feld:InvoiceId',
      'feld:InvoiceDate',
      'feld:SubTotal',
      'feld:TotalTax',
      'feld:InvoiceTotal',
      'feld:Items',
      'feld:VendorName',
      'feld:VendorAddress',
      'feld:CustomerId',
      'feld:PurchaseOrder',
    ])
    expect(eintrag(dialog, 'feld:InvoiceId')).toHaveTextContent('InvoiceId2026-48817→ Rechnungsnummer0,97')
    expect(within(eintrag(dialog, 'feld:InvoiceId')!).getByText('0,97')).not.toHaveClass('text-orange-text')
    expect(within(eintrag(dialog, 'feld:InvoiceTotal')!).getByText('0,74')).toHaveClass('text-orange-text')
    expect(eintrag(dialog, 'feld:Items')).toHaveTextContent('2 Einträge')
    expect(eintrag(dialog, 'feld:PurchaseOrder')).toHaveTextContent('ohne Position')
    expect(details(dialog)).toHaveTextContent('Ein Element auf dem Blatt oder in der Liste wählen.')
  })

  it('wählt per Klick auf eine Kachel, klappt die Liste auf und zeigt die Unterfelder', async () => {
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)

    await nutzer.click(kachel(dialog, 'feld:Items[1]')!)
    expect(eintrag(dialog, 'feld:Items[1]')).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByRole('button', { name: 'Items zuklappen' })).toHaveAttribute('aria-expanded', 'true')
    expect(kachel(dialog, 'feld:Items[1]')).toHaveAttribute('data-gewaehlt', 'true')
    expect(kachel(dialog, 'feld:Items[1].Amount')).not.toBeNull()
    expect(details(dialog)).toHaveTextContent('Toner schwarz TN-2420')

    await nutzer.click(kachel(dialog, 'feld:Items[1].Amount')!)
    expect(eintrag(dialog, 'feld:Items[1].Amount')).toHaveAttribute('aria-pressed', 'true')
    expect(details(dialog)).toHaveTextContent('Position: Gesamt')
    expect(details(dialog)).toHaveTextContent('97.35 EUR')
  })

  it('blättert beim Klick in der Liste zur Seite des Felds und hebt dort die Kachel hervor', async () => {
    pdfMock.seiten = 2
    const vorlage = b2Analyse.felder.find((f) => f.name === 'CustomerId')!
    db.diAnalysen[b2] = {
      ...b2Analyse,
      seiten: [...b2Analyse.seiten, { ...b2Analyse.seiten[0], nummer: 2 }],
      felder: [
        ...b2Analyse.felder,
        {
          ...vorlage,
          name: 'PaymentTerm',
          pfad: 'PaymentTerm',
          text: '14 Tage netto',
          wert: '14 Tage netto',
          bereiche: [{ seite: 2, polygon: vorlage.bereiche[0].polygon }],
        },
      ],
    }
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)
    expect(within(dialog).getByText('Seite 1 / 2')).toBeInTheDocument()

    await nutzer.click(eintrag(dialog, 'feld:PaymentTerm')!)
    expect(within(dialog).getByText('Seite 2 / 2')).toBeInTheDocument()
    expect(within(dialog).getByTestId('pdf-seite')).toHaveAttribute('data-seite', '2')
    expect(kachelSchluessel(dialog)).toEqual(['feld:PaymentTerm'])
    expect(kachel(dialog, 'feld:PaymentTerm')).toHaveAttribute('data-gewaehlt', 'true')
  })

  it('grenzt die Liste mit dem Filter ein, die Kacheln bleiben', async () => {
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)
    const filter = within(dialog).getByRole('searchbox', { name: 'Filtern' })

    await nutzer.type(filter, 'Rechnungsnummer')
    expect(eintraege(dialog)).toEqual(['feld:InvoiceId'])

    await nutzer.clear(filter)
    await nutzer.type(filter, 'Toner')
    expect(eintraege(dialog)).toEqual([
      'feld:Items',
      'feld:Items[1]',
      'feld:Items[1].Amount',
      'feld:Items[1].Description',
      'feld:Items[1].Quantity',
      'feld:Items[1].UnitPrice',
    ])
    expect(kachel(dialog, 'feld:InvoiceId')).not.toBeNull()
  })

  it('tauscht mit dem Reiter die Ebene und hebt Zellen aus den Details hervor', async () => {
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)
    await nutzer.click(kachel(dialog, 'feld:InvoiceId')!)

    await nutzer.click(within(dialog).getByRole('button', { name: 'Tabellen' }))
    expect(kachelSchluessel(dialog)).toHaveLength(13)
    expect(kachelSchluessel(dialog)[0]).toBe('tabelle:0')
    expect(details(dialog)).toHaveTextContent('Ein Element auf dem Blatt oder in der Liste wählen.')

    await nutzer.click(within(dialog).getByRole('button', { name: 'Tabelle 1 · 3 × 4 · Seite 1' }))
    const tabelle = within(details(dialog)).getByRole('table', { name: 'Tabelle 1' })
    expect(
      within(tabelle)
        .getAllByRole('columnheader')
        .map((z) => z.textContent),
    ).toEqual(['Bezeichnung', 'Menge', 'Einzelpreis', 'Gesamt'])
    await nutzer.click(within(tabelle).getByRole('button', { name: 'Menge' }))
    expect(kachel(dialog, 'zelle:0:1')).toHaveAttribute('data-gewaehlt', 'true')
    expect(kachel(dialog, 'tabelle:0')).toHaveAttribute('data-gewaehlt', 'true')
    expect(within(tabelle).getByRole('button', { name: 'Menge' })).toHaveAttribute('aria-pressed', 'true')

    await nutzer.click(within(dialog).getByRole('button', { name: 'Text' }))
    expect(kachelSchluessel(dialog)).toEqual(['zeile:0', 'zeile:1'])
    expect(within(dialog).getByRole('list', { name: 'Text auf Seite 1' })).toHaveTextContent(
      'BeispielbelegBiber-Rechnungen Mock',
    )
  })

  it('kopiert Werte aus den Details', async () => {
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)
    await nutzer.click(eintrag(dialog, 'feld:InvoiceId')!)
    expect(details(dialog)).toHaveTextContent('Rechnungsnummer')

    await nutzer.click(within(details(dialog)).getByRole('button', { name: 'Wert kopieren' }))
    expect(await screen.findByText('Kopiert')).toBeInTheDocument()
    expect(await navigator.clipboard.readText()).toBe('2026-48817')
  })

  it('hebt Kachel und Listeneintrag beim Überfahren gegenseitig hervor', async () => {
    const { dialog, nutzer } = await oeffnen()
    await geladen(dialog)

    await nutzer.hover(eintrag(dialog, 'feld:InvoiceId')!)
    expect(kachel(dialog, 'feld:InvoiceId')).toHaveAttribute('data-ueber', 'true')

    await nutzer.hover(kachel(dialog, 'feld:VendorName')!)
    expect(eintrag(dialog, 'feld:VendorName')).toHaveAttribute('data-ueber', 'true')
    expect(kachel(dialog, 'feld:InvoiceId')).not.toHaveAttribute('data-ueber')
  })

  it('zeigt den Hinweis, wenn die Analyse inzwischen fehlt', async () => {
    delete db.diAnalysen[b2]
    const { dialog } = await oeffnen()
    expect(await within(dialog).findByRole('note', { name: 'Analyse fehlt' })).toBeInTheDocument()
  })

  it('meldet andere Fehler beim Laden', async () => {
    szenario.fehler('/api/belege/{id}/di-analyse', 500, 'GET')
    const { dialog } = await oeffnen()
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Die Analyse konnte nicht geladen werden.')
  })
})

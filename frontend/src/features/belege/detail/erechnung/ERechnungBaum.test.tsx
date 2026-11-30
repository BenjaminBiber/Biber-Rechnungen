import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ERechnungInhalt } from '@/api/typen'
import { baueKnoten } from '@/mocks/fixtures/erechnungInhalt'
import { renderMitApp } from '@/test/render'
import { ERechnungInhaltAnsicht } from './ERechnungBaum'

const wurzel = baueKnoten({
  name: 'rsm:CrossIndustryInvoice',
  kinder: [
    {
      name: 'rsm:ExchangedDocument',
      kinder: [
        {
          name: 'ram:ID',
          wert: 'RE-2026-0815',
          begriffe: [['BT-1', 'Rechnungsnummer']],
          verwendetFuer: 'Rechnungsnummer',
        },
        { name: 'ram:IncludedNote', kinder: [{ name: 'ram:Content', wert: 'Danke für den Auftrag' }] },
      ],
    },
    {
      name: 'ram:IncludedSupplyChainTradeLineItem',
      begriffe: [['BG-25', 'Rechnungsposition']],
      verwendetFuer: 'Positionen',
      kinder: [{ name: 'ram:BilledQuantity', wert: '2', attribute: [['unitCode', 'HUR', [['BT-130', 'Einheit']]]] }],
    },
    {
      name: 'ram:AttachmentBinaryObject',
      attribute: [['filename', 'lieferschein.pdf']],
      anhang: { bytes: 48_213, dateiname: 'lieferschein.pdf', mimeType: 'application/pdf' },
    },
  ],
})

const inhalt = (anders: Partial<ERechnungInhalt> = {}): ERechnungInhalt => ({
  syntax: 'Cii',
  profil: 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
  datei: 'factur-x.xml',
  rolle: 'EingebettetesXml',
  beschriftung: 'Vollstaendig',
  elemente: 8,
  wurzel,
  ...anders,
})

const zeile = (name: string) => screen.getByRole('button', { name: new RegExp(name) })

/** Rendert die Ansicht; der Router lädt asynchron, daher auf die Region warten. */
async function zeigen(daten = inhalt()) {
  const nutzer = userEvent.setup()
  renderMitApp(<ERechnungInhaltAnsicht inhalt={daten} />)
  await screen.findByRole('region', { name: 'Inhalt der E-Rechnung' })
  return nutzer
}

describe('ERechnungInhaltAnsicht', () => {
  it('zeigt Kopf und den Startzustand mit dem übernommenen Feld', async () => {
    await zeigen()

    const kopf = screen.getByRole('list', { name: 'Angaben zur E-Rechnung' })
    expect(kopf).toHaveTextContent('SyntaxCII')
    expect(kopf).toHaveTextContent('Elemente8')
    expect(kopf).toHaveTextContent('Quelleeingebettete XML factur-x.xml')
    expect(within(kopf).getByTitle(/xrechnung_3\.0$/)).toBeInTheDocument()
    expect(zeile('Rechnungsnummer')).toHaveTextContent('BT-1')
    expect(zeile('Rechnungsnummer')).toHaveTextContent('RE-2026-0815')
    expect(zeile('Rechnungsnummer')).toHaveTextContent('→ Rechnungsnummer')
    expect(zeile('Rechnungsposition')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ram:BilledQuantity/ })).not.toBeInTheDocument()
    expect(zeile('ram:AttachmentBinaryObject')).toHaveTextContent('Anhang · 47 KB')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('zeigt den Hinweis, wenn der Prüfdienst fehlt', async () => {
    await zeigen(inhalt({ beschriftung: 'PruefdienstNichtErreichbar' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      'Der Prüfdienst ist nicht erreichbar. Der Inhalt erscheint ohne Bezeichnungen und ohne Zuordnung zu den Feldern des Belegs.',
    )
  })

  it('klappt auf und zu und zeigt Details mit Kopierknopf', async () => {
    const nutzer = await zeigen()
    // Nach userEvent.setup(), das die Zwischenablage sonst durch eine eigene ersetzt.
    const schreiben = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: schreiben }, configurable: true })

    await nutzer.click(screen.getByRole('button', { name: 'ram:IncludedSupplyChainTradeLineItem aufklappen' }))
    await nutzer.click(zeile('ram:BilledQuantity'))
    expect(zeile('ram:BilledQuantity')).toHaveAttribute('aria-pressed', 'true')
    const details = screen.getByRole('group', { name: 'Details zu ram:BilledQuantity' })
    expect(details).toHaveTextContent(
      '/rsm:CrossIndustryInvoice/ram:IncludedSupplyChainTradeLineItem/ram:BilledQuantity',
    )
    expect(details).toHaveTextContent('@unitCode')
    expect(details).toHaveTextContent('HURBT-130 Einheit')

    await nutzer.click(within(details).getByRole('button', { name: 'Wert kopieren' }))
    expect(schreiben).toHaveBeenCalledWith('2')

    await nutzer.click(zeile('ram:BilledQuantity'))
    expect(screen.queryByRole('group', { name: /Details zu/ })).not.toBeInTheDocument()
  })

  it('filtert und klappt mit „Alle auf“/„Alle zu“', async () => {
    const nutzer = await zeigen()

    await nutzer.type(screen.getByRole('searchbox', { name: 'Filtern' }), 'danke')
    expect(zeile('ram:Content')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Rechnungsnummer/ })).not.toBeInTheDocument()

    await nutzer.clear(screen.getByRole('searchbox', { name: 'Filtern' }))
    await nutzer.type(screen.getByRole('searchbox', { name: 'Filtern' }), 'gibt es nicht')
    expect(screen.getByText('Keine Treffer.')).toBeInTheDocument()

    await nutzer.clear(screen.getByRole('searchbox', { name: 'Filtern' }))
    await nutzer.click(screen.getByRole('button', { name: 'Alle auf' }))
    expect(zeile('ram:BilledQuantity')).toBeInTheDocument()
    await nutzer.click(screen.getByRole('button', { name: 'Alle zu' }))
    expect(screen.queryByRole('button', { name: /Rechnungsnummer/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'rsm:ExchangedDocument aufklappen' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })
})

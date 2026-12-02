import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AuswertungAnzeige, AuswertungErgebnis, AuswertungKachel, AuswertungZeile } from '@/api/typen'
import { renderMitApp } from '@/test/render'
import { anzeigen } from './registry'
import { achsenText } from './typen'

const kachel = (teil: Partial<AuswertungKachel>): AuswertungKachel => ({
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
  ...teil,
})

const zeile = (teil: Partial<AuswertungZeile> & Pick<AuswertungZeile, 'schluessel' | 'bezeichnung' | 'wert'>) =>
  ({ anzahlBelege: 1, teile: [], ...teil }) satisfies AuswertungZeile

const ergebnis = (zeilen: AuswertungZeile[], teil: Partial<AuswertungErgebnis> = {}): AuswertungErgebnis => ({
  zeitraum: { von: '2026-01-01', bis: '2026-12-31', bezeichnung: '2026', vergleichsbezeichnung: '2025' },
  zeilen,
  summe: zeilen.reduce((s, z) => s + z.wert, 0),
  anzahlBelege: zeilen.reduce((s, z) => s + z.anzahlBelege, 0),
  mehrfachzuordnung: false,
  hinweise: [],
  ...teil,
})

const monate = ergebnis([
  zeile({
    schluessel: '2026-01',
    bezeichnung: 'Januar 2026',
    wert: 300,
    vorjahr: 250,
    teile: [
      { schluessel: 'k1', bezeichnung: 'Büro', farbe: '#123456', wert: 100 },
      { schluessel: 'k2', bezeichnung: 'Reise', wert: 200 },
    ],
  }),
  zeile({ schluessel: '2026-02', bezeichnung: 'Februar 2026', wert: 0, vorjahr: 10 }),
])

const korrespondenten = ergebnis([
  zeile({ schluessel: 'a', bezeichnung: 'Autohaus Brenner', id: 'kor-a', wert: 900 }),
  zeile({ schluessel: 'b', bezeichnung: 'Bürowelt', id: 'kor-b', wert: 300 }),
  zeile({ schluessel: 'sonstige', bezeichnung: 'Sonstige', wert: 50 }),
])

describe('achsenText', () => {
  const k = kachel({ gruppierung: 'Monat' })
  it('kurzer Monatsname, solange alle Zeilen in einem Kalenderjahr liegen', () => {
    const zeilen = [zeile({ schluessel: '2026-01', bezeichnung: 'Januar 2026', wert: 1 })]
    expect(achsenText(k, zeilen[0], zeilen)).toBe('Jan')
  })

  it('mit zweistelligem Jahr, wenn die Zeilen mehr als ein Kalenderjahr umfassen', () => {
    const zeilen = [
      zeile({ schluessel: '2025-12', bezeichnung: 'Dezember 2025', wert: 1 }),
      zeile({ schluessel: '2026-01', bezeichnung: 'Januar 2026', wert: 1 }),
    ]
    expect(zeilen.map((z) => achsenText(k, z, zeilen))).toEqual(['Dez 25', 'Jan 26'])
  })
})

describe('Anzeigen', () => {
  it('hat für jede Anzeigeart einen Renderer', () => {
    const arten: AuswertungAnzeige[] = ['Zahl', 'Balken', 'Linie', 'Ring', 'Rangliste', 'Tabelle']
    expect(Object.keys(anzeigen).sort()).toEqual([...arten].sort())
  })

  it('Zahl: Wert, Nebenkennzahl und Vergleich als Link in die Belegliste', async () => {
    const Zahl = anzeigen.Zahl
    renderMitApp(
      <Zahl
        titel="Offen"
        kachel={kachel({
          nebenkennzahl: 'Anzahl',
          zeitraum: 'Gesamt',
          filter: { ...kachel({}).filter, ansicht: 'Offen' },
        })}
        ergebnis={ergebnis([zeile({ schluessel: 'gesamt', bezeichnung: 'Gesamt', wert: 1234.5, nebenwert: 9 })], {
          zeitraum: { von: null, bis: null, bezeichnung: 'Gesamt' },
          aenderungProzent: null,
        })}
      />,
    )
    const link = await screen.findByRole('link', { name: /^Offen:\s?1\.234,50\s€/ })
    expect(link).toHaveTextContent('9 Belege')
    expect(link).toHaveAttribute('href', '/belege?ansicht=Offen&richtung=Eingang')
  })

  it('Balken: gestapelt mit Legende und Screenreader-Tabelle samt Vorjahr', async () => {
    const Balken = anzeigen.Balken
    renderMitApp(
      <Balken
        titel="Kosten"
        kachel={kachel({ gruppierung: 'Monat', unterteilung: 'Kategorie', anzeige: 'Balken' })}
        ergebnis={monate}
      />,
    )
    const tabelle = await screen.findByRole('table', { name: 'Kosten 2026' })
    expect(within(tabelle).getAllByRole('row')).toHaveLength(4)
    expect(within(tabelle).getByRole('columnheader', { name: 'Vorjahr' })).toBeInTheDocument()
    expect(within(tabelle).getByRole('rowheader', { name: 'Januar 2026' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Büro', 'Reise'])
  })

  it('Linie: Screenreader-Tabelle mit denselben Werten', async () => {
    const Linie = anzeigen.Linie
    renderMitApp(
      <Linie titel="Verlauf" kachel={kachel({ gruppierung: 'Monat', anzeige: 'Linie' })} ergebnis={monate} />,
    )
    const tabelle = await screen.findByRole('table', { name: 'Verlauf 2026' })
    // Januar und Summe
    expect(within(tabelle).getAllByRole('cell', { name: /^300,00\s€$/ })).toHaveLength(2)
    expect(within(tabelle).getByRole('cell', { name: /^250,00\s€$/ })).toBeInTheDocument()
  })

  it('Ring: Legende verlinkt filterbare Zeilen, „Sonstige“ nicht', async () => {
    const Ring = anzeigen.Ring
    renderMitApp(
      <Ring
        titel="Anteile"
        kachel={kachel({ gruppierung: 'Korrespondent', anzeige: 'Ring' })}
        ergebnis={korrespondenten}
      />,
    )
    const link = await screen.findByRole('link', { name: /Autohaus Brenner/ })
    expect(link.getAttribute('href')).toContain('korrespondenten=')
    expect(link.getAttribute('href')).toContain('kor-a')
    expect(screen.queryByRole('link', { name: /Sonstige/ })).not.toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Anteile 2026' })).toBeInTheDocument()
  })

  it('Rangliste: Einträge führen in die gefilterte Belegliste', async () => {
    const Rangliste = anzeigen.Rangliste
    renderMitApp(
      <Rangliste
        titel="Top"
        kachel={kachel({ gruppierung: 'Korrespondent', anzeige: 'Rangliste' })}
        ergebnis={korrespondenten}
      />,
    )
    const links = await screen.findAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual([
      expect.stringMatching(/^Autohaus Brenner900,00\s€$/),
      expect.stringMatching(/^Bürowelt300,00\s€$/),
    ])
    expect(links[1].getAttribute('href')).toMatch(/^\/belege\?.*kor-b/)
  })

  it('Ring mit negativen Werten: Hinweis und Tabelle statt Ring', async () => {
    const Ring = anzeigen.Ring
    renderMitApp(
      <Ring
        titel="Anteile"
        kachel={kachel({ gruppierung: 'Belegart', anzeige: 'Ring' })}
        ergebnis={ergebnis([
          zeile({ schluessel: 'Rechnung', bezeichnung: 'Rechnung', wert: 900 }),
          zeile({ schluessel: 'Gutschrift', bezeichnung: 'Gutschrift', wert: -120 }),
        ])}
      />,
    )
    expect(await screen.findByText('Ring nicht möglich: negative Werte')).toBeInTheDocument()
    const tabelle = screen.getByRole('table', { name: 'Anteile 2026' })
    expect(tabelle).not.toHaveClass('sr-only')
    expect(within(tabelle).getByRole('cell', { name: /^-120,00\s€$/ })).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('Ring mit mehr als 8 Teilen: die 7 größten und „Weitere“; gleichnamige Zeilen ohne Key-Warnung', async () => {
    const fehler = vi.spyOn(console, 'error').mockImplementation(() => {})
    const Ring = anzeigen.Ring
    const zeilen = Array.from({ length: 10 }, (_, i) =>
      zeile({ schluessel: `k${i}`, bezeichnung: i < 2 ? 'Gleich' : `K${i}`, id: `id-${i}`, wert: 100 - i }),
    )
    renderMitApp(
      <Ring
        titel="Anteile"
        kachel={kachel({ gruppierung: 'Korrespondent', anzeige: 'Ring' })}
        ergebnis={ergebnis(zeilen)}
      />,
    )
    const legende = await screen.findByRole('list')
    const eintraege = within(legende).getAllByRole('listitem')
    expect(eintraege).toHaveLength(8)
    expect(eintraege[7]).toHaveTextContent(/^Weitere276,00\s€$/)
    expect(within(eintraege[7]).queryByRole('link')).not.toBeInTheDocument()
    // Die Screenreader-Tabelle nennt weiter jede Zeile.
    expect(within(screen.getByRole('table', { name: 'Anteile 2026' })).getAllByRole('row')).toHaveLength(12)
    expect(fehler.mock.calls.flat().join(' ')).not.toMatch(/same key/)
    fehler.mockRestore()
  })

  it('Mehrfachzuordnung: keine Summe, dafür ein Hinweis in Tabelle und Screenreader-Tabelle', async () => {
    const hinweis = 'Ein Beleg kann in mehreren Gruppen zählen, deshalb keine Summe.'
    const tags = ergebnis(
      [
        zeile({ schluessel: 't1', bezeichnung: 'Reise', id: 't1', wert: 100 }),
        zeile({ schluessel: 't2', bezeichnung: 'Büro', id: 't2', wert: 80 }),
      ],
      { mehrfachzuordnung: true },
    )
    const Tabelle = anzeigen.Tabelle
    const { unmount } = renderMitApp(
      <Tabelle titel="Tags" kachel={kachel({ gruppierung: 'Tag', anzeige: 'Tabelle' })} ergebnis={tags} />,
    )
    const tabelle = await screen.findByRole('table', { name: 'Tags 2026' })
    expect(within(tabelle).getByText(hinweis)).toBeVisible()
    expect(within(tabelle).queryByRole('rowheader', { name: 'Summe' })).not.toBeInTheDocument()
    unmount()

    const Balken = anzeigen.Balken
    renderMitApp(<Balken titel="Tags" kachel={kachel({ gruppierung: 'Tag', anzeige: 'Balken' })} ergebnis={tags} />)
    const sr = await screen.findByRole('table', { name: 'Tags 2026' })
    expect(within(sr).getByText(hinweis)).toBeInTheDocument()
    expect(within(sr).queryByRole('rowheader', { name: 'Summe' })).not.toBeInTheDocument()
  })

  it('Durchschnitt: Fußzeile heißt „Durchschnitt“, nicht „Summe“', async () => {
    const Tabelle = anzeigen.Tabelle
    const k = kachel({ kennzahl: 'DurchschnittBrutto', gruppierung: 'Monat', anzeige: 'Tabelle' })
    const { unmount } = renderMitApp(<Tabelle titel="Schnitt" kachel={k} ergebnis={monate} />)
    const tabelle = await screen.findByRole('table', { name: 'Schnitt 2026' })
    expect(within(tabelle).getByRole('rowheader', { name: 'Durchschnitt' })).toBeInTheDocument()
    expect(within(tabelle).queryByRole('rowheader', { name: 'Summe' })).not.toBeInTheDocument()
    unmount()
    const Linie = anzeigen.Linie
    renderMitApp(<Linie titel="Schnitt" kachel={{ ...k, anzeige: 'Linie' }} ergebnis={monate} />)
    const sr = await screen.findByRole('table', { name: 'Schnitt 2026' })
    expect(within(sr).getByRole('rowheader', { name: 'Durchschnitt' })).toBeInTheDocument()
  })

  it('Screenreader-Tabelle mit Unterteilung: Teile als Spalten, vollständige Fußzeile mit Vorjahressumme', async () => {
    const Balken = anzeigen.Balken
    renderMitApp(
      <Balken
        titel="Kosten"
        kachel={kachel({ gruppierung: 'Monat', unterteilung: 'Kategorie', anzeige: 'Balken' })}
        ergebnis={{ ...monate, summeVorjahr: 260 }}
      />,
    )
    const tabelle = await screen.findByRole('table', { name: 'Kosten 2026' })
    const spalten = within(tabelle)
      .getAllByRole('columnheader')
      .map((c) => c.textContent)
    expect(spalten).toEqual(['Gruppe', 'Büro', 'Reise', 'Brutto', 'Vorjahr'])
    const januar = within(tabelle).getByRole('rowheader', { name: 'Januar 2026' }).closest('tr')!
    expect([...januar.cells].map((c) => c.textContent)).toEqual([
      'Januar 2026',
      expect.stringMatching(/^100,00\s€$/),
      expect.stringMatching(/^200,00\s€$/),
      expect.stringMatching(/^300,00\s€$/),
      expect.stringMatching(/^250,00\s€$/),
    ])
    const fuss = within(tabelle).getByRole('rowheader', { name: 'Summe' }).closest('tr')!
    expect(fuss.cells).toHaveLength(5)
    expect(fuss.cells[3]).toHaveTextContent(/^300,00\s€$/)
    expect(fuss.cells[4]).toHaveTextContent(/^260,00\s€$/)
  })

  it('Rangliste: Maßstab am größten Wert ohne „Sonstige“', async () => {
    const Rangliste = anzeigen.Rangliste
    renderMitApp(
      <Rangliste
        titel="Top"
        kachel={kachel({ gruppierung: 'Korrespondent', anzeige: 'Rangliste' })}
        ergebnis={ergebnis([
          zeile({ schluessel: 'a', bezeichnung: 'Autohaus', id: 'kor-a', wert: 400 }),
          zeile({ schluessel: 'b', bezeichnung: 'Bürowelt', id: 'kor-b', wert: 100 }),
          zeile({ schluessel: 'sonstige', bezeichnung: 'Sonstige', wert: 2000 }),
        ])}
      />,
    )
    const eintraege = await screen.findAllByRole('listitem')
    const breite = (li: HTMLElement) => li.querySelector<HTMLElement>('[style]')!.style.width
    expect(eintraege.map(breite)).toEqual(['100%', '25%', '100%'])
  })

  it('Tabelle: Teile als Spalten, Summe in der Fußzeile', async () => {
    const Tabelle = anzeigen.Tabelle
    renderMitApp(
      <Tabelle
        titel="Tabelle"
        kachel={kachel({ gruppierung: 'Monat', unterteilung: 'Kategorie', anzeige: 'Tabelle' })}
        ergebnis={monate}
      />,
    )
    const tabelle = await screen.findByRole('table', { name: 'Tabelle 2026' })
    expect(within(tabelle).getByRole('columnheader', { name: 'Büro' })).toBeInTheDocument()
    const summe = within(tabelle).getByRole('rowheader', { name: 'Summe' }).closest('tr')!
    expect(summe).toHaveTextContent(/300,00\s€/)
    expect(within(tabelle).getByRole('link', { name: 'Januar 2026' })).toHaveAttribute(
      'href',
      expect.stringContaining('von=2026-01-01'),
    )
  })
})

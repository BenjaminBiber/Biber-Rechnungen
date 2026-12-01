import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { AuswertungAnzeige, AuswertungErgebnis, AuswertungKachel, AuswertungZeile } from '@/api/typen'
import { renderMitApp } from '@/test/render'
import { anzeigen } from './registry'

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

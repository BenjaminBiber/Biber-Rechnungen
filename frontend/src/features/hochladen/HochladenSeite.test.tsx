import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { ToastBereich } from '@/components/toast'
import { db } from '@/mocks/db'
import { belegIds } from '@/mocks/fixtures/ids'
import { importVorgaenge, pipelineFertig } from '@/mocks/fixtures/import'
import { server } from '@/mocks/server'
import { szenario } from '@/mocks/szenarien'
import * as ablage from '@/pwa/warteschlange'
import { renderMitApp } from '@/test/render'
import { AktuelleVerarbeitung } from './AktuelleVerarbeitung'
import { HochladenSeite } from './HochladenSeite'
import { warteschlange, type UploadEintrag } from './uploadWarteschlange'

afterEach(() => warteschlange.zuruecksetzen())

/** Merkt sich alle Anfragen an `pfad` (Methode + Query). */
function mitschneiden(pfad: string) {
  const anfragen: { methode: string; suche: URLSearchParams }[] = []
  const hoerer = ({ request }: { request: Request }) => {
    const url = new URL(request.url)
    if (url.pathname === pfad) anfragen.push({ methode: request.method, suche: url.searchParams })
  }
  server.events.on('request:start', hoerer)
  return { anfragen, ende: () => server.events.removeListener('request:start', hoerer) }
}

const pdf = (name: string) => new File(['%PDF-1.4 Test'], name, { type: 'application/pdf' })

describe('Hochladen', () => {
  it('startet zwei Uploads mit Fortschritt; sie enden als „Fertig“ mit Link zum Beleg', async () => {
    const { anfragen, ende } = mitschneiden('/api/import/upload')
    renderMitApp(<HochladenSeite />)
    const eingabe = await screen.findByLabelText('Dateien auswählen')
    await userEvent.upload(eingabe, [pdf('Rechnung_A.pdf'), pdf('Rechnung_B.pdf')])

    expect(screen.getAllByTestId('upload-eintrag')).toHaveLength(2)
    await waitFor(() => expect(anfragen.filter((a) => a.methode === 'POST')).toHaveLength(2))
    // Der Mock lässt den Vorgang bei jedem Abruf einen Schritt weiterlaufen; die Zwischenstände prüft „Upload-Liste“.

    // Beide Uploads laufen unabhängig (erst IndexedDB, dann Netz) – auf beide Links warten.
    await waitFor(() => expect(screen.getAllByRole('link', { name: 'Beleg öffnen' })).toHaveLength(2), {
      timeout: 15000,
    })
    const links = screen.getAllByRole('link', { name: 'Beleg öffnen' })
    expect(links[0].getAttribute('href')).toMatch(/^\/belege\//)
    expect(screen.getAllByText('Fertig')).toHaveLength(2)
    ende()
  }, 30000)

  it('lehnt .heic und zu große Dateien ohne Anfrage ab', async () => {
    const { anfragen, ende } = mitschneiden('/api/import/upload')
    renderMitApp(<HochladenSeite />)
    const eingabe = await screen.findByLabelText('Dateien auswählen')
    const gross = pdf('riesig.pdf')
    Object.defineProperty(gross, 'size', { value: 60 * 1024 * 1024 })
    await userEvent.upload(eingabe, [new File(['x'], 'foto_beleg.heic'), gross], { applyAccept: false })

    const liste = within(await screen.findByRole('region', { name: 'Aktuelle Verarbeitung' }))
    expect(liste.getByText('Format nicht unterstützt. Erlaubt sind PDF, XML, PNG, JPG und TIFF.')).toBeInTheDocument()
    expect(liste.getByText('Datei ist größer als 50 MB.')).toBeInTheDocument()
    expect(liste.getAllByText('Abgelehnt')).toHaveLength(2)
    expect(anfragen).toHaveLength(0)

    await userEvent.click(screen.getByRole('button', { name: 'foto_beleg.heic entfernen' }))
    expect(screen.getAllByTestId('upload-eintrag')).toHaveLength(1)
    ende()
  })

  it('meldet einen gespeicherten Upload, dessen Vorgang der Server nicht kennt, als Fehler', async () => {
    const gespeichert = await ablage.ablegen(pdf('Rechnung 2162.pdf'), 'dateien')
    await ablage.aktualisieren(gespeichert.id, {
      status: 'uebertragen',
      uebertragenAm: Date.now(),
      vorgangId: '00000000-0000-0000-0000-000000000000',
    })
    // Wie nach einem Neuladen: die Oberfläche übernimmt den Stand aus der IndexedDB.
    await warteschlange.nachsenden()
    renderMitApp(<HochladenSeite />)

    const karte = within(await screen.findByRole('article', { name: 'Rechnung 2162.pdf' }))
    expect(await karte.findByText('Import-Vorgang nicht mehr vorhanden.')).toBeInTheDocument()
    expect(karte.getByText('Fehlgeschlagen')).toBeInTheDocument()
    await userEvent.click(karte.getByRole('button', { name: 'Rechnung 2162.pdf entfernen' }))
    expect(screen.queryByTestId('upload-eintrag')).not.toBeInTheDocument()
  })

  it('zeigt NurLesen statt der Dropzone einen Hinweis, die Tabelle bleibt', async () => {
    szenario.rolle('NurLesen')
    renderMitApp(<HochladenSeite />)
    expect(await screen.findByText('Mit deiner Rolle kannst du keine Belege hochladen.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Dateien auswählen')).not.toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Import-Vorgänge' })).toBeInTheDocument()
  })
})

describe('Aktuelle Verarbeitung', () => {
  const basis = { groesse: 371 * 1024, prozent: 100 }
  const renderListe = (eintraege: UploadEintrag[], onErneut: (id: string) => void = () => {}) =>
    renderMitApp(<AktuelleVerarbeitung eintraege={eintraege} onEntfernen={() => {}} onErneut={onErneut} />)
  const karte = async (name: string) => within(await screen.findByRole('article', { name }))

  it('zeigt Hochladen, laufende Phasen, Dublette mit Link und „Erneut versuchen“', async () => {
    const erneut: string[] = []
    renderListe(
      [
        { ...basis, id: '1', name: 'Rechnung_Okt_Hosting.pdf', status: 'laedt', prozent: 64 },
        { ...basis, id: '2', name: 'xrechnung_2026_1194.xml', status: 'verarbeitung', vorgang: importVorgaenge[1] },
        {
          ...basis,
          id: '3',
          name: 'rechnung_weller_kopie.pdf',
          status: 'dublette',
          vorgang: {
            ...importVorgaenge[0],
            status: 'Dublette',
            ergebnis: 'Identische Datei (SHA-256) wie Beleg 26-0912',
            duplikatVonBelegId: 'b0000000-0000-4000-8000-000000000001',
          },
        },
        {
          ...basis,
          id: '4',
          name: 'netz.pdf',
          status: 'fehler',
          meldung: 'Netzwerkfehler beim Hochladen.',
          wiederholbar: true,
        },
      ],
      (id) => erneut.push(id),
    )

    const laedt = await karte('Rechnung_Okt_Hosting.pdf')
    expect(laedt.getByText('Wird hochgeladen')).toBeInTheDocument()
    expect(laedt.getByText('Wird in den Staging-Bereich übertragen … 64 %')).toBeInTheDocument()
    expect(laedt.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3')

    // XRechnung beim Korrespondenten: Hochladen + 11 Schritte erledigt, Schritt 13 von 20 läuft.
    const xml = await karte('xrechnung_2026_1194.xml')
    expect(xml.getByText('In Verarbeitung')).toBeInTheDocument()
    expect(xml.getByText('Ordnet den Korrespondenten zu …')).toBeInTheDocument()
    expect(xml.getByText('371 KB · XML · per E-Mail')).toBeInTheDocument()
    expect(xml.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '60')
    const phasen = xml.getByRole('progressbar').querySelectorAll<HTMLElement>('[data-phase]')
    expect([...phasen].map((p) => p.dataset.phase)).toEqual(['Eingang', 'Auslesen', 'Daten', 'Zuordnen', 'Ablage'])
    const umschalten = xml.getByRole('button', { name: 'Schritt 13 von 20' })
    expect(umschalten).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(umschalten)
    expect(umschalten).toHaveAttribute('aria-expanded', 'true')
    const zuordnen = within(xml.getByRole('list', { name: 'Schritte Zuordnen' })).getAllByRole('listitem')
    expect(zuordnen.map((s) => s.dataset.status)).toEqual(['laeuft', 'offen', 'offen', 'offen', 'offen', 'offen'])

    const dublette = await karte('rechnung_weller_kopie.pdf')
    expect(dublette.getByText('Dublette')).toBeInTheDocument()
    expect(dublette.getByText(/Identische Datei \(SHA-256\)/)).toBeInTheDocument()
    expect(dublette.getByRole('link', { name: 'Original ansehen' })).toHaveAttribute(
      'href',
      '/belege/b0000000-0000-4000-8000-000000000001',
    )

    const netz = await karte('netz.pdf')
    expect(netz.getByText('Fehlgeschlagen')).toBeInTheDocument()
    await userEvent.click(netz.getByRole('button', { name: 'Erneut versuchen' }))
    expect(erneut).toEqual(['4'])
  })

  it('zeigt wartende Einträge mit „Wartet (offline)“', async () => {
    renderListe([{ ...basis, id: '5', name: 'offline.pdf', status: 'wartet', prozent: 0 }])
    const offline = await karte('offline.pdf')
    expect(offline.getByText('Wartet (offline)')).toBeInTheDocument()
    expect(offline.getByText('Wird gesendet, sobald die Verbindung wieder da ist.')).toBeInTheDocument()
  })

  it('zeigt laufende Vorgänge anderer Quellen; einen Fehlschlag mit Versuch, ausblendbar', async () => {
    renderListe([])
    const region = within(await screen.findByRole('region', { name: 'Aktuelle Verarbeitung' }))
    expect(await region.findByText('2 laufen · 1 Fehler')).toBeInTheDocument()

    const scan = await karte('Scan_20261122_1629.pdf')
    expect(scan.getByText('Fehlgeschlagen')).toBeInTheDocument()
    expect(
      scan.getByText(/^Document Intelligence nicht erreichbar · Versuch 3 von 5, nächster um \d\d:\d\d$/),
    ).toBeInTheDocument()
    expect(scan.getByRole('button', { name: 'Schritt 7 von 19' })).toBeInTheDocument()
    await userEvent.click(scan.getByRole('button', { name: 'Scan_20261122_1629.pdf ausblenden' }))
    expect(screen.queryByRole('article', { name: 'Scan_20261122_1629.pdf' })).not.toBeInTheDocument()

    // Laufende Vorgänge lassen sich nicht ausblenden.
    const mail = await karte('xrechnung_2026_1194.xml')
    expect(mail.queryByRole('button', { name: /ausblenden/ })).not.toBeInTheDocument()
  })

  it('lässt einen fertig gewordenen Vorgang mit Link zum Beleg stehen', async () => {
    renderListe([])
    const mail = await karte('xrechnung_2026_1194.xml')
    expect(mail.getByText('In Verarbeitung')).toBeInTheDocument()
    db.importVorgaenge = db.importVorgaenge.map((v) =>
      v.id === importVorgaenge[1].id
        ? { ...v, status: 'Fertig', ergebnis: '1 Beleg angelegt', belegId: belegIds.b1, schritte: pipelineFertig() }
        : v,
    )
    expect(await mail.findByText('Fertig', {}, { timeout: 8000 })).toBeInTheDocument()
    expect(mail.getByRole('link', { name: 'Beleg öffnen' })).toHaveAttribute('href', `/belege/${belegIds.b1}`)
    expect(mail.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  }, 15000)
})

describe('Import-Vorgänge', () => {
  it('zeigt die acht Vorgänge mit Chips und Quellen-Icons', async () => {
    renderMitApp(<HochladenSeite />)
    await userEvent.click(await screen.findByRole('button', { name: 'Letzte 30 Tage' }))
    const tabelle = await screen.findByRole('table')
    await waitFor(() => expect(within(tabelle).getAllByRole('row')).toHaveLength(9))
    const text = tabelle.textContent ?? ''
    for (const chip of ['läuft', 'fertig', 'ohne Beleg', 'wartet', 'abgelehnt', 'aussortiert'])
      expect(within(tabelle).getAllByText(chip, { exact: true }).length).toBeGreaterThan(0)
    for (const icon of ['upload', 'mail', 'folder_open', 'smart_toy'])
      expect(tabelle.querySelector(`[data-icon="${icon}"]`)).toBeInTheDocument()
    expect(text).toContain('3 / 5')
    expect(text).toMatch(/nächster Versuch \d\d:\d\d/)
    expect(within(tabelle).getByRole('link', { name: '1 Beleg angelegt' })).toHaveAttribute(
      'href',
      `/belege/${importVorgaenge[6].belegId}`,
    )
  })

  it('zeigt bei Mails Anhang, Betreff und Absender', async () => {
    renderMitApp(<HochladenSeite />)
    const zeile = (await screen.findByText('AGB_Stadtwerke.pdf')).closest('tr')!
    expect(
      within(zeile).getByText('„Ihre Rechnung 2026-1194“ · von rechnung@stadtwerke-lindenau.de'),
    ).toBeInTheDocument()
    const ohneAnhang = (await screen.findByText('„Newsletter November“')).closest('tr')!
    expect(within(ohneAnhang).getByText('von info@hostwerk-sued.de')).toBeInTheDocument()
  })

  it('übernimmt eine aussortierte Datei doch als Beleg', async () => {
    renderMitApp(
      <>
        <HochladenSeite />
        <ToastBereich />
      </>,
    )
    const zeile = (await screen.findByText('AGB_Stadtwerke.pdf')).closest('tr')!
    expect(within(zeile).getByText('aussortiert')).toBeInTheDocument()
    expect(within(zeile).getByText('Kein Beleg: Dateiname deutet auf AGB')).toBeInTheDocument()

    await userEvent.click(within(zeile).getByRole('button', { name: 'Doch als Beleg übernehmen' }))

    expect(await screen.findByText('AGB_Stadtwerke.pdf wird als Beleg verarbeitet')).toBeInTheDocument()
    await waitFor(() => expect(within(zeile).queryByText('aussortiert')).not.toBeInTheDocument())
    expect(within(zeile).queryByRole('button', { name: 'Doch als Beleg übernehmen' })).not.toBeInTheDocument()
  })

  it('zeigt „Doch als Beleg übernehmen“ nicht ohne Bearbeiten-Recht', async () => {
    szenario.rolle('NurLesen')
    renderMitApp(<HochladenSeite />)
    const zeile = (await screen.findByText('AGB_Stadtwerke.pdf')).closest('tr')!
    expect(within(zeile).getByText('aussortiert')).toBeInTheDocument()
    expect(within(zeile).queryByRole('button')).not.toBeInTheDocument()
  })

  it('setzt Quelle und Zeitraum als Query-Parameter', async () => {
    const { anfragen, ende } = mitschneiden('/api/import/vorgaenge')
    renderMitApp(<HochladenSeite />)
    await waitFor(() => expect(anfragen.at(-1)?.suche.get('tage')).toBe('7'))
    expect(anfragen.at(-1)?.suche.has('quelle')).toBe(false)

    await userEvent.click(screen.getByRole('button', { name: 'E-Mail' }))
    await waitFor(() => expect(anfragen.at(-1)?.suche.get('quelle')).toBe('Mail'))
    await userEvent.click(screen.getByRole('button', { name: 'Heute' }))
    await waitFor(() => expect(anfragen.at(-1)?.suche.get('tage')).toBe('1'))
    expect(anfragen.at(-1)?.suche.get('quelle')).toBe('Mail')
    expect(screen.getByRole('button', { name: 'Heute' })).toHaveAttribute('aria-pressed', 'true')
    ende()
  })
})

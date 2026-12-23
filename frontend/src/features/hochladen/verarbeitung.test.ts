import { describe, expect, it } from 'vitest'
import { importVorgaenge, pipelineBis, pipelineOffen } from '@/mocks/fixtures/import'
import { karteAusEintrag, karteAusVorgang, zuPhasen, zusammenfassung, type Schritt } from './verarbeitung'

const s = (name: string, zustand: Schritt['zustand'], anteil?: number): Schritt => ({ name, zustand, anteil })

describe('zuPhasen', () => {
  it('gruppiert nach Phasen, „Format: PDF“ zum Eingang, Unbekanntes zum Vorgänger, leere Phasen entfallen', () => {
    const phasen = zuPhasen([
      s('Dubletten-Check', 'ok'),
      s('Format: PDF', 'ok'),
      s('Document Intelligence', 'laeuft'),
      s('Neuer Schritt', 'offen'),
      s('Ablage', 'offen'),
    ])
    expect(phasen.map((p) => [p.name, p.schritte.map((x) => x.name)])).toEqual([
      ['Eingang', ['Dubletten-Check', 'Format: PDF']],
      ['Auslesen', ['Document Intelligence', 'Neuer Schritt']],
      ['Ablage', ['Ablage']],
    ])
    expect(phasen.map((p) => [p.zustand, p.fuellung])).toEqual([
      ['ok', 100],
      ['laeuft', 25],
      ['offen', 0],
    ])
  })

  it('zählt übersprungene Schritte nicht mit; eine ganz übersprungene Phase ist leer', () => {
    const [auslesen, daten] = zuPhasen([
      s('E-Rechnung lesen', 'uebersprungen'),
      s('Belegprüfung', 'ok'),
      s('Document Intelligence', 'fehler'),
      s('Inhalt prüfen', 'uebersprungen'),
    ])
    expect([auslesen.zustand, auslesen.fuellung]).toEqual(['fehler', 75])
    expect([daten.zustand, daten.fuellung]).toEqual(['uebersprungen', 0])
  })

  it('füllt beim Hochladen anteilig', () => {
    expect(
      zuPhasen([s('Hochladen', 'laeuft', 0.6), s('Dubletten-Check', 'offen'), s('Format', 'offen')])[0].fuellung,
    ).toBe(20)
  })
})

describe('karteAusVorgang', () => {
  it('wartet auf einen neuen Versuch: rot, Versuch und Uhrzeit, Schritt mit Fehler', () => {
    const k = karteAusVorgang(importVorgaenge[4])
    expect([k.ton, k.status, k.laeuft]).toEqual(['rot', 'Fehlgeschlagen', false])
    expect(k.meldung).toMatch(/^Document Intelligence nicht erreichbar · Versuch 3 von 5, nächster um \d\d:\d\d$/)
    expect(k.schrittInfo).toBe('Schritt 7 von 19')
    expect(k.prozent).toBe(31)
    expect(k.meta).toBe('612 KB · PDF · Eingangsordner')
  })

  it('Upload eines anderen Benutzers bekommt den Schritt „Hochladen“ und den Namen', () => {
    const k = karteAusVorgang({
      ...importVorgaenge[0],
      herkunft: 'Rechnung_Okt_Hosting.pdf',
      herkunftDetail: 'M. Keller',
    })
    expect(k.meta).toBe('284 KB · PDF · hochgeladen von M. Keller')
    expect(k.phasen[0].schritte.map((x) => x.name)).toEqual([
      'Hochladen',
      'Dubletten-Check',
      'Format',
      'Zusammenführen',
    ])
    expect([k.status, k.meldung, k.schrittInfo]).toEqual([
      'In Verarbeitung',
      'Wartet auf die Verarbeitung …',
      'Schritt 2 von 20',
    ])
  })

  it('aussortiert: nicht mehr gelaufene Schritte gelten als übersprungen, 100 %, „Doch als Beleg übernehmen“', () => {
    const k = karteAusVorgang(importVorgaenge[7])
    expect([k.ton, k.status, k.prozent, k.schrittInfo]).toEqual(['grau', 'Aussortiert', 100, 'Alle Schritte'])
    expect(k.phasen.map((p) => p.zustand)).toEqual(['ok', 'ok', 'uebersprungen', 'uebersprungen', 'uebersprungen'])
    expect(k.aktion).toEqual({ art: 'alsBeleg', vorgangId: importVorgaenge[7].id, dateiname: 'AGB_Stadtwerke.pdf' })
  })

  it('fertig mit Beleg: grün, Link zum Beleg', () => {
    const k = karteAusVorgang(importVorgaenge[6])
    expect([k.ton, k.status, k.prozent]).toEqual(['gruen', 'Fertig', 100])
    expect(k.belegId).toBe(importVorgaenge[6].belegId)
    expect(k.aktion).toEqual({ art: 'beleg', belegId: importVorgaenge[6].belegId })
    expect(k.meta).toBe('214 KB · PDF · über MCP · Token „Claude Desktop“')
  })
})

describe('karteAusEintrag', () => {
  const eintrag = { id: 'e1', name: 'Rechnung.pdf', groesse: 79 * 1024, prozent: 0, erstelltAm: 1 }

  it('beim Hochladen läuft der erste Schritt anteilig', () => {
    const k = karteAusEintrag({ ...eintrag, status: 'laedt', prozent: 90 })
    expect([k.status, k.laeuft, k.prozent, k.schrittInfo]).toEqual(['Wird hochgeladen', true, 4, 'Schritt 1 von 20'])
    expect(k.meldung).toBe('Wird in den Staging-Bereich übertragen … 90 %')
  })

  it('lokal abgelehnt: Hochladen fehlgeschlagen, Grund als Meldung', () => {
    const k = karteAusEintrag({
      ...eintrag,
      name: 'foto.heic',
      status: 'abgelehnt',
      meldung: 'Format nicht unterstützt.',
    })
    expect([k.ton, k.status, k.meldung, k.datei]).toEqual(['rot', 'Abgelehnt', 'Format nicht unterstützt.', 'sonst'])
    expect(k.phasen[0].zustand).toBe('fehler')
  })

  it('folgt dem Vorgang, solange der Eintrag zu ihm passt', () => {
    const vorgang = {
      ...importVorgaenge[0],
      status: 'InVerarbeitung' as const,
      schritte: pipelineBis('Vorschau', 'laeuft'),
    }
    const k = karteAusEintrag({ ...eintrag, status: 'verarbeitung', vorgang })
    expect([k.status, k.meldung, k.schrittInfo]).toEqual([
      'In Verarbeitung',
      'Erzeugt die Vorschau …',
      'Schritt 12 von 20',
    ])
  })

  it('Vorgang unbekannt: der Fehler des Eintrags gilt, nicht der alte Stand des Vorgangs', () => {
    const k = karteAusEintrag({
      ...eintrag,
      status: 'fehler',
      meldung: 'Import-Vorgang nicht mehr vorhanden.',
      vorgang: { ...importVorgaenge[0], status: 'Angenommen', schritte: pipelineOffen() },
    })
    expect([k.ton, k.status, k.meldung, k.laeuft]).toEqual([
      'rot',
      'Fehlgeschlagen',
      'Import-Vorgang nicht mehr vorhanden.',
      false,
    ])
    expect(k.phasen[0].schritte[0]).toEqual({ name: 'Hochladen', zustand: 'ok' })
  })
})

it('fasst laufende, fehlgeschlagene und fertige Karten zusammen', () => {
  const karten = [
    karteAusVorgang(importVorgaenge[0]),
    karteAusVorgang(importVorgaenge[1]),
    karteAusVorgang(importVorgaenge[4]),
    karteAusVorgang(importVorgaenge[6]),
  ]
  expect(zusammenfassung(karten)).toBe('2 laufen · 1 Fehler · 1 fertig')
  expect(zusammenfassung([karten[0]])).toBe('1 läuft')
})

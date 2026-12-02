import { describe, expect, it } from 'vitest'
import { dashboards } from '@/mocks/fixtures/dashboards'
import { mindestgroesse, unten } from '../raster/layoutBearbeiten'
import { pruefeKachel } from '../regeln'
import { auswertungsVorlagen, fertigVorlagen, neueKachel } from './katalog'

describe('Katalog', () => {
  it('jede Auswertungs-Vorlage besteht die Regeln', () => {
    expect(auswertungsVorlagen.map((v) => v.titel)).toEqual([
      'Kennzahl',
      'Verlauf pro Monat',
      'Verlauf als Linie',
      'Verteilung',
      'Rangliste',
      'Tabelle',
    ])
    for (const vorlage of auswertungsVorlagen) {
      const kachel = vorlage.erzeugen()
      expect(kachel.art).toBe('Auswertung')
      expect(pruefeKachel(kachel.auswertung!), vorlage.titel).toEqual({})
    }
  })

  it('alle sieben Fertigkacheln mit den Titeln der Standard-Dashboards', () => {
    const standard = new Map(dashboards[0].kacheln.filter((k) => k.fertig).map((k) => [k.fertig, k.titel]))
    expect(fertigVorlagen).toHaveLength(7)
    for (const vorlage of fertigVorlagen) {
      const kachel = vorlage.erzeugen()
      expect(kachel.art).toBe('Fertig')
      expect(kachel.titel).toBe(standard.get(kachel.fertig))
    }
  })

  it('jede Größe ist mindestens die Mindestgröße', () => {
    for (const vorlage of [...auswertungsVorlagen, ...fertigVorlagen]) {
      const kachel = neueKachel(vorlage, [])
      const min = mindestgroesse(kachel)
      expect(kachel.layout.b, vorlage.titel).toBeGreaterThanOrEqual(min.b)
      expect(kachel.layout.h, vorlage.titel).toBeGreaterThanOrEqual(min.h)
    }
  })

  it('neueKachel: neue ID, erste freie Zeile', () => {
    const kacheln = dashboards[0].kacheln
    const a = neueKachel(auswertungsVorlagen[4], kacheln)
    const b = neueKachel(auswertungsVorlagen[4], kacheln)
    expect(a.id).not.toBe(b.id)
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(a.layout).toMatchObject({ x: 0, y: unten(kacheln) })
    expect(a).toMatchObject({ titel: 'Rangliste', auswertung: { gruppierung: 'Korrespondent', limit: 5 } })
  })
})

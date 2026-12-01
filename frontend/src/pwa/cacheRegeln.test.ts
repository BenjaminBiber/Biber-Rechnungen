import { describe, expect, it } from 'vitest'
import {
  apiCaches,
  cacheNamen,
  istAnmeldestatus,
  istEinzelbeleg,
  istListe,
  istVorschau,
  wirdZwischengespeichert,
} from './cacheRegeln'

describe('Cache-Regeln des Service Workers', () => {
  it('ordnet Listen, Einzelbelege und Vorschaubilder ihrer Strategie zu', () => {
    for (const pfad of ['/api/belege', '/api/belege/zaehler', '/api/dashboard', '/api/korrespondenten', '/api/tags'])
      expect(istListe(pfad)).toBe(true)
    expect(istListe('/api/kategorien')).toBe(true)
    expect(istEinzelbeleg('/api/belege/b-1')).toBe(true)
    expect(istEinzelbeleg('/api/belege/zaehler')).toBe(false)
    expect(istVorschau('/api/belege/b-1/vorschau')).toBe(true)
  })

  it('speichert nie Nicht-GET-Anfragen, Anmeldung, Originaldateien oder Tokens', () => {
    expect(wirdZwischengespeichert('POST', '/api/belege')).toBe(false)
    expect(wirdZwischengespeichert('POST', '/api/import/upload')).toBe(false)
    expect(wirdZwischengespeichert('PUT', '/api/belege/b-1')).toBe(false)
    expect(wirdZwischengespeichert('GET', '/api/auth/totp-vorschlag')).toBe(false)
    expect(wirdZwischengespeichert('GET', '/api/belege/b-1/dateien/d-1')).toBe(false)
    expect(wirdZwischengespeichert('GET', '/api/tokens')).toBe(false)
    expect(wirdZwischengespeichert('GET', '/api/belege')).toBe(true)
  })

  it('holt den Anmeldestatus zuerst vom Netz, nicht veraltet aus dem Cache (Abmelden → Anmelden)', () => {
    expect(istListe('/api/auth/status')).toBe(false)
    expect(istAnmeldestatus('/api/auth/status')).toBe(true)
    expect(wirdZwischengespeichert('GET', '/api/auth/status')).toBe(true)
    expect(apiCaches).toContain(cacheNamen.anmeldung)
  })

  it('holt Dashboards und Kacheldaten zuerst vom Netz (offline der letzte Stand)', () => {
    expect(istListe('/api/dashboards')).toBe(true)
    expect(istListe('/api/dashboards/d-1/kacheln/k-1/daten')).toBe(true)
    expect(istListe('/api/dashboards/d-1')).toBe(false)
    expect(wirdZwischengespeichert('GET', '/api/dashboards/d-1/kacheln/k-1/daten')).toBe(true)
    expect(wirdZwischengespeichert('PUT', '/api/dashboards/reihenfolge')).toBe(false)
  })
})

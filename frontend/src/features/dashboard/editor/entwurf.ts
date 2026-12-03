import type { DashboardDefinition, DashboardSpeichern, Kachel } from '@/api/typen'
import { mindestgroesse, platzieren, verdichten } from '../raster/layoutBearbeiten'
import { kachelRegeln, pruefeKachel } from '../regeln'

/** Ungespeicherter Stand eines Dashboards im Editor; `basis` ist der geladene Stand vom Server. */
export type Entwurf = { basis: DashboardDefinition; kacheln: Kachel[] }

export type EntwurfAktion =
  | { art: 'kachelHinzu'; kachel: Kachel }
  /** Titel, Auswertung; das Layout wird auf die Mindestgröße der (neuen) Anzeigeart gehoben. */
  | { art: 'kachelAendern'; id: string; kachel: Kachel }
  | { art: 'kachelLoeschen'; id: string }
  /** Ergebnis eines Layout-Helfers (`raster/layoutBearbeiten`). */
  | { art: 'kacheln'; kacheln: Kachel[] }
  | { art: 'zuruecksetzen'; basis: DashboardDefinition }

/** Entwurf aus dem Stand des Servers; die Kacheln einmal verdichtet, wie sie der Editor zeigt. */
export function entwurfAus(basis: DashboardDefinition): Entwurf {
  return { basis, kacheln: verdichten(basis.kacheln) }
}

export function entwurfReducer(entwurf: Entwurf, aktion: EntwurfAktion): Entwurf {
  switch (aktion.art) {
    case 'kachelHinzu':
      return { ...entwurf, kacheln: verdichten([...entwurf.kacheln, aktion.kachel]) }
    case 'kachelAendern': {
      const { id, kachel } = aktion
      if (!entwurf.kacheln.some((k) => k.id === id)) return entwurf
      const kacheln = entwurf.kacheln.map((k) => (k.id === id ? { ...kachel, id } : k))
      const min = mindestgroesse(kachel)
      const { layout } = kachel
      return {
        ...entwurf,
        kacheln: platzieren(kacheln, id, { ...layout, b: Math.max(layout.b, min.b), h: Math.max(layout.h, min.h) }),
      }
    }
    case 'kachelLoeschen':
      return { ...entwurf, kacheln: verdichten(entwurf.kacheln.filter((k) => k.id !== aktion.id)) }
    case 'kacheln':
      return { ...entwurf, kacheln: aktion.kacheln }
    case 'zuruecksetzen':
      return entwurfAus(aktion.basis)
  }
}

/** Ob sich der Entwurf vom (verdichteten) Stand der Basis unterscheidet. */
export function istGeaendert(entwurf: Entwurf): boolean {
  return JSON.stringify(entwurf.kacheln) !== JSON.stringify(entwurfAus(entwurf.basis).kacheln)
}

/** Körper für `PUT /api/dashboards/{id}`: Version der Basis (409, wenn sie veraltet ist) und die Kacheln. */
export function alsSpeichern(entwurf: Entwurf): DashboardSpeichern {
  return { version: entwurf.basis.version, kacheln: entwurf.kacheln }
}

/** Was das Speichern verhindert; leer = speicherbar. Texte wie die Meldungen des Servers. */
export function entwurfFehler(entwurf: Entwurf): string[] {
  const { maxTitelLaenge, maxKacheln } = kachelRegeln.dashboard
  const fehler: string[] = []
  if (entwurf.kacheln.length > maxKacheln) fehler.push(`Ein Dashboard hat höchstens ${maxKacheln} Kacheln.`)

  for (const kachel of entwurf.kacheln) {
    const titel = kachel.titel.trim()
    if (!titel) fehler.push('Eine Kachel hat keinen Titel.')
    else if (titel.length > maxTitelLaenge)
      fehler.push(`Der Titel einer Kachel darf höchstens ${maxTitelLaenge} Zeichen haben.`)
    if (kachel.art === 'Auswertung' && kachel.auswertung) {
      for (const meldung of Object.values(pruefeKachel(kachel.auswertung))) fehler.push(`${titel}: ${meldung}`)
    }
  }
  return [...new Set(fehler)]
}

/** Anzeigename eines Dashboards; es gibt genau ein Desktop- und ein Handy-Dashboard. */
export function dashboardName(dashboard: Pick<DashboardDefinition, 'istMobil'>): string {
  return dashboard.istMobil ? 'Handy-Dashboard' : 'Desktop-Dashboard'
}

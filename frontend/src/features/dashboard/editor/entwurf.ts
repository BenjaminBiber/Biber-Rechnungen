import type { DashboardDefinition, DashboardSpeichern, Kachel } from '@/api/typen'
import { mindestgroesse, platzieren, verdichten } from '../raster/layoutBearbeiten'
import { kachelRegeln, pruefeKachel } from '../regeln'

/** Ungespeicherter Stand eines Dashboards im Editor; `basis` ist der geladene Stand vom Server. */
export type Entwurf = { basis: DashboardDefinition; name: string; istMobil: boolean; kacheln: Kachel[] }

export type EntwurfAktion =
  | { art: 'name'; name: string }
  | { art: 'mobil'; istMobil: boolean }
  | { art: 'kachelHinzu'; kachel: Kachel }
  /** Titel, Auswertung; das Layout wird auf die Mindestgröße der (neuen) Anzeigeart gehoben. */
  | { art: 'kachelAendern'; id: string; kachel: Kachel }
  | { art: 'kachelLoeschen'; id: string }
  /** Ergebnis eines Layout-Helfers (`raster/layoutBearbeiten`). */
  | { art: 'kacheln'; kacheln: Kachel[] }
  | { art: 'zuruecksetzen'; basis: DashboardDefinition }

/** Entwurf aus dem Stand des Servers; die Kacheln einmal verdichtet, wie sie der Editor zeigt. */
export function entwurfAus(basis: DashboardDefinition): Entwurf {
  return { basis, name: basis.name, istMobil: basis.istMobil, kacheln: verdichten(basis.kacheln) }
}

export function entwurfReducer(entwurf: Entwurf, aktion: EntwurfAktion): Entwurf {
  switch (aktion.art) {
    case 'name':
      return { ...entwurf, name: aktion.name }
    case 'mobil':
      return { ...entwurf, istMobil: aktion.istMobil }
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

const vergleichbar = ({ name, istMobil, kacheln }: Entwurf) => JSON.stringify({ name, istMobil, kacheln })

/** Ob sich der Entwurf vom (verdichteten) Stand der Basis unterscheidet. */
export function istGeaendert(entwurf: Entwurf): boolean {
  return vergleichbar(entwurf) !== vergleichbar(entwurfAus(entwurf.basis))
}

/** Körper für `PUT /api/dashboards/{id}`: Name getrimmt, Version der Basis (409, wenn sie veraltet ist). */
export function alsSpeichern(entwurf: Entwurf): DashboardSpeichern {
  return {
    name: entwurf.name.trim(),
    istMobil: entwurf.istMobil,
    version: entwurf.basis.version,
    kacheln: entwurf.kacheln,
  }
}

/** Fehler des Dashboard-Namens (leer, zu lang); auch für den Dialog „Neues Dashboard“. */
export function nameFehler(name: string): string | undefined {
  const { maxNameLaenge } = kachelRegeln.dashboard
  const getrimmt = name.trim()
  if (!getrimmt) return 'Der Name fehlt.'
  if (getrimmt.length > maxNameLaenge) return `Der Name darf höchstens ${maxNameLaenge} Zeichen haben.`
  return undefined
}

/** Was das Speichern verhindert; leer = speicherbar. Texte wie die Meldungen des Servers. */
export function entwurfFehler(entwurf: Entwurf): string[] {
  const { maxTitelLaenge, maxKacheln } = kachelRegeln.dashboard
  const fehler: string[] = []
  const name = nameFehler(entwurf.name)
  if (name) fehler.push(name)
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

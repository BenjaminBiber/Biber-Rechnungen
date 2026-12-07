import type { DashboardDefinition, DashboardSpeichern, Kachel } from '@/api/typen'
import { mindestgroesse, platzieren, unten, verdichten } from '../raster/layoutBearbeiten'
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

/**
 * Entwurf samt Verlauf für Rückgängig und Wiederholen: `zurueck` und `vor` halten frühere bzw. rückgängig gemachte
 * Stände der Kacheln. `buendel` fasst aufeinanderfolgendes Tippen im Titel derselben Kachel zu einem Schritt zusammen.
 */
export type Bearbeitung = { entwurf: Entwurf; zurueck: Kachel[][]; vor: Kachel[][]; buendel?: string }

export type BearbeitungAktion = EntwurfAktion | { art: 'rueckgaengig' } | { art: 'wiederholen' }

/** So viele Schritte lassen sich höchstens rückgängig machen. */
export const maxSchritte = 100

export function bearbeitungAus(basis: DashboardDefinition): Bearbeitung {
  return { entwurf: entwurfAus(basis), zurueck: [], vor: [] }
}

/** Schlüssel für das Zusammenfassen: gesetzt, wenn die Aktion nur den Titel einer Kachel ändert. */
function buendelVon(entwurf: Entwurf, aktion: EntwurfAktion): string | undefined {
  if (aktion.art !== 'kachelAendern') return undefined
  const alt = entwurf.kacheln.find((k) => k.id === aktion.id)
  if (!alt || alt.titel === aktion.kachel.titel) return undefined
  const nurTitel = JSON.stringify({ ...aktion.kachel, titel: alt.titel, id: alt.id }) === JSON.stringify(alt)
  return nurTitel ? `titel:${aktion.id}` : undefined
}

export function bearbeitungReducer(bearbeitung: Bearbeitung, aktion: BearbeitungAktion): Bearbeitung {
  const { entwurf, zurueck, vor } = bearbeitung
  switch (aktion.art) {
    case 'rueckgaengig': {
      const kacheln = zurueck.at(-1)
      if (!kacheln) return bearbeitung
      return { entwurf: { ...entwurf, kacheln }, zurueck: zurueck.slice(0, -1), vor: [...vor, entwurf.kacheln] }
    }
    case 'wiederholen': {
      const kacheln = vor.at(-1)
      if (!kacheln) return bearbeitung
      return { entwurf: { ...entwurf, kacheln }, zurueck: [...zurueck, entwurf.kacheln], vor: vor.slice(0, -1) }
    }
    case 'zuruecksetzen':
      return bearbeitungAus(aktion.basis)
    default: {
      const neu = entwurfReducer(entwurf, aktion)
      // Was nichts ändert (z. B. Loslassen am alten Platz), ist kein Schritt.
      if (JSON.stringify(neu.kacheln) === JSON.stringify(entwurf.kacheln)) return bearbeitung
      const buendel = buendelVon(entwurf, aktion)
      if (buendel && buendel === bearbeitung.buendel) return { ...bearbeitung, entwurf: neu, vor: [] }
      return { entwurf: neu, zurueck: [...zurueck, entwurf.kacheln].slice(-maxSchritte), vor: [], buendel }
    }
  }
}

/** Kopie einer Kachel mit neuer ID, ans Ende gestellt; der Titel bekommt „(Kopie)“, soweit die Länge reicht. */
export function kachelKopie(kachel: Kachel, kacheln: readonly Kachel[]): Kachel {
  const { maxTitelLaenge } = kachelRegeln.dashboard
  return {
    ...structuredClone(kachel),
    id: crypto.randomUUID(),
    titel: `${kachel.titel} (Kopie)`.slice(0, maxTitelLaenge),
    layout: { ...kachel.layout, y: unten(kacheln) },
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

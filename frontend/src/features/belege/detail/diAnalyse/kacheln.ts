import type { DiAnalyse, DiBereich, DiFeld, DiPunkt } from '@/api/typen'

/** Reiter der Großansicht; jeder zeichnet seine eigene Ebene. */
export type Reiter = 'felder' | 'tabellen' | 'text'

/** Kachelfarben als Töne der Design-Tokens (`var(--color-<ton>-text)`); `grau` nur für Textzeilen. */
export const PALETTE = ['blau', 'petrol', 'gruen', 'lila', 'rot', 'orange'] as const

export type Farbe = (typeof PALETTE)[number] | 'grau'

export type KachelArt = 'feld' | 'tabelle' | 'zelle' | 'kopfzelle' | 'zeile'

/** Ein Polygon der Kachelebene. `schluessel` verbindet Kachel, Listeneintrag und Auswahl. */
export type Kachel = { schluessel: string; punkte: DiPunkt[]; farbe: Farbe; art: KachelArt; gewaehlt: boolean }

export const feldSchluessel = (pfad: string) => `feld:${pfad}`
export const tabellenSchluessel = (t: number) => `tabelle:${t}`
export const zellenSchluessel = (t: number, z: number) => `zelle:${t}:${z}`
export const zeilenSchluessel = (i: number) => `zeile:${i}`

/** Ton je DI-Name (FNV-1a), stabil über alle Belege: `InvoiceTotal` hat immer dieselbe Farbe. */
export function farbe(name: string): Farbe {
  let h = 0x811c9dc5
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return PALETTE[h % PALETTE.length]
}

/** Einträge einer Liste (`[0]`, `[1]`) tragen die Farbe der Liste, alle anderen Felder die ihres Namens. */
export function feldFarbe(feld: DiFeld): Farbe {
  if (!feld.name.startsWith('[')) return farbe(feld.name)
  const liste = feld.pfad.slice(0, feld.pfad.lastIndexOf('['))
  return farbe(liste.slice(liste.lastIndexOf('.') + 1))
}

/** Pfade der Vorfahren, von außen nach innen: `Items[0].Amount` → `Items`, `Items[0]`. */
export function vorfahren(pfad: string): string[] {
  return [...pfad.matchAll(/[.[]/g)].map((treffer) => pfad.slice(0, treffer.index))
}

/** Feld zum Pfad im ganzen Baum. */
export function feldFinden(felder: DiFeld[], pfad: string): DiFeld | undefined {
  for (const feld of felder) {
    if (feld.pfad === pfad) return feld
    const treffer = feldFinden(feld.kinder, pfad)
    if (treffer) return treffer
  }
  return undefined
}

/** Ob die Tabelle `t` oder eine ihrer Zellen gewählt ist. */
export function tabelleGewaehlt(t: number, auswahl: string | null): boolean {
  return auswahl === tabellenSchluessel(t) || (auswahl?.startsWith(`zelle:${t}:`) ?? false)
}

/** Polygone der Bereiche auf `seite`; weniger als drei Punkte ergeben keine Fläche. */
function aufSeite(bereiche: DiBereich[], seite: number): DiPunkt[][] {
  return bereiche.filter((b) => b.seite === seite && b.polygon.length >= 3).map((b) => b.polygon)
}

/**
 * Kacheln des Reiters auf der Seite `seite`.
 * - Felder: jedes Feld mit eigenem Bereich. Ein Feld ohne Bereich (Liste) zeigt seine Einträge; die Unterfelder
 *   eines Felds erscheinen, wenn es selbst oder eines seiner Unterfelder gewählt ist.
 * - Tabellen: Umriss je Tabelle (Ton nach Index), Zellen als Raster, Kopfzellen als `kopfzelle`.
 * - Text: jede Zeile grau.
 * Reihenfolge: Eltern vor Kindern, Tabelle vor ihren Zellen – kleinere Kacheln liegen oben und bleiben klickbar.
 */
export function kacheln(analyse: DiAnalyse, reiter: Reiter, seite: number, auswahl: string | null): Kachel[] {
  const liste: Kachel[] = []
  if (reiter === 'felder') {
    const gewaehlterPfad = auswahl?.startsWith('feld:') ? auswahl.slice('feld:'.length) : null
    const offen = new Set(gewaehlterPfad ? [gewaehlterPfad, ...vorfahren(gewaehlterPfad)] : [])
    const besuchen = (feld: DiFeld) => {
      const schluessel = feldSchluessel(feld.pfad)
      for (const punkte of aufSeite(feld.bereiche, seite)) {
        liste.push({ schluessel, punkte, farbe: feldFarbe(feld), art: 'feld', gewaehlt: schluessel === auswahl })
      }
      if (feld.bereiche.length === 0 || offen.has(feld.pfad)) feld.kinder.forEach(besuchen)
    }
    analyse.felder.forEach(besuchen)
  } else if (reiter === 'tabellen') {
    analyse.tabellen.forEach((tabelle, t) => {
      const ton = PALETTE[t % PALETTE.length]
      for (const punkte of aufSeite(tabelle.bereiche, seite)) {
        liste.push({
          schluessel: tabellenSchluessel(t),
          punkte,
          farbe: ton,
          art: 'tabelle',
          gewaehlt: tabelleGewaehlt(t, auswahl),
        })
      }
      tabelle.zellen.forEach((zelle, z) => {
        const schluessel = zellenSchluessel(t, z)
        const art = zelle.art === 'columnHeader' || zelle.art === 'rowHeader' ? 'kopfzelle' : 'zelle'
        for (const punkte of aufSeite(zelle.bereiche, seite)) {
          liste.push({ schluessel, punkte, farbe: ton, art, gewaehlt: schluessel === auswahl })
        }
      })
    })
  } else {
    analyse.zeilen.forEach((zeile, i) => {
      if (zeile.seite !== seite || zeile.polygon.length < 3) return
      const schluessel = zeilenSchluessel(i)
      liste.push({ schluessel, punkte: zeile.polygon, farbe: 'grau', art: 'zeile', gewaehlt: schluessel === auswahl })
    })
  }
  return liste
}

const GRUND: Record<KachelArt, number> = { feld: 0.18, tabelle: 0.04, zelle: 0, kopfzelle: 0.14, zeile: 0.1 }
const GEWAEHLT: Record<KachelArt, number> = { feld: 0.38, tabelle: 0.1, zelle: 0.38, kopfzelle: 0.38, zeile: 0.38 }

/** Deckkraft der Füllung: gewählt kräftiger, unter dem Mauszeiger um 0,12 kräftiger. */
export function deckkraft(kachel: Kachel, ueber: boolean): number {
  const grund = kachel.gewaehlt ? GEWAEHLT[kachel.art] : GRUND[kachel.art]
  return Math.round((grund + (ueber ? 0.12 : 0)) * 100) / 100
}

function feldSeite(feld: DiFeld): number | null {
  if (feld.bereiche.length > 0) return feld.bereiche[0].seite
  for (const kind of feld.kinder) {
    const seite = feldSeite(kind)
    if (seite !== null) return seite
  }
  return null
}

/** Seite des ersten Bereichs; ein Feld ohne eigenen Bereich nimmt die seines ersten Unterfelds mit Bereich. */
export function seiteVon(analyse: DiAnalyse, schluessel: string): number | null {
  if (schluessel.startsWith('feld:')) {
    const feld = feldFinden(analyse.felder, schluessel.slice('feld:'.length))
    return feld ? feldSeite(feld) : null
  }
  const [art, a, b] = schluessel.split(':')
  const tabelle = analyse.tabellen[Number(a)]
  if (art === 'tabelle') return tabelle?.bereiche[0]?.seite ?? null
  if (art === 'zelle') return tabelle?.zellen[Number(b)]?.bereiche[0]?.seite ?? null
  if (art === 'zeile') return analyse.zeilen[Number(a)]?.seite ?? null
  return null
}

/**
 * Felder, deren Name, Pfad, Text, Wert oder „verwendet für“ die Suche enthält (ohne Groß-/Kleinschreibung), samt
 * ihren Vorfahren. Ein Treffer behält alle seine Unterfelder. Leere Suche: alle Felder unverändert.
 */
export function felderFiltern(felder: DiFeld[], suche: string): DiFeld[] {
  const s = suche.trim().toLocaleLowerCase('de')
  if (!s) return felder
  const passt = (feld: DiFeld) =>
    [feld.name, feld.pfad, feld.text, feld.wert, feld.verwendetFuer].some((w) => w?.toLocaleLowerCase('de').includes(s))
  return felder.flatMap((feld) => {
    if (passt(feld)) return [feld]
    const kinder = felderFiltern(feld.kinder, s)
    return kinder.length > 0 ? [{ ...feld, kinder }] : []
  })
}

/** Kurzwert in der Liste: Anzahl bei Listen, erkannter Text bei Einträgen, sonst Wert oder Text. */
export function kurzwert(feld: DiFeld): string {
  const anzahl = feld.kinder.length
  if (feld.typ === 'list') return anzahl === 1 ? '1 Eintrag' : `${anzahl} Einträge`
  if (feld.typ === 'dictionary') return feld.text ?? (anzahl === 1 ? '1 Feld' : `${anzahl} Felder`)
  return feld.wert ?? feld.text ?? '—'
}

/** Weder das Feld noch eines seiner Unterfelder hat einen Bereich – es gibt keine Kachel dafür. */
export function ohnePosition(feld: DiFeld): boolean {
  return feld.bereiche.length === 0 && feld.kinder.every(ohnePosition)
}

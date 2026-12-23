import type { ImportStatus, ImportVorgang } from '@/api/typen'
import { formatGroesse } from './pruefung'
import { ausVorgang, type UploadEintrag } from './uploadWarteschlange'

/**
 * Modell der Karten „Aktuelle Verarbeitung“ (Upload.dc.html): Jede Datei durchläuft die Pipeline-Schritte des
 * Backends, gruppiert in fünf Phasen. Hochgeladene Dateien haben vorne zusätzlich den Schritt „Hochladen“.
 */

export type SchrittZustand = 'ok' | 'laeuft' | 'fehler' | 'offen' | 'uebersprungen'
export type Ton = 'blau' | 'gruen' | 'rot' | 'orange' | 'grau'

/** `anteil` (0–1): Fortschritt eines laufenden Schritts, den man messen kann – bisher nur beim Hochladen. */
export type Schritt = { name: string; zustand: SchrittZustand; anteil?: number }

export type Phase = {
  name: string
  schritte: Schritt[]
  zustand: SchrittZustand
  /** Füllung des Balkens in Prozent. */
  fuellung: number
}

export type DateiArt = 'pdf' | 'xml' | 'bild' | 'sonst'

export type Aktion =
  | { art: 'beleg'; belegId: string }
  | { art: 'original'; belegId: string }
  | { art: 'alsBeleg'; vorgangId: string; dateiname: string }
  | { art: 'erneut'; eintragId: string }

export type Karte = {
  /** Schlüssel: ID des Upload-Eintrags bzw. des Import-Vorgangs. */
  id: string
  /** Upload-Eintrag dieser Sitzung, sonst ein Vorgang einer anderen Quelle. */
  eintragId?: string
  name: string
  meta: string
  datei: DateiArt
  ton: Ton
  status: string
  statusIcon: string
  /** Läuft gerade (Hochladen oder Verarbeitung) – Icons drehen sich, Ausblenden ist nicht möglich. */
  laeuft: boolean
  prozent: number
  phasen: Phase[]
  meldung: string
  /** Fertiger Beleg: die Meldung zeigt Korrespondent, Nummer und Betrag, sobald der Beleg geladen ist. */
  belegId?: string
  schrittInfo: string
  aktion?: Aktion
  /** Zeitpunkt für die Reihenfolge (ms). */
  zeit: number
}

export const hochladen = 'Hochladen'

/** Phasen mit den Schrittnamen des Backends (`IPipelineSchritt.Name`) in Pipeline-Reihenfolge. */
export const phasen: readonly { name: string; schritte: readonly string[] }[] = [
  { name: 'Eingang', schritte: [hochladen, 'Dubletten-Check', 'Format', 'Zusammenführen'] },
  { name: 'Auslesen', schritte: ['E-Rechnung lesen', 'KoSIT-Validierung', 'Belegprüfung', 'Document Intelligence'] },
  { name: 'Daten', schritte: ['Inhalt prüfen', 'Zusammenführen nach Auslesen', 'Daten übernehmen', 'Vorschau'] },
  {
    name: 'Zuordnen',
    schritte: [
      'Korrespondent',
      'Positionen',
      'Fachliche Dublette',
      'Gutschrift zuordnen',
      'Zuordnung',
      'Auto-Zuordnung',
    ],
  },
  { name: 'Ablage', schritte: ['Prüfungen', 'Ablage'] },
]

/** Was der laufende Schritt gerade tut. */
const taetigkeit: Record<string, string> = {
  [hochladen]: 'Wird in den Staging-Bereich übertragen',
  'Dubletten-Check': 'Prüft, ob die Datei schon vorhanden ist',
  Format: 'Erkennt das Dateiformat',
  Zusammenführen: 'Sucht die E-Rechnung derselben Mail',
  'E-Rechnung lesen': 'Liest die strukturierten E-Rechnungsdaten',
  'KoSIT-Validierung': 'Validiert gegen die KoSIT-Regeln',
  Belegprüfung: 'Prüft den Beleg auf Vollständigkeit',
  'Document Intelligence': 'Document Intelligence liest den Beleg aus',
  'Inhalt prüfen': 'Prüft die ausgelesenen Inhalte',
  'Zusammenführen nach Auslesen': 'Vergleicht mit der E-Rechnung derselben Mail',
  'Daten übernehmen': 'Übernimmt die Daten in den Beleg',
  Vorschau: 'Erzeugt die Vorschau',
  Korrespondent: 'Ordnet den Korrespondenten zu',
  Positionen: 'Liest die Positionen',
  'Fachliche Dublette': 'Sucht nach fachlichen Dubletten',
  'Gutschrift zuordnen': 'Sucht die zugehörige Rechnung zur Gutschrift',
  Zuordnung: 'Ordnet Kategorie und Tags zu',
  'Auto-Zuordnung': 'Wendet deine Zuordnungsregeln an',
  Prüfungen: 'Führt die Plausibilitätsprüfungen aus',
  Ablage: 'Legt die Datei revisionssicher ab',
}

const phaseVon = new Map(phasen.flatMap((p, i) => p.schritte.map((s) => [s, i] as const)))

/** Phase eines Schritts; „Format: PDF“ gehört wie „Format“ zum Eingang. */
function phaseIndex(name: string): number | undefined {
  return phaseVon.get(name) ?? phaseVon.get(name.split(':')[0].trim())
}

const beitrag = (s: Schritt) =>
  s.zustand === 'ok' ? 1 : s.zustand === 'laeuft' ? (s.anteil ?? 0.5) : s.zustand === 'fehler' ? 0.5 : 0

function phaseAus(name: string, schritte: Schritt[]): Phase {
  const relevant = schritte.filter((s) => s.zustand !== 'uebersprungen')
  const hat = (z: SchrittZustand) => schritte.some((s) => s.zustand === z)
  const zustand: SchrittZustand = hat('fehler')
    ? 'fehler'
    : hat('laeuft')
      ? 'laeuft'
      : !relevant.length
        ? 'uebersprungen'
        : relevant.every((s) => s.zustand === 'ok')
          ? 'ok'
          : 'offen'
  const summe = relevant.reduce((n, s) => n + beitrag(s), 0)
  return { name, schritte, zustand, fuellung: relevant.length ? Math.round((summe / relevant.length) * 100) : 0 }
}

/**
 * Gruppiert die Schritte in die Phasen. Ein unbekannter Schritt landet in der Phase seines Vorgängers,
 * Phasen ohne Schritte entfallen.
 */
export function zuPhasen(schritte: Schritt[]): Phase[] {
  const gruppen: Schritt[][] = phasen.map(() => [])
  let letzte = 0
  for (const s of schritte) {
    letzte = phaseIndex(s.name) ?? letzte
    gruppen[letzte].push(s)
  }
  return phasen.flatMap((p, i) => (gruppen[i].length ? [phaseAus(p.name, gruppen[i])] : []))
}

function zustandVomServer(status: string): SchrittZustand {
  return status === 'ok' || status === 'laeuft' || status === 'fehler' || status === 'uebersprungen' ? status : 'offen'
}

/** Alle Schritte der Pipeline, solange der Server noch keine gemeldet hat. */
const vorlage = (): Schritt[] =>
  phasen.flatMap((p) => p.schritte.filter((s) => s !== hochladen).map((name) => ({ name, zustand: 'offen' as const })))

type Darstellung = { ton: Ton; status: string; icon: string; laeuft?: boolean }

const laufend: Darstellung = { ton: 'blau', status: 'In Verarbeitung', icon: 'progress_activity', laeuft: true }

const vorgangDarstellung: Record<ImportStatus, Darstellung> = {
  Angenommen: laufend,
  InVerarbeitung: laufend,
  Wartet: { ton: 'rot', status: 'Fehlgeschlagen', icon: 'error' },
  Pausiert: { ton: 'orange', status: 'Pausiert', icon: 'pause_circle' },
  Fertig: { ton: 'gruen', status: 'Fertig', icon: 'check_circle' },
  OhneBeleg: { ton: 'grau', status: 'Ohne Beleg', icon: 'check_circle' },
  Dublette: { ton: 'orange', status: 'Dublette', icon: 'content_copy' },
  Aussortiert: { ton: 'grau', status: 'Aussortiert', icon: 'block' },
  Abgelehnt: { ton: 'rot', status: 'Abgelehnt', icon: 'error' },
  Fehler: { ton: 'rot', status: 'Fehlgeschlagen', icon: 'error' },
}

/** Vorgänge, die noch laufen oder auf einen neuen Versuch warten – sie erscheinen in „Aktuelle Verarbeitung“. */
export const aktiveImportStatus: readonly ImportStatus[] = ['Angenommen', 'InVerarbeitung', 'Wartet', 'Pausiert']

/** Pipeline regulär beendet – nicht mehr gelaufene Schritte waren nicht nötig. */
const regulaerBeendet: readonly ImportStatus[] = ['Fertig', 'OhneBeleg', 'Dublette', 'Aussortiert']

const uhrzeit = (iso: string) => new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })

export function dateiArt(name: string): { art: DateiArt; text: string } {
  const endung = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  if (endung === 'xml') return { art: 'xml', text: 'XML' }
  if (endung === 'pdf') return { art: 'pdf', text: 'PDF' }
  if (['png', 'jpg', 'jpeg', 'tif', 'tiff'].includes(endung)) return { art: 'bild', text: 'Bild' }
  return { art: 'sonst', text: endung ? endung.toUpperCase() : 'Datei' }
}

/** „hochgeladen von M. Keller“, „per E-Mail“ … – `herkunft`/`herkunftDetail` wie in `ImportDienst.AbbildenAsync`. */
function herkunftText(v: ImportVorgang): string {
  const zusatz = [v.herkunftDetail, v.herkunft].find((t) => t && t !== v.dateiname)
  switch (v.quelle) {
    case 'Upload':
      return zusatz ? `hochgeladen von ${zusatz}` : 'hochgeladen'
    case 'Mail':
      return 'per E-Mail'
    case 'Ordner':
      return 'Eingangsordner'
    case 'Mcp':
      return zusatz ? `über MCP · ${zusatz}` : 'über MCP'
  }
}

function meta(groesse: number, name: string, herkunft: string): string {
  return [groesse > 0 ? formatGroesse(groesse) : null, dateiArt(name).text, herkunft].filter(Boolean).join(' · ')
}

/** Fortschritt, Schritt-Info und Meldung des laufenden Schritts aus den Schritten. */
function fortschritt(schritte: Schritt[], beendet: boolean) {
  const gezaehlt = schritte.filter((s) => s.zustand !== 'uebersprungen')
  const aktuell = beendet
    ? undefined
    : (gezaehlt.find((s) => s.zustand === 'laeuft' || s.zustand === 'fehler') ??
      gezaehlt.find((s) => s.zustand === 'offen'))
  const summe = gezaehlt.reduce(
    (n, s) => n + (s.zustand === 'ok' ? 1 : s.zustand === 'laeuft' ? (s.anteil ?? 0) : 0),
    0,
  )
  return {
    prozent: beendet ? 100 : gezaehlt.length ? Math.floor((summe / gezaehlt.length) * 100) : 0,
    schrittInfo: aktuell ? `Schritt ${gezaehlt.indexOf(aktuell) + 1} von ${gezaehlt.length}` : 'Alle Schritte',
    aktuell,
  }
}

function laufendeMeldung(aktuell: Schritt | undefined): string {
  if (!aktuell || aktuell.zustand !== 'laeuft') return 'Wartet auf die Verarbeitung …'
  return `${taetigkeit[aktuell.name] ?? taetigkeit[aktuell.name.split(':')[0].trim()] ?? aktuell.name} …`
}

/** Karte aus dem Stand eines Import-Vorgangs; `davor` sind Schritte vor der Pipeline (Hochladen). */
function ausVorgangKarte(v: ImportVorgang, davor: Schritt[]): Omit<Karte, 'id' | 'name' | 'meta' | 'datei' | 'zeit'> {
  const d = vorgangDarstellung[v.status]
  const beendet = regulaerBeendet.includes(v.status)
  const server = v.schritte.length
    ? v.schritte.map((s): Schritt => ({ name: s.name, zustand: zustandVomServer(s.status) }))
    : vorlage()
  const schritte = [
    ...davor,
    ...(beendet
      ? server.map((s) => (s.zustand === 'offen' ? { ...s, zustand: 'uebersprungen' as const } : s))
      : server),
  ]
  const { prozent, schrittInfo, aktuell } = fortschritt(schritte, beendet)
  const grund = v.fehler ?? v.ergebnis
  let meldung: string
  let aktion: Aktion | undefined
  switch (v.status) {
    case 'Angenommen':
    case 'InVerarbeitung':
      meldung = laufendeMeldung(aktuell)
      break
    case 'Wartet':
      meldung = [
        grund ?? 'Verarbeitung fehlgeschlagen',
        `Versuch ${v.versuche} von ${v.maxVersuche}${v.naechsterVersuchAm ? `, nächster um ${uhrzeit(v.naechsterVersuchAm)}` : ''}`,
      ].join(' · ')
      break
    case 'Pausiert':
      meldung = v.ergebnis ?? 'Verarbeitung pausiert.'
      break
    case 'Fertig':
      meldung = v.ergebnis ?? 'Fertig.'
      if (v.belegId) aktion = { art: 'beleg', belegId: v.belegId }
      break
    case 'OhneBeleg':
      meldung = v.ergebnis ?? 'Kein Beleg angelegt.'
      break
    case 'Dublette':
      meldung = v.ergebnis ?? 'Dublette eines vorhandenen Belegs.'
      if (v.duplikatVonBelegId) aktion = { art: 'original', belegId: v.duplikatVonBelegId }
      break
    case 'Aussortiert':
      meldung = v.ergebnis ?? 'Kein Beleg erkannt.'
      aktion = { art: 'alsBeleg', vorgangId: v.id, dateiname: v.dateiname }
      break
    default:
      meldung = grund ?? 'Verarbeitung fehlgeschlagen.'
  }
  return {
    ton: d.ton,
    status: d.status,
    statusIcon: d.icon,
    laeuft: !!d.laeuft,
    prozent,
    phasen: zuPhasen(schritte),
    meldung,
    belegId: v.status === 'Fertig' ? (v.belegId ?? undefined) : undefined,
    schrittInfo,
    aktion,
  }
}

/** Karte eines Vorgangs, der nicht in dieser Sitzung hochgeladen wurde (E-Mail, Ordner, MCP, anderer Upload). */
export function karteAusVorgang(v: ImportVorgang): Karte {
  const name = v.dateiname || v.herkunft
  const davor: Schritt[] = v.quelle === 'Upload' ? [{ name: hochladen, zustand: 'ok' }] : []
  return {
    id: v.id,
    name,
    meta: meta(v.groesse, name, herkunftText(v)),
    datei: dateiArt(name).art,
    zeit: Date.parse(v.zeitpunkt),
    ...ausVorgangKarte(v, davor),
  }
}

const eintragDarstellung: Record<UploadEintrag['status'], Darstellung> = {
  laedt: { ton: 'blau', status: 'Wird hochgeladen', icon: 'progress_activity', laeuft: true },
  wartet: { ton: 'orange', status: 'Wartet (offline)', icon: 'schedule' },
  verarbeitung: laufend,
  fertig: vorgangDarstellung.Fertig,
  dublette: vorgangDarstellung.Dublette,
  abgelehnt: vorgangDarstellung.Abgelehnt,
  fehler: { ton: 'rot', status: 'Fehlgeschlagen', icon: 'error' },
}

/** Karte eines Uploads dieser Sitzung. */
export function karteAusEintrag(e: UploadEintrag): Karte {
  const basis = {
    id: e.id,
    eintragId: e.id,
    name: e.name,
    datei: dateiArt(e.name).art,
    zeit: e.erstelltAm ?? 0,
  }
  const hochgeladen: Schritt = { name: hochladen, zustand: 'ok' }
  // Passt der Eintrag zum Stand des Vorgangs, zeigt die Karte den Vorgang; sonst (Hochladen, offline, lokal
  // abgelehnt, Vorgang unbekannt) den Eintrag selbst.
  if (e.vorgang && ausVorgang(e.vorgang).status === e.status)
    return {
      ...basis,
      meta: meta(e.groesse, e.name, herkunftText(e.vorgang)),
      ...ausVorgangKarte(e.vorgang, [hochgeladen]),
    }

  const d = eintragDarstellung[e.status]
  const uebertragen = !!(e.vorgang ?? e.vorgangId) || e.status === 'verarbeitung' || e.status === 'fertig'
  const erster: Schritt =
    e.status === 'laedt'
      ? { name: hochladen, zustand: 'laeuft', anteil: e.prozent / 100 }
      : uebertragen
        ? hochgeladen
        : e.status === 'wartet'
          ? { name: hochladen, zustand: 'offen' }
          : { name: hochladen, zustand: 'fehler' }
  const beendet = e.status === 'fertig'
  const schritte = [erster, ...vorlage().map((s) => (beendet ? { ...s, zustand: 'uebersprungen' as const } : s))]
  const { prozent, schrittInfo, aktuell } = fortschritt(schritte, beendet)
  const meldung =
    e.status === 'laedt'
      ? `${taetigkeit[hochladen]} … ${e.prozent} %`
      : e.status === 'wartet'
        ? 'Wird gesendet, sobald die Verbindung wieder da ist.'
        : e.status === 'verarbeitung'
          ? laufendeMeldung(aktuell)
          : e.status === 'fertig'
            ? 'Fertig.'
            : (e.meldung ?? 'Hochladen fehlgeschlagen.')
  return {
    ...basis,
    meta: meta(e.groesse, e.name, e.herkunft === 'geteilt' ? 'geteilt' : 'hochgeladen'),
    ton: d.ton,
    status: d.status,
    statusIcon: d.icon,
    laeuft: !!d.laeuft,
    prozent,
    phasen: zuPhasen(schritte),
    meldung,
    schrittInfo,
    aktion: e.status === 'fehler' && e.wiederholbar ? { art: 'erneut', eintragId: e.id } : undefined,
  }
}

/** „2 laufen · 1 Fehler · 1 fertig“ */
export function zusammenfassung(karten: Karte[]): string {
  const zahl = (f: (k: Karte) => boolean) => karten.filter(f).length
  const laufen = zahl((k) => k.laeuft)
  const fehler = zahl((k) => k.ton === 'rot')
  const fertig = zahl((k) => k.ton === 'gruen')
  return [
    laufen ? `${laufen} ${laufen === 1 ? 'läuft' : 'laufen'}` : '',
    fehler ? `${fehler} Fehler` : '',
    fertig ? `${fertig} fertig` : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

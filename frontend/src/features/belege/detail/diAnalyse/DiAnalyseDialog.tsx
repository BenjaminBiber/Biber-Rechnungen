import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { belegDateiUrl, useDiAnalyse } from '@/api/belege'
import type { BelegDetail, DiAnalyse } from '@/api/typen'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { LadeBereich, Skelett, SkelettText } from '@/components/ui/skelett'
import { formatDatumZeit } from '@/lib/format'
import { blattBreite, useAnzeigebereich, zoomBegrenzen } from '../anzeigebereich'
import { Seitenwahl, ZoomUndDrehen } from '../BlattSteuerung'
import { istPdf, original } from '../gemeinsam'
import { AnalyseFehlt } from './AnalyseFehlt'
import { Details } from './Details'
import { DiBlatt } from './DiBlatt'
import { Elementliste } from './Elementliste'
import { KachelEbene } from './KachelEbene'
import { kacheln, type Reiter, seiteVon, tabellenSchluessel, vorfahren } from './kacheln'

/** Höhe : Breite, solange die Analyse für die Seite keine Maße liefert (A4 hochkant). */
const A4 = 1.414

const REITER: [Reiter, string][] = [
  ['felder', 'Felder'],
  ['tabellen', 'Tabellen'],
  ['text', 'Text'],
]

/** Listeneintrag zu einem Kachel-Schlüssel: Zellen stehen in der Liste unter ihrer Tabelle. */
function listenSchluessel(schluessel: string): string {
  return schluessel.startsWith('zelle:') ? tabellenSchluessel(Number(schluessel.split(':')[1])) : schluessel
}

function Ansicht({ beleg, analyse }: { beleg: BelegDetail; analyse: DiAnalyse }) {
  const datei = original(beleg)
  const pdf = istPdf(datei)
  const [reiter, setReiter] = useState<Reiter>('felder')
  const [auswahl, setAuswahl] = useState<string | null>(null)
  const [ueber, setUeber] = useState<string | null>(null)
  const [suche, setSuche] = useState('')
  const [offen, setOffen] = useState<ReadonlySet<string>>(() => new Set())
  const [seite, setSeite] = useState(1)
  const [seiten, setSeiten] = useState(Math.max(1, analyse.seiten.length))
  const [zoom, setZoom] = useState(100)
  const [drehung, setDrehung] = useState(0)
  const { ref, breite } = useAnzeigebereich((faktor) => setZoom((z) => zoomBegrenzen(z * faktor)))
  const liste = useRef<HTMLDivElement>(null)

  const masse = analyse.seiten.find((s) => s.nummer === seite)
  const verhaeltnis = masse && masse.breite > 0 ? masse.hoehe / masse.breite : A4

  function reiterWechseln(neu: Reiter) {
    setReiter(neu)
    setAuswahl(null)
    setUeber(null)
  }

  function aufklappen(pfad: string) {
    setOffen((alt) => {
      const neu = new Set(alt)
      if (!neu.delete(pfad)) neu.add(pfad)
      return neu
    })
  }

  /** Klick in der Liste oder auf eine Zelle der Details: auswählen und zur Seite des ersten Bereichs blättern. */
  function ausListe(schluessel: string) {
    setAuswahl(schluessel)
    const ziel = seiteVon(analyse, schluessel)
    if (ziel !== null) setSeite(ziel)
  }

  /** Klick auf eine Kachel: auswählen, Vorfahren aufklappen und den Eintrag in Sicht scrollen. */
  function vomBlatt(schluessel: string) {
    const finden = () =>
      [...(liste.current?.querySelectorAll<HTMLElement>('[data-schluessel]') ?? [])].find(
        (el) => el.dataset.schluessel === listenSchluessel(schluessel),
      )
    // flushSync: Der Eintrag muss im DOM stehen, bevor gescrollt wird.
    flushSync(() => {
      setAuswahl(schluessel)
      if (schluessel.startsWith('feld:')) {
        const pfad = schluessel.slice('feld:'.length)
        setOffen((alt) => new Set([...alt, ...vorfahren(pfad)]))
      }
    })
    let eintrag = finden()
    if (!eintrag && suche) {
      // Der Filter blendet den Eintrag aus.
      flushSync(() => setSuche(''))
      eintrag = finden()
    }
    eintrag?.scrollIntoView?.({ block: 'nearest' })
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <section aria-label="Blatt" className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-none items-center text-[13px]">
          <ZoomUndDrehen zoom={zoom} onZoom={setZoom} onDrehen={() => setDrehung((d) => (d + 90) % 360)} />
          <span className="flex-1" />
          <Seitenwahl seite={seite} seiten={pdf ? seiten : 1} onSeite={setSeite} />
        </div>
        <div ref={ref} className="min-h-0 flex-1 overflow-auto rounded-lg bg-segment">
          {/* w-max + m-auto: zentriert, solange das Blatt passt; gezoomt bleibt es nach allen Seiten scrollbar. */}
          <div className="box-border flex min-h-full w-max min-w-full p-4">
            {datei ? (
              <DiBlatt
                url={belegDateiUrl(beleg.id, datei.id, true)}
                pdf={pdf}
                alt={`Original ${beleg.rechnungsnummer ?? beleg.titel}`}
                seite={seite}
                verhaeltnis={verhaeltnis}
                breite={blattBreite(breite, zoom)}
                drehung={drehung}
                onSeiten={setSeiten}
              >
                <KachelEbene
                  kacheln={kacheln(analyse, reiter, seite, auswahl)}
                  ueber={ueber}
                  onWaehlen={vomBlatt}
                  onUeber={setUeber}
                />
              </DiBlatt>
            ) : (
              <p className="gedaempft m-auto text-sm">Kein Original vorhanden.</p>
            )}
          </div>
        </div>
      </section>

      <aside aria-label="Erkannte Elemente" className="flex min-h-0 w-[400px] flex-none flex-col gap-3">
        <Input
          type="search"
          aria-label="Filtern"
          placeholder="Name, Text oder Wert"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
        />
        <div className="segment self-start" role="group" aria-label="Ebene">
          {REITER.map(([wert, name]) => (
            <button key={wert} type="button" aria-pressed={reiter === wert} onClick={() => reiterWechseln(wert)}>
              {name}
            </button>
          ))}
        </div>
        <div ref={liste} className="min-h-0 flex-1 overflow-auto">
          <Elementliste
            analyse={analyse}
            reiter={reiter}
            suche={suche}
            offen={offen}
            onAufklappen={aufklappen}
            auswahl={auswahl}
            ueber={ueber}
            onWaehlen={ausListe}
            onUeber={setUeber}
          />
        </div>
        <section aria-label="Details" className="max-h-[45%] flex-none overflow-auto border-t border-rand pt-3">
          <Details analyse={analyse} auswahl={auswahl} onWaehlen={ausListe} />
        </section>
      </aside>
    </div>
  )
}

/**
 * Großansicht „Erkannte Felder auf dem Beleg“: das Original mit farbigen Kacheln für alles, was Document
 * Intelligence erkannt hat, daneben Liste und Details. Nur gerendert, solange sie offen ist – erst dann wird die
 * Analyse geladen. Ein Dialog statt einer Route, damit das Formular im Tab „Daten“ unberührt bleibt.
 */
export function DiAnalyseDialog({ beleg, onSchliessen }: { beleg: BelegDetail; onSchliessen: () => void }) {
  const abfrage = useDiAnalyse(beleg.id, true)
  const analyse = abfrage.data
  const dateiname = original(beleg)?.pfad.split(/[/\\]/).pop()
  const beschreibung = [
    dateiname,
    analyse ? `analysiert am ${formatDatumZeit(analyse.analysiertAm)}` : null,
    analyse?.modell,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Dialog open onOpenChange={(offen) => !offen && onSchliessen()}>
      <DialogContent className="flex h-[calc(100vh-32px)] max-w-[calc(100vw-32px)] flex-col gap-3 overflow-hidden p-4">
        <DialogHeader className="gap-0.5">
          <DialogTitle>Erkannte Felder auf dem Beleg</DialogTitle>
          <DialogDescription>{beschreibung}</DialogDescription>
        </DialogHeader>
        {abfrage.isPending ? (
          <LadeBereich label="Analyse wird geladen" className="flex min-h-0 flex-1 gap-4">
            <Skelett className="min-h-0 flex-1 rounded-lg" />
            <div className="flex w-[400px] flex-none flex-col gap-3">
              <Skelett hoehe={34} />
              <SkelettText zeilen={10} hoehe={12} />
            </div>
          </LadeBereich>
        ) : abfrage.isError ? (
          <p role="alert" className="m-0 text-sm text-rot-text">
            Die Analyse konnte nicht geladen werden.
          </p>
        ) : analyse ? (
          <Ansicht beleg={beleg} analyse={analyse} />
        ) : (
          <AnalyseFehlt belegId={beleg.id} />
        )}
      </DialogContent>
    </Dialog>
  )
}

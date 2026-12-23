import { useState } from 'react'
import { belegDateiUrl, belegVisualisierungUrl } from '@/api/belege'
import type { BelegDetail, ExtraktionsQuelle } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { Seitenpanel } from '@/components/shell/Seitenpanel'
import { Button } from '@/components/ui/button'
import { formatDatum, formatDatumZeit, formatEuro, formatZahl } from '@/lib/format'
import { blattBreite, knopf, useAnzeigebereich, zoomBegrenzen } from './anzeigebereich'
import { Seitenwahl, ZoomUndDrehen } from './BlattSteuerung'
import { AnalyseFehlt } from './diAnalyse/AnalyseFehlt'
import { DiAnalyseDialog } from './diAnalyse/DiAnalyseDialog'
import { ERechnungBaum } from './erechnung/ERechnungBaum'
import { ansichtsDatei, diAnalyseDatei, istPdf, istXml, original, xmlDatei } from './gemeinsam'
import { PdfSeite } from './PdfSeite'

const quellen: Record<ExtraktionsQuelle, string> = {
  DocumentIntelligence: 'Document Intelligence',
  XRechnung: 'XRechnung',
  ZUGFeRD: 'ZUGFeRD',
  Manuell: 'Manuell',
}

/** „Erkannte Felder“: ausgelesene Kopfdaten mit Quelle und Konfidenz. */
function ErkannteFelder({ beleg }: { beleg: BelegDetail }) {
  const datum = (iso: string | null | undefined) => (iso ? formatDatum(iso) : null)
  const betrag = (wert: number | null | undefined) =>
    wert === null || wert === undefined ? null : formatEuro(wert, beleg.waehrung)
  const felder: [string, string | null | undefined][] = [
    ['Korrespondent', beleg.korrespondent?.name],
    ['Rechnungsnummer', beleg.rechnungsnummer],
    ['Rechnungsdatum', datum(beleg.rechnungsdatum)],
    [
      'Leistungsdatum',
      beleg.leistungVon && beleg.leistungBis
        ? `${formatDatum(beleg.leistungVon)} – ${formatDatum(beleg.leistungBis)}`
        : datum(beleg.leistungsdatum),
    ],
    ['Fällig am', datum(beleg.faelligkeitsdatum)],
    ['Netto', betrag(beleg.netto)],
    ['USt', betrag(beleg.steuer)],
    ['Brutto', betrag(beleg.brutto)],
  ]
  const quelle = quellen[beleg.extraktion.quelle]
  const konfidenz = beleg.extraktion.konfidenz ?? beleg.konfidenz
  return (
    <div className="relative min-h-0 flex-1 overflow-auto">
      <table className="tabelle" aria-label="Erkannte Felder">
        <thead>
          <tr>
            <th scope="col">Feld</th>
            <th scope="col">Wert</th>
            <th scope="col">Quelle</th>
            <th scope="col" className="num">
              Konfidenz
            </th>
          </tr>
        </thead>
        <tbody>
          {felder.map(([name, wert]) => (
            <tr key={name}>
              <td className="gedaempft">{name}</td>
              <td>{wert || '—'}</td>
              <td>{wert ? quelle : '—'}</td>
              <td className="num">
                {wert && konfidenz !== null && konfidenz !== undefined ? formatZahl(konfidenz, 2) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Bild-Original (Foto, Scan) in seinem echten Seitenverhältnis, auf `breite` eingepasst.
 * Gedreht belegt es den gedrehten Platz, statt über den Rand zu laufen und abgeschnitten zu werden.
 */
function BildSeite({ url, alt, breite, drehung }: { url: string; alt: string; breite: number; drehung: number }) {
  // Breite/Höhe des Bildes; bis es geladen ist DIN A4 hochkant.
  const [verhaeltnis, setVerhaeltnis] = useState(Math.SQRT1_2)
  const [fehler, setFehler] = useState(false)
  if (fehler) return <p className="gedaempft m-auto text-sm">Das Bild konnte nicht geladen werden.</p>

  const quer = drehung % 180 !== 0
  const bildBreite = quer ? breite * verhaeltnis : breite
  const bildHoehe = quer ? breite : breite / verhaeltnis
  return (
    <div className="relative m-auto flex-none" style={{ width: breite, height: quer ? bildBreite : bildHoehe }}>
      <img
        src={url}
        alt={alt}
        draggable={false}
        onLoad={(e) => {
          const { naturalWidth: b, naturalHeight: h } = e.currentTarget
          if (b > 0 && h > 0) setVerhaeltnis(b / h)
        }}
        onError={() => setFehler(true)}
        className="absolute top-1/2 left-1/2 max-w-none bg-white shadow-blatt select-none"
        style={{
          width: bildBreite,
          height: bildHoehe,
          transform: `translate(-50%, -50%) rotate(${drehung}deg)`,
        }}
      />
    </div>
  )
}

function Fusszeile({ beleg }: { beleg: BelegDetail }) {
  const datei = original(beleg)
  const pruefung =
    datei?.pruefsummeOk === false
      ? 'SHA-256 weicht ab'
      : datei?.letztePruefungAm
        ? `SHA-256 geprüft ${formatDatumZeit(datei.letztePruefungAm)}`
        : 'SHA-256 noch nicht geprüft'
  return (
    <div className="flex flex-none items-center gap-2 border-t border-rand pt-3 text-xs text-gedaempft-stark">
      <Icon
        name={datei?.pruefsummeOk === false ? 'gpp_bad' : 'lock'}
        className={`text-[18px] ${datei?.pruefsummeOk === false ? 'text-rot-text' : 'text-gruen-text'}`}
      />
      Unveränderbares Original · {pruefung} · Löschsperre bis {formatDatum(beleg.loeschsperreBis)}
    </div>
  )
}

/**
 * Rechte Spalte „Original“ – wie die Vorschau der Belegliste ein Panel unter der Kopfleiste bis zum Fensterrand:
 * PDF, Bild oder Visualisierung der E-Rechnung bzw. die erkannten Felder.
 */
export function Viewer({
  beleg,
  offen,
  onSchliessen,
}: {
  beleg: BelegDetail
  offen: boolean
  onSchliessen: () => void
}) {
  const [modus, setModus] = useState<'original' | 'visualisierung' | 'felder'>('original')
  const datei = ansichtsDatei(beleg)
  // XML-Rechnung mit PDF aus derselben Mail: das PDF zeigen, die Visualisierung der XML bleibt wählbar.
  const beides = datei?.rolle === 'PdfFassung'
  const nurXml = istXml(datei) || modus === 'visualisierung'
  const pdf = istPdf(datei)
  const bild = !!datei?.mimeType.startsWith('image/')
  const [seite, setSeite] = useState(1)
  const [seiten, setSeiten] = useState(Math.max(1, beleg.seitenanzahl))
  const [zoom, setZoom] = useState(100)
  const [drehung, setDrehung] = useState(0)
  const [grossansicht, setGrossansicht] = useState(false)
  const { ref, breite } = useAnzeigebereich((faktor) => setZoom((z) => zoomBegrenzen(z * faktor)))

  const seitenBreite = blattBreite(breite, zoom)
  const blaetterbar = modus === 'original' && (pdf || bild)
  const dateiname = datei?.pfad.split(/[/\\]/).pop()
  // DI-Beleg, dessen Antwort nicht gespeichert ist (ausgelesen, bevor es die Ablage gab).
  const analyseFehlt = beleg.extraktion.quelle === 'DocumentIntelligence' && !diAnalyseDatei(beleg)
  // Mit gespeicherter Analyse lassen sich die Kacheln über PDF oder Bild legen.
  const kachelnMoeglich = !!diAnalyseDatei(beleg) && (pdf || bild)

  return (
    <Seitenpanel
      spalte
      offen={offen}
      // Laptop-Breiten: Titel nur für Screenreader, sichtbar bleibt der Dateiname.
      titel={<span className="max-2xl:sr-only">Original</span>}
      beschreibung={dateiname}
      onSchliessen={onSchliessen}
      aktionen={
        <div className="flex flex-none items-center text-[13px]">
          {blaetterbar && (
            <ZoomUndDrehen zoom={zoom} onZoom={setZoom} onDrehen={() => setDrehung((d) => (d + 90) % 360)} />
          )}
          {kachelnMoeglich && (
            <button
              type="button"
              className={knopf}
              aria-label="Erkannte Felder auf dem Beleg"
              onClick={() => setGrossansicht(true)}
            >
              <Icon name="document_scanner" />
            </button>
          )}
          {/* Herunterladen steht im Menü „Weitere Aktionen“ des Kopfs. */}
          {datei && (
            <a
              href={nurXml ? belegVisualisierungUrl(beleg.id) : belegDateiUrl(beleg.id, datei.id, true)}
              target="_blank"
              rel="noreferrer"
              className={knopf}
              aria-label="In neuem Tab öffnen"
            >
              <Icon name="open_in_new" />
            </a>
          )}
        </div>
      }
    >
      <section aria-label="Original" className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="segment" role="group" aria-label="Ansicht">
            <button type="button" aria-pressed={modus === 'original'} onClick={() => setModus('original')}>
              {istXml(datei) ? 'Visualisierung' : beides ? 'PDF' : 'Original (PDF)'}
            </button>
            {beides && (
              <button
                type="button"
                aria-pressed={modus === 'visualisierung'}
                onClick={() => setModus('visualisierung')}
              >
                Visualisierung
              </button>
            )}
            <button type="button" aria-pressed={modus === 'felder'} onClick={() => setModus('felder')}>
              Erkannte Felder
            </button>
          </div>
          <span className="flex-1" />
          {blaetterbar && <Seitenwahl seite={seite} seiten={pdf ? seiten : 1} onSeite={setSeite} />}
        </div>

        {modus === 'felder' ? (
          <>
            {analyseFehlt && <AnalyseFehlt belegId={beleg.id} />}
            {kachelnMoeglich && (
              <Button size="klein" className="self-start" onClick={() => setGrossansicht(true)}>
                <Icon name="document_scanner" />
                Auf dem Beleg anzeigen
              </Button>
            )}
            {xmlDatei(beleg) ? (
              <ERechnungBaum belegId={beleg.id} ersatz={<ErkannteFelder beleg={beleg} />} />
            ) : (
              <ErkannteFelder beleg={beleg} />
            )}
          </>
        ) : (
          <div
            ref={ref}
            data-testid="anzeigebereich"
            className="min-h-0 flex-1 overflow-auto rounded-lg bg-segment"
            data-drehung={drehung}
          >
            {/* w-max + m-auto: zentriert, solange die Seite passt; gezoomt bleibt sie nach allen Seiten scrollbar. */}
            <div className={`box-border flex p-4 ${nurXml ? 'h-full' : 'min-h-full w-max min-w-full'}`}>
              {!datei ? (
                <p className="gedaempft m-auto text-sm">Kein Original vorhanden.</p>
              ) : nurXml ? (
                <iframe
                  title="Visualisierung der E-Rechnung"
                  src={belegVisualisierungUrl(beleg.id)}
                  sandbox=""
                  className="h-full min-h-[480px] w-full border-0 bg-karte"
                />
              ) : pdf ? (
                <div className="m-auto">
                  <PdfSeite
                    url={belegDateiUrl(beleg.id, datei.id, true)}
                    seite={seite}
                    breite={seitenBreite}
                    drehung={drehung}
                    onSeiten={setSeiten}
                  />
                </div>
              ) : bild ? (
                <BildSeite
                  url={belegDateiUrl(beleg.id, datei.id, true)}
                  alt={`Original ${beleg.rechnungsnummer ?? beleg.titel}`}
                  breite={seitenBreite}
                  drehung={drehung}
                />
              ) : (
                <p className="gedaempft m-auto text-sm">Für dieses Format gibt es keine Vorschau.</p>
              )}
            </div>
          </div>
        )}
        <Fusszeile beleg={beleg} />
      </section>
      {grossansicht && <DiAnalyseDialog beleg={beleg} onSchliessen={() => setGrossansicht(false)} />}
    </Seitenpanel>
  )
}

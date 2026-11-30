import { Link } from '@tanstack/react-router'
import { useId, useState } from 'react'
import { useBeleg } from '@/api/belege'
import { useImportVorgaenge } from '@/api/import'
import { Icon } from '@/components/Icon'
import { formatEuro } from '@/lib/format'
import { cn } from '@/lib/utils'
import { AlsBelegKnopf } from './ImportVorgaenge'
import type { UploadEintrag } from './uploadWarteschlange'
import { Verfolgung } from './Verfolgung'
import {
  aktiveImportStatus,
  karteAusEintrag,
  karteAusVorgang,
  zusammenfassung,
  type DateiArt,
  type Karte,
  type Phase,
  type SchrittZustand,
  type Ton,
} from './verarbeitung'

const dateiDarstellung: Record<DateiArt, { icon: string; klasse: string }> = {
  pdf: { icon: 'picture_as_pdf', klasse: 'bg-rot-flaeche text-rot-text' },
  xml: { icon: 'code', klasse: 'bg-petrol-flaeche text-petrol-text' },
  bild: { icon: 'document_scanner', klasse: 'bg-grau-flaeche text-grau-text' },
  sonst: { icon: 'description', klasse: 'bg-grau-flaeche text-grau-text' },
}

const tonText: Record<Ton, string> = {
  blau: 'text-akzent-text',
  gruen: 'text-gruen-text',
  rot: 'text-rot-text',
  orange: 'text-orange-text',
  grau: 'text-gedaempft-stark',
}

const meldungText: Record<Ton, string> = { ...tonText, blau: 'text-gedaempft-stark', gruen: 'text-text' }

const zustand: Record<
  SchrittZustand,
  { icon: string; text: string; phase: string; schritt: string; schrittIcon: string; phaseIcon: string }
> = {
  ok: {
    icon: 'check_circle',
    phaseIcon: 'check',
    text: 'erledigt',
    phase: 'text-gruen-text font-medium',
    schritt: 'text-text',
    schrittIcon: 'text-gruen-text',
  },
  laeuft: {
    icon: 'progress_activity',
    phaseIcon: 'progress_activity',
    text: 'läuft',
    phase: 'text-akzent-text font-semibold',
    schritt: 'text-akzent-text',
    schrittIcon: 'text-akzent-text',
  },
  fehler: {
    icon: 'error',
    phaseIcon: 'error',
    text: 'fehlgeschlagen',
    phase: 'text-rot-text font-semibold',
    schritt: 'text-rot-text',
    schrittIcon: 'text-rot-text',
  },
  offen: {
    icon: 'radio_button_unchecked',
    phaseIcon: 'radio_button_unchecked',
    text: 'ausstehend',
    phase: 'text-gedaempft/80 font-medium',
    schritt: 'text-gedaempft',
    schrittIcon: 'text-schalter-aus',
  },
  uebersprungen: {
    icon: 'do_not_disturb_on',
    phaseIcon: 'do_not_disturb_on',
    text: 'übersprungen',
    phase: 'text-gedaempft/80 font-medium',
    schritt: 'text-gedaempft/80 line-through',
    schrittIcon: 'text-schalter-aus',
  },
}

const drehen = 'inline-block animate-spin motion-reduce:animate-none'

/**
 * Abschnitt „Aktuelle Verarbeitung“: je Datei eine Karte mit Fortschritt über die fünf Phasen der Pipeline und
 * aufklappbaren Einzelschritten. Zeigt die Uploads dieser Sitzung und alle laufenden oder wartenden Vorgänge der
 * anderen Quellen; ein Vorgang, der hier lief, bleibt bis zum Verlassen der Seite mit seinem Ergebnis stehen.
 */
export function AktuelleVerarbeitung({
  eintraege,
  onEntfernen,
  onErneut,
}: {
  eintraege: UploadEintrag[]
  onEntfernen: (id: string) => void
  onErneut: (id: string) => void
}) {
  const { data } = useImportVorgaenge({ tage: 7, seite: 1 })
  const [gesehen, setGesehen] = useState<readonly string[]>([])
  const [ausgeblendet, setAusgeblendet] = useState<readonly string[]>([])
  const [offen, setOffen] = useState<readonly string[]>([])

  const vorgaenge = data?.eintraege ?? []
  const neu = vorgaenge.filter((v) => aktiveImportStatus.includes(v.status) && !gesehen.includes(v.id))
  if (neu.length) setGesehen([...gesehen, ...neu.map((v) => v.id)])

  const eigene = new Set(eintraege.flatMap((e) => [e.vorgang?.id, e.vorgangId]))
  const karten = [
    ...eintraege.map(karteAusEintrag),
    ...vorgaenge
      .filter(
        (v) =>
          (aktiveImportStatus.includes(v.status) || gesehen.includes(v.id)) &&
          !eigene.has(v.id) &&
          !ausgeblendet.includes(v.id),
      )
      .map(karteAusVorgang),
  ].sort((a, b) => b.zeit - a.zeit)

  if (!karten.length) return null
  return (
    <section className="flex flex-col gap-3" aria-labelledby="aktuelle-verarbeitung">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="aktuelle-verarbeitung" className="m-0 text-base font-semibold">
          Aktuelle Verarbeitung
        </h2>
        <span className="gedaempft text-[13px]">{zusammenfassung(karten)}</span>
      </div>
      {eintraege.map(
        (e) => e.status === 'verarbeitung' && (e.vorgang ?? e.vorgangId) && <Verfolgung key={e.id} eintrag={e} />,
      )}
      {karten.map((k) => (
        <VerarbeitungsKarte
          key={k.id}
          karte={k}
          offen={offen.includes(k.id)}
          onUmschalten={() => setOffen(offen.includes(k.id) ? offen.filter((x) => x !== k.id) : [...offen, k.id])}
          onEntfernen={() => (k.eintragId ? onEntfernen(k.eintragId) : setAusgeblendet([...ausgeblendet, k.id]))}
          onErneut={onErneut}
        />
      ))}
    </section>
  )
}

function VerarbeitungsKarte({
  karte: k,
  offen,
  onUmschalten,
  onEntfernen,
  onErneut,
}: {
  karte: Karte
  offen: boolean
  onUmschalten: () => void
  onEntfernen: () => void
  onErneut: (id: string) => void
}) {
  const schritteId = useId()
  const datei = dateiDarstellung[k.datei]
  return (
    <article
      className={cn('karte flex flex-col gap-3 px-4 py-3.5', k.ton === 'rot' && 'border-rot-text/30')}
      aria-label={k.name}
      data-testid={k.eintragId ? 'upload-eintrag' : 'verarbeitung-eintrag'}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={cn('flex h-10 w-10 flex-none items-center justify-center rounded-[10px]', datei.klasse)}>
          <Icon name={datei.icon} className="text-[22px]" />
        </span>
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-0.5">
          <span className="truncate text-sm font-semibold" title={k.name}>
            {k.name}
          </span>
          <span className="gedaempft text-xs">{k.meta}</span>
        </div>
        <div className="flex flex-none items-center gap-2.5">
          <span className={cn('inline-flex items-center gap-[5px] text-[13px] font-medium', tonText[k.ton])}>
            <Icon name={k.statusIcon} className={cn('text-[18px]', k.laeuft && drehen)} />
            {k.status}
          </span>
          <span
            className={cn(
              'min-w-12 text-right text-lg font-semibold tabular-nums',
              k.ton === 'rot' ? 'text-rot-text' : 'text-text',
            )}
          >
            {k.prozent} %
          </span>
          {!k.laeuft && (
            <button
              type="button"
              className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] text-gedaempft-stark hover:bg-hover hover:text-text"
              aria-label={`${k.name} ${k.eintragId ? 'entfernen' : 'ausblenden'}`}
              onClick={onEntfernen}
            >
              <Icon name="close" className="text-[18px]" />
            </button>
          )}
        </div>
      </div>

      <div
        className="flex gap-1"
        role="progressbar"
        aria-label={`Fortschritt ${k.name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={k.prozent}
      >
        {k.phasen.map((p) => (
          <PhasenBalken key={p.name} phase={p} farbe={k.ton === 'gruen' ? 'bg-gruen-text' : 'bg-akzent'} />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px]">
        <span className={cn('flex min-w-0 flex-[1_1_240px] items-center gap-2', meldungText[k.ton])}>
          {k.belegId ? <BelegNotiz belegId={k.belegId} ersatz={k.meldung} /> : k.meldung}
        </span>
        <AktionKnopf karte={k} onErneut={onErneut} />
        <button
          type="button"
          className="ml-auto inline-flex h-[30px] items-center gap-0.5 rounded-[7px] pr-1 pl-2 text-xs font-medium text-gedaempft-stark hover:bg-hover hover:text-text"
          aria-expanded={offen}
          aria-controls={offen ? schritteId : undefined}
          onClick={onUmschalten}
        >
          {k.schrittInfo}
          <Icon
            name="expand_more"
            className={cn(
              'text-[18px] transition-transform duration-200 motion-reduce:transition-none',
              offen && 'rotate-180',
            )}
          />
        </button>
      </div>

      {offen && (
        <div
          id={schritteId}
          className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3.5 rounded-[10px] border border-linie bg-tabellenkopf px-3.5 py-3"
        >
          {k.phasen.map((p) => (
            <div key={p.name} className="flex min-w-0 flex-col gap-1">
              <span className="text-[11px] font-semibold tracking-[0.06em] text-gedaempft uppercase">{p.name}</span>
              <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={`Schritte ${p.name}`}>
                {p.schritte.map((s) => {
                  const z = zustand[s.zustand]
                  return (
                    <li
                      key={s.name}
                      className={cn('flex items-center gap-1.5 text-[13px] leading-[1.3]', z.schritt)}
                      title={`${s.name}: ${z.text}`}
                      data-status={s.zustand}
                    >
                      <Icon
                        name={z.icon}
                        className={cn('text-base', z.schrittIcon, s.zustand === 'laeuft' && drehen)}
                      />
                      {s.name}
                      <span className="sr-only"> ({z.text})</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </article>
  )
}

function PhasenBalken({ phase: p, farbe }: { phase: Phase; farbe: string }) {
  const z = zustand[p.zustand]
  return (
    <div className="flex min-w-0 flex-col gap-1.5" style={{ flex: `${p.schritte.length} 1 0` }} data-phase={p.name}>
      <span className="block h-1.5 overflow-hidden rounded-[3px] bg-segment">
        <span
          className={cn(
            'block h-full rounded-[3px] transition-[width,background-color] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
            p.zustand === 'fehler' ? 'bg-rot-text' : farbe,
          )}
          style={{ width: `${p.fuellung}%` }}
        />
      </span>
      <span className={cn('flex min-w-0 items-center gap-1 text-xs', z.phase)}>
        <Icon name={z.phaseIcon} className={cn('flex-none text-[15px]', p.zustand === 'laeuft' && drehen)} />
        <span className="truncate">{p.name}</span>
        <span className="sr-only"> ({z.text})</span>
      </span>
    </div>
  )
}

function AktionKnopf({ karte: k, onErneut }: { karte: Karte; onErneut: (id: string) => void }) {
  const a = k.aktion
  if (!a) return null
  switch (a.art) {
    case 'beleg':
      return (
        <Link to="/belege/$belegId" params={{ belegId: a.belegId }} className="btn btn-klein">
          Beleg öffnen
        </Link>
      )
    case 'original':
      return (
        <Link to="/belege/$belegId" params={{ belegId: a.belegId }} className="btn btn-klein">
          Original ansehen
        </Link>
      )
    case 'alsBeleg':
      return <AlsBelegKnopf vorgang={{ id: a.vorgangId, dateiname: a.dateiname }} className="btn btn-klein" />
    case 'erneut':
      return (
        <button type="button" className="btn btn-klein" onClick={() => onErneut(a.eintragId)}>
          <Icon name="refresh" />
          Erneut versuchen
        </button>
      )
  }
}

/** „Druckerei Weller · 26-0931 · 96,40 €“, solange der Beleg lädt das Ergebnis des Vorgangs. */
function BelegNotiz({ belegId, ersatz }: { belegId: string; ersatz: string }) {
  const { data } = useBeleg(belegId)
  const teile = data
    ? [data.korrespondent?.name, data.rechnungsnummer, data.brutto == null ? null : formatEuro(data.brutto)].filter(
        Boolean,
      )
    : []
  return <>{teile.length ? teile.join(' · ') : ersatz}</>
}

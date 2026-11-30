import { type ReactNode, useMemo, useState } from 'react'
import { useERechnungInhalt } from '@/api/belege'
import { ApiFehler } from '@/api/client'
import type { ERechnungInhalt, ERechnungKnoten, ERechnungSyntax } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LadeBereich, SkelettText } from '@/components/ui/skelett'
import { Angabe, angabenListe } from '../Angabe'
import { allePfadeMitKindern, type BaumZeile, filtern, groesse, kurz, sichtbareZeilen, startAufgeklappt } from './baum'

const syntaxNamen: Record<ERechnungSyntax, string> = {
  Cii: 'CII',
  UblRechnung: 'UBL Rechnung',
  UblGutschrift: 'UBL Gutschrift',
  Unbekannt: 'Unbekannt',
}

const hinweise = {
  PruefdienstNichtErreichbar:
    'Der Prüfdienst ist nicht erreichbar. Der Inhalt erscheint ohne Bezeichnungen und ohne Zuordnung zu den Feldern des Belegs.',
  NichtUnterstuetzt:
    'Für dieses Format liefert der Prüfdienst keine Bezeichnungen (z. B. ZUGFeRD 1). Der Inhalt erscheint ohne Bezeichnungen.',
} as const

const klappKnopf =
  'inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gedaempft-stark hover:bg-hover'
const eintragKnopf =
  'flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1 text-left text-[13px] text-text hover:bg-hover aria-pressed:bg-akzent-zart'

/** Inhalt der E-Rechnungs-XML als Baum; ohne XML (404) erscheint `ersatz`. */
export function ERechnungBaum({ belegId, ersatz }: { belegId: string; ersatz: ReactNode }) {
  const abfrage = useERechnungInhalt(belegId, true)
  if (abfrage.isPending)
    return (
      <LadeBereich label="Inhalt wird geladen" className="flex flex-col gap-2">
        <SkelettText zeilen={12} hoehe={12} />
      </LadeBereich>
    )
  if (abfrage.isError)
    return (
      <p role="alert" className="m-0 text-sm text-rot-text">
        {abfrage.error instanceof ApiFehler && abfrage.error.status === 422
          ? abfrage.error.titel
          : 'Der Inhalt der E-Rechnung konnte nicht geladen werden.'}
      </p>
    )
  if (!abfrage.data) return <>{ersatz}</>
  return <ERechnungInhaltAnsicht key={belegId} inhalt={abfrage.data} />
}

export function ERechnungInhaltAnsicht({ inhalt }: { inhalt: ERechnungInhalt }) {
  const { wurzel } = inhalt
  const [suche, setSuche] = useState('')
  const [auf, setAuf] = useState(() => startAufgeklappt(wurzel))
  const [filterAuf, setFilterAuf] = useState<Set<string>>(() => new Set())
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)
  const filter = useMemo(() => filtern(wurzel, suche), [wurzel, suche])
  const aktivAuf = filter ? filterAuf : auf
  const setzeAuf = filter ? setFilterAuf : setAuf
  const zeilen = useMemo(() => sichtbareZeilen(wurzel, aktivAuf, filter), [wurzel, aktivAuf, filter])

  function sucheAendern(wert: string) {
    setSuche(wert)
    setFilterAuf(filtern(wurzel, wert)?.aufgeklappt ?? new Set())
  }

  function umschalten(pfad: string) {
    setzeAuf((alt) => {
      const neu = new Set(alt)
      if (neu.has(pfad)) neu.delete(pfad)
      else neu.add(pfad)
      return neu
    })
  }

  return (
    <section aria-label="Inhalt der E-Rechnung" className="flex min-h-0 flex-1 flex-col gap-2">
      <Kopf inhalt={inhalt} />
      {inhalt.beschriftung !== 'Vollstaendig' && (
        <p role="status" className="m-0 rounded-md bg-orange-flaeche px-3 py-2 text-[13px] text-orange-text">
          {hinweise[inhalt.beschriftung]}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Input
          type="search"
          aria-label="Filtern"
          placeholder="Bezeichnung, BT/BG, Element oder Wert"
          value={suche}
          onChange={(e) => sucheAendern(e.target.value)}
          className="min-w-0 flex-1"
        />
        <Button size="klein" onClick={() => setzeAuf(allePfadeMitKindern(wurzel))}>
          Alle auf
        </Button>
        <Button size="klein" onClick={() => setzeAuf(new Set([wurzel.pfad]))}>
          Alle zu
        </Button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-auto">
        {filter && filter.treffer.size === 0 ? (
          <p className="gedaempft m-0 p-2 text-sm">Keine Treffer.</p>
        ) : (
          <ul aria-label="Elemente der E-Rechnung" className="m-0 list-none p-0">
            {zeilen.map((z) => (
              <Zeile
                key={z.knoten.pfad}
                zeile={z}
                auf={aktivAuf.has(z.knoten.pfad)}
                gewaehlt={gewaehlt === z.knoten.pfad}
                onUmschalten={umschalten}
                onWaehlen={(pfad) => setGewaehlt((alt) => (alt === pfad ? null : pfad))}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function Kopf({ inhalt }: { inhalt: ERechnungInhalt }) {
  const quelle = `${inhalt.rolle === 'EingebettetesXml' ? 'eingebettete XML' : 'Original'} ${inhalt.datei}`
  return (
    <dl aria-label="Angaben zur E-Rechnung" role="list" className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
      <KopfAngabe titel="Syntax">{syntaxNamen[inhalt.syntax]}</KopfAngabe>
      {inhalt.profil && (
        <KopfAngabe titel="Profil">
          <span title={inhalt.profil}>{inhalt.profil}</span>
        </KopfAngabe>
      )}
      <KopfAngabe titel="Elemente">{inhalt.elemente.toLocaleString('de-DE')}</KopfAngabe>
      <KopfAngabe titel="Quelle">{quelle}</KopfAngabe>
    </dl>
  )
}

function KopfAngabe({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <div role="listitem" className="flex min-w-0 max-w-full gap-1">
      <dt className="text-gedaempft">{titel}</dt>
      <dd className="m-0 min-w-0 truncate">{children}</dd>
    </div>
  )
}

function Zeile({
  zeile,
  auf,
  gewaehlt,
  onUmschalten,
  onWaehlen,
}: {
  zeile: BaumZeile
  auf: boolean
  gewaehlt: boolean
  onUmschalten: (pfad: string) => void
  onWaehlen: (pfad: string) => void
}) {
  const { knoten, tiefe } = zeile
  const titel = knoten.begriffe[0]?.bezeichnung || null
  return (
    <li>
      <div className="flex items-center gap-0.5" style={{ paddingLeft: tiefe * 16 }}>
        {knoten.kinder.length > 0 ? (
          <button
            type="button"
            className={klappKnopf}
            aria-expanded={auf}
            aria-label={`${knoten.name} ${auf ? 'zuklappen' : 'aufklappen'}`}
            onClick={() => onUmschalten(knoten.pfad)}
          >
            <Icon name={auf ? 'expand_more' : 'chevron_right'} className="text-[18px]" />
          </button>
        ) : (
          <span className="w-6 flex-none" />
        )}
        <button
          type="button"
          className={eintragKnopf}
          aria-pressed={gewaehlt}
          title={knoten.pfad}
          onClick={() => onWaehlen(knoten.pfad)}
        >
          {titel ? (
            <span className="min-w-0 shrink-[2] truncate">{titel}</span>
          ) : (
            <span className="min-w-0 shrink-[2] truncate font-mono text-xs">{knoten.name}</span>
          )}
          {knoten.begriffe.map((b) => (
            <span key={b.id} className="flex-none rounded bg-hover px-1 font-mono text-[11px] text-gedaempft">
              {b.id}
            </span>
          ))}
          <Kurzinhalt knoten={knoten} />
          {knoten.verwendetFuer && (
            <span className="ml-auto min-w-0 shrink-[4] truncate text-xs text-akzent-text">
              → {knoten.verwendetFuer}
            </span>
          )}
        </button>
      </div>
      {gewaehlt && <Details knoten={knoten} tiefe={tiefe} />}
    </li>
  )
}

function Kurzinhalt({ knoten }: { knoten: ERechnungKnoten }) {
  const attribute = knoten.attribute.map((a) => `${a.name}=${a.wert}`).join(' ')
  const wert = knoten.anhang ? `Anhang · ${groesse(knoten.anhang.bytes)}` : knoten.wert ? kurz(knoten.wert, 80) : ''
  if (!wert && !attribute) return null
  // Der Wert behält mindestens 40 % der Zeile; Bezeichnung und „→ Feld“ werden zuerst gekürzt.
  return (
    <span className="min-w-[40%] flex-1 truncate">
      {wert && <span className="text-text">{wert}</span>}
      {attribute && <span className="ml-1.5 font-mono text-[11px] text-gedaempft">{attribute}</span>}
    </span>
  )
}

function Details({ knoten, tiefe }: { knoten: ERechnungKnoten; tiefe: number }) {
  const anhang = knoten.anhang
  return (
    <div
      role="group"
      aria-label={`Details zu ${knoten.name}`}
      className="my-1 mr-1 rounded-md border border-solid border-rand p-2"
      style={{ marginLeft: tiefe * 16 + 28 }}
    >
      <dl className={angabenListe}>
        <Angabe titel="Element">{knoten.name}</Angabe>
        <Angabe titel="Pfad" kopieren={knoten.pfad}>
          <span className="font-mono text-xs">{knoten.pfad}</span>
        </Angabe>
        {knoten.begriffe.map((b) => (
          <Angabe key={b.id} titel={b.id}>
            {b.bezeichnung || '—'}
          </Angabe>
        ))}
        {knoten.verwendetFuer && <Angabe titel="Verwendet für">{knoten.verwendetFuer}</Angabe>}
        {knoten.wert !== null && (
          <Angabe titel="Wert" kopieren={knoten.wert || null}>
            {knoten.wert || '—'}
          </Angabe>
        )}
        {anhang && (
          <Angabe titel="Anhang">
            {[groesse(anhang.bytes), anhang.dateiname, anhang.mimeType].filter(Boolean).join(' · ')}
          </Angabe>
        )}
        {knoten.attribute.map((a) => (
          <Angabe key={a.name} titel={`@${a.name}`} kopieren={a.wert}>
            {a.wert}
            {a.begriffe.length > 0 && (
              <span className="ml-2 text-xs text-gedaempft">
                {a.begriffe.map((b) => `${b.id} ${b.bezeichnung}`.trim()).join(', ')}
              </span>
            )}
          </Angabe>
        ))}
      </dl>
    </div>
  )
}

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useKorrespondenten } from '@/api/korrespondenten'
import { useKategorien, useTags } from '@/api/tags'
import type {
  AuswertungAnzeige,
  AuswertungFilter,
  AuswertungGruppierung,
  AuswertungKachel,
  AuswertungKennzahl,
  BelegAnsicht,
  Belegart,
  Kachel,
  KachelLayout,
  Zahlstatus,
} from '@/api/typen'
import { KategorieAuswahl } from '@/components/auswahl/KategorieAuswahl'
import { KorrespondentAuswahl } from '@/components/auswahl/KorrespondentAuswahl'
import { TagAuswahl } from '@/components/auswahl/TagAuswahl'
import { Chip } from '@/components/Chip'
import { Icon } from '@/components/Icon'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { KachelFehlergrenze } from '../kachel/KachelFehlergrenze'
import { kachelGroesse } from '../raster/layout'
import { bewegen, groesseAendern, platzieren } from '../raster/layoutBearbeiten'
import type { KachelUmgebung } from '../raster/Raster'
import { kachelRegeln, limitErlaubt, vorjahrErlaubt } from '../regeln'
import { platzText, platzVon, umsortieren } from './handyReihenfolge'
import {
  anzeigeOptionen,
  anzeigeText,
  gruppierungText,
  kachelAnpassen,
  kennzahlText,
  unterteilungOptionen,
  zeitraumText,
} from './kachelForm'
import { KachelVorschau } from './KachelVorschau'

const ansichtText: Record<BelegAnsicht, string> = {
  Alle: 'Alle',
  Inbox: 'Inbox',
  ZuPruefen: 'Zu prüfen',
  Offen: 'Offen',
  Ueberfaellig: 'Überfällig',
}
const zahlstatusText: Record<Zahlstatus, string> = {
  Offen: 'Offen',
  Bezahlt: 'Bezahlt',
  Ueberfaellig: 'Überfällig',
  WirdEingezogen: 'Wird eingezogen',
}
/** Icons der Anzeigearten – dieselben wie im Katalog. */
const anzeigeIcon: Record<AuswertungAnzeige, string> = {
  Zahl: 'pin',
  Balken: 'bar_chart',
  Linie: 'show_chart',
  Ring: 'donut_large',
  Rangliste: 'format_list_numbered',
  Tabelle: 'table',
}
const richtungen = [
  ['Eingang', 'Eingang'],
  ['Ausgang', 'Ausgang'],
  [null, 'Beide'],
] as const
const belegarten: Belegart[] = ['Rechnung', 'Gutschrift', 'Quittung']
const { maxTitelLaenge } = kachelRegeln.dashboard
const { maxFilterIds } = kachelRegeln

/** Text der Ansage nach jeder Änderung von Lage oder Größe (1-basiert wie die Felder). */
export function lageText({ x, y, b, h }: KachelLayout): string {
  return `Spalte ${x + 1}, Zeile ${y + 1}, Breite ${b}, Höhe ${h}`
}

/**
 * Feld mit Beschriftung. Ein Hinweis (etwa warum das Feld gesperrt ist) steht nicht sichtbar darunter: Er erscheint
 * als Tooltip am Feld und ist für Screenreader die Beschreibung (`hinweisId` an das Eingabeelement geben).
 */
function Feld({
  label,
  hinweis,
  children,
}: {
  label: string
  hinweis?: string
  children: (id: string, hinweisId?: string) => ReactNode
}) {
  const id = useId()
  const hinweisId = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1" title={hinweis}>
      <label className="label m-0" htmlFor={id}>
        {label}
      </label>
      {children(id, hinweis ? hinweisId : undefined)}
      {hinweis && (
        <span id={hinweisId} className="sr-only">
          {hinweis}
        </span>
      )}
    </div>
  )
}

/** Wert der Option „keine Angabe“ – Radix erlaubt keinen leeren Wert an einer Option. */
const KEINE = '__keine__'

/** Auswahlfeld aus einer Wert-Text-Tabelle; `leer` setzt eine erste Option für „keine Angabe“ davor. */
function Auswahl<T extends string>({
  id,
  beschreibung,
  wert,
  texte,
  leer,
  gesperrt,
  optionGesperrt,
  onAendern,
}: {
  id: string
  /** ID eines Elements, das das Feld beschreibt (`aria-describedby`). */
  beschreibung?: string
  wert: T | null | undefined
  texte: Record<T, string>
  leer?: string
  gesperrt?: boolean
  optionGesperrt?: (wert: T) => boolean
  onAendern: (wert: T | null) => void
}) {
  return (
    <Select
      value={wert ?? (leer ? KEINE : '')}
      disabled={gesperrt}
      onValueChange={(w) => onAendern(w === KEINE ? null : (w as T))}
    >
      <SelectTrigger id={id} aria-describedby={beschreibung}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {leer && <SelectItem value={KEINE}>{leer}</SelectItem>}
        {(Object.entries(texte) as [T, string][]).map(([w, text]) => (
          <SelectItem key={w} value={w} disabled={optionGesperrt?.(w)}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Abschnitt mit Überschrift in Kapitälchen. */
function Abschnitt({ titel, children }: { titel: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="m-0 text-[11px] font-semibold tracking-wider text-gedaempft-stark uppercase">
        {titel}
      </h3>
      {children}
    </section>
  )
}

/**
 * Schalter mit Beschriftung links, so hoch wie ein Eingabefeld (steht im Raster neben einem). Gesperrt nennt er den
 * Grund als Tooltip und als Beschreibung für Screenreader.
 */
function Schalter({
  label,
  wert,
  gesperrt,
  onAendern,
}: {
  label: string
  wert: boolean
  gesperrt?: string
  onAendern: (wert: boolean) => void
}) {
  const id = useId()
  const grundId = useId()
  return (
    <div className="flex min-h-9 w-full items-center justify-between gap-3" title={gesperrt}>
      <label htmlFor={id} className={cn('text-sm', gesperrt && 'text-gedaempft')}>
        {label}
      </label>
      <Switch
        id={id}
        checked={wert && !gesperrt}
        disabled={!!gesperrt}
        aria-describedby={gesperrt ? grundId : undefined}
        onCheckedChange={onAendern}
      />
      {gesperrt && (
        <span id={grundId} className="sr-only">
          {gesperrt}
        </span>
      )}
    </div>
  )
}

/** Zwei Felder nebeneinander; ein Schalter in der zweiten Spalte sitzt auf der Höhe des Eingabefelds daneben. */
function Paar({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 items-end gap-x-4 gap-y-3">{children}</div>
}

/** Wie viele Filter über die Richtung hinaus gesetzt sind (Zahl am Reiter „Filter“). */
function filterAnzahl(filter: AuswertungFilter): number {
  return (
    (filter.belegarten.length > 0 ? 1 : 0) +
    (filter.ansicht && filter.ansicht !== 'Alle' ? 1 : 0) +
    (filter.zahlstatus ? 1 : 0) +
    filter.kategorieIds.length +
    filter.korrespondentIds.length +
    filter.tagIds.length
  )
}

/** Liste von IDs als Chips mit „entfernen“ und einer Auswahl zum Hinzufügen (höchstens `maxFilterIds`). */
function IdListe({
  label,
  ids,
  namen,
  onAendern,
  auswahl,
}: {
  label: string
  ids: string[]
  namen: Map<string, string>
  onAendern: (ids: string[]) => void
  auswahl: (ausloeser: ReactNode) => ReactNode
}) {
  const voll = ids.length >= maxFilterIds
  return (
    <div className="flex flex-col gap-1.5 py-2.5">
      <div className="flex min-h-7 items-center gap-2">
        <span className="label m-0 flex-1">{label}</span>
        {ids.length === 0 && <span className="text-[13px] text-gedaempft">Alle</span>}
        {voll && <span className="sr-only">Höchstens {maxFilterIds} Einträge.</span>}
        {!voll &&
          auswahl(
            <button
              type="button"
              className="btn btn-klein size-7 justify-center p-0"
              aria-label={`${label} hinzufügen`}
              title={`${label} hinzufügen`}
            >
              <Icon name="add" />
            </button>,
          )}
      </div>
      {ids.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {ids.map((id) => (
            <Chip key={id} ton="grau" onEntfernen={() => onAendern(ids.filter((i) => i !== id))}>
              {namen.get(id) ?? 'Unbekannt'}
            </Chip>
          ))}
        </div>
      )}
    </div>
  )
}

type Aendern = (teil: Partial<AuswertungKachel>) => void

/** Reiter „Inhalt“ einer Auswertung: Darstellung, Daten und Gruppen – jeweils zwei Felder nebeneinander. */
function InhaltFelder({ definition, aendern }: { definition: AuswertungKachel; aendern: Aendern }) {
  const unterteilungen = unterteilungOptionen(definition)
  const unterteilungGesperrt = unterteilungen.every((o) => o.grund)
  const unterteilungTexte = Object.fromEntries(
    unterteilungen.map((o) => [
      o.wert,
      gruppierungText[o.wert] + (o.grund && !unterteilungGesperrt ? ` – ${o.grund}` : ''),
    ]),
  ) as Record<AuswertungGruppierung, string>
  const limitMoeglich = limitErlaubt(definition.gruppierung)

  return (
    <>
      <Abschnitt titel="Darstellung">
        <Anzeigearten definition={definition} onWahl={(anzeige) => aendern({ anzeige })} />
      </Abschnitt>

      <Abschnitt titel="Daten">
        <Paar>
          <Feld label="Kennzahl">
            {(id) => (
              <Auswahl
                id={id}
                wert={definition.kennzahl}
                texte={kennzahlText}
                onAendern={(kennzahl) => kennzahl && aendern({ kennzahl })}
              />
            )}
          </Feld>
          <Feld label="Nebenkennzahl">
            {(id) => (
              <Auswahl<AuswertungKennzahl>
                id={id}
                wert={definition.nebenkennzahl}
                texte={kennzahlText}
                leer="Keine"
                optionGesperrt={(w) => w === definition.kennzahl}
                onAendern={(nebenkennzahl) => aendern({ nebenkennzahl })}
              />
            )}
          </Feld>
          <Feld label="Zeitraum">
            {(id) => (
              <Auswahl
                id={id}
                wert={definition.zeitraum}
                texte={zeitraumText}
                onAendern={(zeitraum) => zeitraum && aendern({ zeitraum })}
              />
            )}
          </Feld>
          <Schalter
            label="Vergleich mit dem Vorjahr"
            wert={definition.vergleichVorjahr}
            gesperrt={!vorjahrErlaubt(definition.zeitraum) ? 'Nicht beim Zeitraum „Gesamt“' : undefined}
            onAendern={(vergleichVorjahr) => aendern({ vergleichVorjahr })}
          />
        </Paar>
      </Abschnitt>

      <Abschnitt titel="Gruppen">
        <Paar>
          <Feld label="Gruppierung">
            {(id) => (
              <Auswahl
                id={id}
                wert={definition.gruppierung}
                texte={gruppierungText}
                onAendern={(gruppierung) => gruppierung && aendern({ gruppierung })}
              />
            )}
          </Feld>
          <Feld label="Unterteilung" hinweis={unterteilungGesperrt ? unterteilungen[0]?.grund : undefined}>
            {(id, hinweisId) => (
              <Auswahl
                id={id}
                beschreibung={hinweisId}
                wert={definition.unterteilung}
                texte={unterteilungTexte}
                leer="Keine"
                gesperrt={unterteilungGesperrt}
                optionGesperrt={(w) => !!unterteilungen.find((o) => o.wert === w)?.grund}
                onAendern={(w) => aendern({ unterteilung: w as AuswertungKachel['unterteilung'] })}
              />
            )}
          </Feld>
          <Feld label="Limit" hinweis={limitMoeglich ? undefined : 'Nur ohne Zeitachse'}>
            {(id, hinweisId) => (
              <Input
                id={id}
                type="number"
                min={kachelRegeln.limit.minimum}
                max={kachelRegeln.limit.maximum}
                disabled={!limitMoeglich}
                placeholder="Alle"
                aria-describedby={hinweisId}
                value={definition.limit ?? ''}
                onChange={(e) => {
                  const zahl = e.target.value === '' ? null : Math.trunc(Number(e.target.value))
                  if (zahl === null || Number.isFinite(zahl)) aendern({ limit: zahl })
                }}
              />
            )}
          </Feld>
          <Schalter
            label="Leere Gruppe ausblenden"
            wert={definition.leereGruppeAusblenden}
            onAendern={(leereGruppeAusblenden) => aendern({ leereGruppeAusblenden })}
          />
        </Paar>
      </Abschnitt>
    </>
  )
}

/** Reiter „Filter“ einer Auswertung: Richtung, Belegarten, Ansicht und Zahlstatus, dann Kategorien, Korrespondenten, Tags. */
function FilterFelder({ definition, aendern }: { definition: AuswertungKachel; aendern: Aendern }) {
  const kategorien = useKategorien()
  const korrespondenten = useKorrespondenten()
  const tags = useTags()
  const filter = definition.filter
  const filterAendern = (teil: Partial<AuswertungFilter>) => aendern({ filter: { ...filter, ...teil } })
  const namen = <T extends { id: string; name: string }>(liste: T[] | undefined) =>
    new Map((liste ?? []).map((e) => [e.id, e.name]))

  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="label m-0" aria-hidden>
          Richtung
        </span>
        <div className="segment w-full" role="group" aria-label="Richtung">
          {richtungen.map(([wert, text]) => (
            <button
              key={text}
              type="button"
              className="flex-1"
              aria-pressed={filter.richtung === wert}
              onClick={() => filterAendern({ richtung: wert })}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
      <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
        <legend className="label m-0 mb-1 flex w-full p-0">
          Belegarten
          {filter.belegarten.length === 0 && (
            <span className="ml-auto text-[13px] font-normal text-gedaempft">Alle</span>
          )}
        </legend>
        <div className="flex flex-wrap gap-x-5 gap-y-1.5">
          {belegarten.map((art) => (
            <Haken
              key={art}
              label={art}
              wert={filter.belegarten.includes(art)}
              onAendern={(an) =>
                filterAendern({
                  belegarten: an ? [...filter.belegarten, art] : filter.belegarten.filter((b) => b !== art),
                })
              }
            />
          ))}
        </div>
      </fieldset>
      <Paar>
        <Feld label="Ansicht">
          {(id) => (
            <Auswahl
              id={id}
              wert={filter.ansicht}
              texte={ansichtText}
              onAendern={(ansicht) => ansicht && filterAendern({ ansicht })}
            />
          )}
        </Feld>
        <Feld label="Zahlstatus">
          {(id) => (
            <Auswahl
              id={id}
              wert={filter.zahlstatus}
              texte={zahlstatusText}
              leer="Alle"
              onAendern={(zahlstatus) => filterAendern({ zahlstatus })}
            />
          )}
        </Feld>
      </Paar>
      <div className="flex flex-col divide-y divide-linie border-y border-linie">
        <IdListe
          label="Kategorien"
          ids={filter.kategorieIds}
          namen={namen(kategorien.data)}
          onAendern={(kategorieIds) => filterAendern({ kategorieIds })}
          auswahl={(ausloeser) => (
            <KategorieAuswahl
              wert={null}
              leerText="Kategorie wählen"
              onAendern={(id) => {
                if (id && !filter.kategorieIds.includes(id))
                  filterAendern({ kategorieIds: [...filter.kategorieIds, id] })
              }}
              ausloeser={ausloeser}
            />
          )}
        />
        <IdListe
          label="Korrespondenten"
          ids={filter.korrespondentIds}
          namen={namen(korrespondenten.data)}
          onAendern={(korrespondentIds) => filterAendern({ korrespondentIds })}
          auswahl={(ausloeser) => (
            <KorrespondentAuswahl
              wert={null}
              onAendern={(id) => {
                if (!filter.korrespondentIds.includes(id))
                  filterAendern({ korrespondentIds: [...filter.korrespondentIds, id] })
              }}
              ausloeser={ausloeser}
            />
          )}
        />
        <IdListe
          label="Tags"
          ids={filter.tagIds}
          namen={namen(tags.data)}
          onAendern={(tagIds) => filterAendern({ tagIds })}
          auswahl={(ausloeser) => (
            <TagAuswahl
              systemTagsWaehlbar
              gewaehlt={filter.tagIds}
              onAendern={(tagIds) => filterAendern({ tagIds: tagIds.slice(0, maxFilterIds) })}
              ausloeser={ausloeser}
            />
          )}
        />
      </div>
    </>
  )
}

function Haken({ label, wert, onAendern }: { label: string; wert: boolean; onAendern: (wert: boolean) => void }) {
  const id = useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={wert} onCheckedChange={(an) => onAendern(an === true)} />
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
    </div>
  )
}

/**
 * Anzeigearten als Kacheln mit Icon in einer Reihe (Radiogruppe). Eine gesperrte bleibt fokussierbar
 * (`aria-disabled`); ihr Grund steht nicht sichtbar darunter, sondern als Tooltip an der Kachel und als Beschreibung
 * für Screenreader.
 */
function Anzeigearten({
  definition,
  onWahl,
}: {
  definition: AuswertungKachel
  onWahl: (anzeige: AuswertungAnzeige) => void
}) {
  const name = useId()
  const grundId = useId()
  const optionen = anzeigeOptionen(definition)
  const gruende = [...new Set(optionen.flatMap((o) => (o.grund ? [o.grund] : [])))]
  const grundIdVon = (grund: string) => `${grundId}-${gruende.indexOf(grund)}`

  return (
    <div role="radiogroup" aria-label="Anzeigeart" className="grid grid-cols-6 gap-2">
      {optionen.map(({ wert, grund }) => {
        const gewaehlt = definition.anzeige === wert
        return (
          <label
            key={wert}
            title={grund}
            className={cn(
              'flex h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-eingabe border text-[13px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-akzent',
              gewaehlt
                ? 'border-akzent bg-akzent-zart font-medium text-akzent-text shadow-[inset_0_0_0_0.5px_var(--color-akzent)]'
                : 'border-rand text-gedaempft-stark',
              grund ? 'cursor-not-allowed opacity-45' : !gewaehlt && 'cursor-pointer hover:bg-flaeche hover:text-text',
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={wert}
              checked={gewaehlt}
              aria-label={anzeigeText[wert]}
              aria-disabled={grund ? true : undefined}
              aria-describedby={grund ? grundIdVon(grund) : undefined}
              onChange={() => {
                if (!grund) onWahl(wert)
              }}
            />
            <Icon name={anzeigeIcon[wert]} className="text-[20px]" />
            {anzeigeText[wert]}
          </label>
        )
      })}
      {gruende.map((grund) => (
        <span key={grund} id={grundIdVon(grund)} className="sr-only">
          {grund}
        </span>
      ))}
    </div>
  )
}

/** Lage und Größe im Raster über Zahlenfelder und Icon-Knöpfe – die Alternative zu Ziehen und Griff. */
function LageFelder({
  kachel,
  kacheln,
  onKacheln,
}: {
  kachel: Kachel
  kacheln: Kachel[]
  onKacheln: (kacheln: Kachel[]) => void
}) {
  const { layout, id } = kachel
  const vorher = JSON.stringify(kacheln)
  const schritt = (ergebnis: Kachel[]) => ({
    gesperrt: JSON.stringify(ergebnis) === vorher,
    ausfuehren: () => onKacheln(ergebnis),
  })
  // Reine Icon-Knöpfe: der Text ist Name (`aria-label`) und Tooltip. Die Icons für die Breite sind die für die Höhe,
  // um 90° gedreht.
  const gruppen = [
    [
      'Verschieben',
      [
        ['Nach links', 'arrow_back', '', schritt(bewegen(kacheln, id, -1, 0))],
        ['Nach rechts', 'arrow_forward', '', schritt(bewegen(kacheln, id, 1, 0))],
        ['Nach oben', 'arrow_upward', '', schritt(bewegen(kacheln, id, 0, -1))],
        ['Nach unten', 'arrow_downward', '', schritt(bewegen(kacheln, id, 0, 1))],
      ],
    ],
    [
      'Größe',
      [
        ['Schmaler', 'unfold_less', 'rotate-90', schritt(groesseAendern(kacheln, id, -1, 0))],
        ['Breiter', 'unfold_more', 'rotate-90', schritt(groesseAendern(kacheln, id, 1, 0))],
        ['Niedriger', 'unfold_less', '', schritt(groesseAendern(kacheln, id, 0, -1))],
        ['Höher', 'unfold_more', '', schritt(groesseAendern(kacheln, id, 0, 1))],
      ],
    ],
  ] as const
  const felder = [
    ['Spalte', layout.x + 1, (n: number) => ({ ...layout, x: n - 1 })],
    ['Zeile', layout.y + 1, (n: number) => ({ ...layout, y: n - 1 })],
    ['Breite', layout.b, (n: number) => ({ ...layout, b: n })],
    ['Höhe', layout.h, (n: number) => ({ ...layout, h: n })],
  ] as const

  return (
    <>
      <div className="grid grid-cols-4 gap-3">
        {felder.map(([label, wert, neu]) => (
          <Feld key={label} label={label}>
            {(feldId) => (
              <Input
                id={feldId}
                type="number"
                min={1}
                value={wert}
                onChange={(e) => {
                  const zahl = Math.trunc(Number(e.target.value))
                  if (e.target.value !== '' && Number.isFinite(zahl)) onKacheln(platzieren(kacheln, id, neu(zahl)))
                }}
              />
            )}
          </Feld>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-10 gap-y-3">
        {gruppen.map(([titel, knoepfe]) => (
          <div key={titel} role="group" aria-label={titel} className="flex flex-col gap-1">
            <span className="label m-0" aria-hidden>
              {titel}
            </span>
            <div className="flex gap-1">
              {knoepfe.map(([text, icon, drehung, { gesperrt, ausfuehren }]) => (
                <button
                  key={text}
                  type="button"
                  className="btn size-9 justify-center p-0"
                  aria-label={text}
                  title={text}
                  disabled={gesperrt}
                  onClick={ausfuehren}
                >
                  <Icon name={icon} className={drehung} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

/** Beim Handy-Dashboard: Platz der Kachel in der einspaltigen Liste und Knöpfe, um sie einen Platz zu verschieben. */
function ReihenfolgeFelder({
  kachel,
  kacheln,
  onKacheln,
}: {
  kachel: Kachel
  kacheln: Kachel[]
  onKacheln: (kacheln: Kachel[]) => void
}) {
  const platz = platzVon(kacheln, kachel.id)
  const knoepfe = [
    ['Nach oben', 'arrow_upward', -1],
    ['Nach unten', 'arrow_downward', 1],
  ] as const
  return (
    <div className="flex items-center gap-3">
      <div role="group" aria-label="Verschieben" className="flex gap-1">
        {knoepfe.map(([text, icon, schritt]) => {
          const ergebnis = umsortieren(kacheln, kachel.id, platz + schritt)
          return (
            <button
              key={text}
              type="button"
              className="btn size-9 justify-center p-0"
              aria-label={text}
              title={text}
              disabled={ergebnis === kacheln}
              onClick={() => onKacheln(ergebnis)}
            >
              <Icon name={icon} />
            </button>
          )
        })}
      </div>
      <span className="text-sm text-gedaempft-stark">
        Platz {platz + 1} von {kacheln.length}
      </span>
    </div>
  )
}

/** Untertitel im Kopf des Dialogs: Art der Kachel und bei Auswertungen die Anzeigeart. */
function artText(kachel: Kachel): string {
  return kachel.art === 'Auswertung' && kachel.auswertung
    ? `Auswertung · ${anzeigeText[kachel.auswertung.anzeige]}`
    : 'Fertigkachel'
}

/** Breite einer Kachel auf dem Handy: 390 px Bildschirm abzüglich der Seitenränder (2 × 16 px). */
const HANDY_KACHELBREITE = 358
/** Breite des Rasters, falls es (in Tests) nicht im Dokument steht. */
const RASTER_BREITE_ERSATZ = 1136

/**
 * Vorschau der Kachel im Dialog, in ihrer echten Größe: Breite und Höhe wie im Raster hinter dem Dialog (auf dem Handy
 * 358 px breit, so hoch wie der Inhalt). Ist sie größer als der Platz, schrumpft sie per CSS `zoom` als Ganzes –
 * Schriftgrößen und Umbrüche bleiben die der echten Kachel. `inert`: nichts darin ist klick- oder fokussierbar.
 */
function Vorschau({ kachel, umgebung, handy }: { kachel: Kachel; umgebung: KachelUmgebung; handy: boolean }) {
  const flaeche = useRef<HTMLDivElement>(null)
  const [platz, setPlatz] = useState<{ b: number; h: number }>()
  const [rasterBreite] = useState(
    () => document.querySelector<HTMLElement>('.raster-bearbeiten')?.clientWidth || RASTER_BREITE_ERSATZ,
  )
  useLayoutEffect(() => {
    const el = flaeche.current
    if (!el) return
    const messen = () => setPlatz({ b: el.clientWidth, h: el.clientHeight })
    messen()
    if (typeof ResizeObserver === 'undefined') return
    const beobachter = new ResizeObserver(messen)
    beobachter.observe(el)
    return () => beobachter.disconnect()
  }, [])

  const groesse = kachelGroesse(kachel.layout, rasterBreite)
  const breite = handy ? HANDY_KACHELBREITE : groesse.breite
  const hoehe = handy ? undefined : groesse.hoehe
  const passt = platz && platz.b > 0 && platz.h > 0
  const massstab = passt ? Math.min(1, platz.b / breite, hoehe ? platz.h / hoehe : 1) : 1

  return (
    <div ref={flaeche} className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
      <div
        inert
        data-vorschau
        className="grid min-w-0 flex-none grid-rows-[minmax(0,1fr)]"
        style={{ width: breite, height: hoehe, zoom: Math.floor(massstab * 100) / 100 }}
      >
        <KachelFehlergrenze titel={kachel.titel}>
          <KachelVorschau kachel={kachel} umgebung={handy ? { ...umgebung, mobil: true } : umgebung} />
        </KachelFehlergrenze>
      </div>
    </div>
  )
}

const reiterInhalt = 'flex flex-col gap-5 outline-none'

/**
 * Dialog zur gewählten Kachel (modal, wie der Karten-Dialog von Home Assistant): links die Einstellungen, rechts die
 * Vorschau der Kachel in ihrer echten Größe – so verdeckt der Dialog nie, was man gerade einstellt. Jede Änderung
 * wirkt sofort auf den Entwurf und damit auf die Vorschau; „Fertig“, Escape oder ein Klick daneben schließen.
 *
 * Auswertungen haben drei Reiter: „Inhalt“ (Titel, Darstellung, Daten, Gruppen), „Filter“ und „Position und Größe“
 * (beim Handy-Dashboard, `handy`: „Reihenfolge“). Fertigkacheln haben nur Titel und Lage, ohne Reiter. Hinweise
 * (warum eine Anzeigeart oder ein Feld gesperrt ist) stehen als Tooltip am Feld, nicht als Text darunter. Unten
 * „Kachel löschen“, „Duplizieren“ und „Fertig“. Jede Auswahl geht über `kachelAnpassen`, jede Lageänderung über die
 * Layout-Helfer; Lageänderungen sagt der Dialog selbst an, weil der Rest der Seite solange verborgen ist.
 */
export function KachelDialog({
  kachel,
  kacheln,
  umgebung,
  onAendern,
  onKacheln,
  onLoeschen,
  onDuplizieren,
  onSchliessen,
  handy = false,
}: {
  kachel?: Kachel
  kacheln: Kachel[]
  umgebung: KachelUmgebung
  onAendern: (kachel: Kachel) => void
  onKacheln: (kacheln: Kachel[]) => void
  onLoeschen: () => void
  /** Fehlt, wenn das Dashboard voll ist. */
  onDuplizieren?: () => void
  onSchliessen: () => void
  /** Handy-Dashboard: Reihenfolge in der Liste statt Lage im Raster. */
  handy?: boolean
}) {
  const titelRef = useRef<HTMLInputElement>(null)
  const titelId = useId()
  const fehlerId = useId()
  const [ansage, setAnsage] = useState('')

  // Wird eine andere Kachel gewählt (z. B. die Kopie nach „Duplizieren“), geht der Fokus wieder ins Titel-Feld.
  const gewaehltId = kachel?.id
  useEffect(() => {
    if (gewaehltId) titelRef.current?.focus({ preventScroll: true })
  }, [gewaehltId])

  function lageAendern(neu: Kachel[]) {
    onKacheln(neu)
    const layout = neu.find((k) => k.id === gewaehltId)?.layout
    if (layout && gewaehltId) setAnsage(handy ? platzText(neu, gewaehltId) : lageText(layout))
  }

  const auswertung = kachel?.art === 'Auswertung' ? kachel.auswertung : undefined
  const titelFehler = kachel && !kachel.titel.trim() ? 'Der Titel fehlt.' : undefined
  const lageTitel = handy ? 'Reihenfolge' : 'Position und Größe'

  const titelFeld = kachel && (
    <div className="flex flex-col gap-1">
      <label className="label m-0" htmlFor={titelId}>
        Titel
      </label>
      <Input
        ref={titelRef}
        id={titelId}
        value={kachel.titel}
        maxLength={maxTitelLaenge}
        required
        aria-invalid={titelFehler ? true : undefined}
        aria-describedby={titelFehler ? fehlerId : undefined}
        onChange={(e) => onAendern({ ...kachel, titel: e.target.value })}
      />
      {titelFehler && (
        <span id={fehlerId} className="text-xs text-[var(--color-rot-text)]">
          {titelFehler}
        </span>
      )}
    </div>
  )
  const lageFelder =
    kachel &&
    (handy ? (
      <ReihenfolgeFelder kachel={kachel} kacheln={kacheln} onKacheln={lageAendern} />
    ) : (
      <LageFelder kachel={kachel} kacheln={kacheln} onKacheln={lageAendern} />
    ))
  const aendern: Aendern = (teil) =>
    kachel?.auswertung && onAendern({ ...kachel, auswertung: kachelAnpassen(kachel.auswertung, teil) })
  const filter = auswertung ? filterAnzahl(auswertung.filter) : 0

  return (
    <Dialog open={!!kachel} onOpenChange={(offen) => !offen && onSchliessen()}>
      {kachel && (
        <DialogContent
          // Feste Höhe, damit der Dialog beim Wechsel des Reiters nicht springt; Fertigkacheln brauchen weniger.
          className={cn(
            'flex max-w-[1160px] flex-col gap-0 overflow-hidden p-0',
            auswertung ? 'h-[min(740px,calc(100vh-48px))]' : 'h-[min(580px,calc(100vh-48px))]',
          )}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            titelRef.current?.focus({ preventScroll: true })
          }}
          // Der Editor gibt den Fokus selbst zurück: an die Kachel, nach dem Löschen an „Kachel hinzufügen“.
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <header className="flex flex-col gap-0.5 border-b border-rand px-6 py-4 pr-14">
            <DialogTitle>Kachel bearbeiten</DialogTitle>
            <DialogDescription className="text-[13px]">{artText(kachel)}</DialogDescription>
          </header>

          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
            {auswertung ? (
              // `key`: Eine andere Kachel beginnt wieder beim Reiter „Inhalt“.
              <Tabs key={kachel.id} defaultValue="inhalt" className="flex min-h-0 flex-col">
                <TabsList className="flex-none px-6">
                  <TabsTrigger value="inhalt">Inhalt</TabsTrigger>
                  <TabsTrigger value="filter">
                    Filter
                    {filter > 0 && (
                      <span className="rounded-full bg-akzent-zart px-1.5 text-xs leading-[18px] font-medium text-akzent-text tabular-nums">
                        {filter}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="lage">{lageTitel}</TabsTrigger>
                </TabsList>
                <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                  <TabsContent value="inhalt" className={reiterInhalt}>
                    {titelFeld}
                    <InhaltFelder definition={auswertung} aendern={aendern} />
                  </TabsContent>
                  <TabsContent value="filter" className={reiterInhalt}>
                    <FilterFelder definition={auswertung} aendern={aendern} />
                  </TabsContent>
                  <TabsContent value="lage" className={cn(reiterInhalt, 'gap-4')}>
                    {lageFelder}
                  </TabsContent>
                </div>
              </Tabs>
            ) : (
              <div className="flex min-h-0 flex-col gap-6 overflow-y-auto px-6 py-5">
                {titelFeld}
                <Abschnitt titel={lageTitel}>{lageFelder}</Abschnitt>
              </div>
            )}

            <aside
              aria-label="Vorschau"
              className="flex min-h-[260px] flex-col gap-3 border-t border-rand bg-flaeche p-6 lg:border-t-0 lg:border-l"
            >
              <span className="text-[11px] font-semibold tracking-wider text-gedaempft-stark uppercase" aria-hidden>
                Vorschau
              </span>
              <Vorschau kachel={kachel} umgebung={umgebung} handy={handy} />
            </aside>
          </div>

          {/* Lageänderungen aus dem Dialog: die Seite dahinter ist für Screenreader verborgen, daher eine eigene Ansage. */}
          <p aria-live="polite" className="sr-only">
            {ansage}
          </p>

          <footer className="flex items-center gap-2 border-t border-rand px-6 py-3">
            <button
              type="button"
              className="btn -ml-2 border-transparent bg-transparent text-[var(--color-rot-text)] hover:bg-[var(--color-rot-flaeche)] hover:text-[var(--color-rot-text)]"
              onClick={onLoeschen}
            >
              <Icon name="delete" />
              Kachel löschen
            </button>
            {onDuplizieren && (
              <button type="button" className="btn border-transparent bg-transparent" onClick={onDuplizieren}>
                <Icon name="content_copy" />
                Duplizieren
              </button>
            )}
            <button type="button" className="btn btn-primaer ml-auto" onClick={onSchliessen}>
              Fertig
            </button>
          </footer>
        </DialogContent>
      )}
    </Dialog>
  )
}

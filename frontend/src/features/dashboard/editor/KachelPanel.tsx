import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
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
import { Seitenpanel } from '@/components/shell/Seitenpanel'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { bewegen, groesseAendern, platzieren } from '../raster/layoutBearbeiten'
import { kachelRegeln, limitErlaubt, vorjahrErlaubt } from '../regeln'
import { platzVon, umsortieren } from './handyReihenfolge'
import {
  anzeigeOptionen,
  anzeigeText,
  gruppierungText,
  kachelAnpassen,
  kennzahlText,
  unterteilungOptionen,
  zeitraumText,
} from './kachelForm'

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

function Feld({ label, children, hinweis }: { label: string; children: (id: string) => ReactNode; hinweis?: string }) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label className="label m-0" htmlFor={id}>
        {label}
      </label>
      {children(id)}
      {hinweis && <span className="hinweis m-0">{hinweis}</span>}
    </div>
  )
}

/** Auswahlfeld aus einer Wert-Text-Tabelle; `leer` setzt eine erste Option für „keine Angabe“ davor. */
function Auswahl<T extends string>({
  id,
  wert,
  texte,
  leer,
  gesperrt,
  optionGesperrt,
  onAendern,
}: {
  id: string
  wert: T | null | undefined
  texte: Record<T, string>
  leer?: string
  gesperrt?: boolean
  optionGesperrt?: (wert: T) => boolean
  onAendern: (wert: T | null) => void
}) {
  return (
    <select
      id={id}
      className="eingabe"
      value={wert ?? ''}
      disabled={gesperrt}
      onChange={(e) => onAendern((e.target.value || null) as T | null)}
    >
      {leer && <option value="">{leer}</option>}
      {(Object.entries(texte) as [T, string][]).map(([w, text]) => (
        <option key={w} value={w} disabled={optionGesperrt?.(w)}>
          {text}
        </option>
      ))}
    </select>
  )
}

/** Abschnitt des Panels; ab dem zweiten mit Trennlinie darüber. */
function Abschnitt({ titel, children }: { titel: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-rand pt-5 first:border-t-0 first:pt-0">
      <h3 id={id} className="m-0 text-xs font-semibold tracking-wider text-gedaempft-stark uppercase">
        {titel}
      </h3>
      {children}
    </section>
  )
}

/** Zwei Felder nebeneinander. */
function Paar({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 items-start gap-3">{children}</div>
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
    <div className="flex flex-col gap-1.5">
      <div className="flex min-h-7 items-center gap-2">
        <span className="label m-0 flex-1">{label}</span>
        {ids.length === 0 && <span className="text-xs text-gedaempft">Alle</span>}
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
      {voll && <span className="hinweis m-0">Höchstens {maxFilterIds} Einträge.</span>}
    </div>
  )
}

function AuswertungFelder({
  definition,
  aendern,
}: {
  definition: AuswertungKachel
  aendern: (teil: Partial<AuswertungKachel>) => void
}) {
  const kategorien = useKategorien()
  const korrespondenten = useKorrespondenten()
  const tags = useTags()
  const filter = definition.filter
  const filterAendern = (teil: Partial<AuswertungFilter>) => aendern({ filter: { ...filter, ...teil } })
  const namen = <T extends { id: string; name: string }>(liste: T[] | undefined) =>
    new Map((liste ?? []).map((e) => [e.id, e.name]))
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
        </Paar>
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
        <Haken
          label="Vergleich mit dem Vorjahr"
          wert={definition.vergleichVorjahr}
          gesperrt={!vorjahrErlaubt(definition.zeitraum) ? 'Nicht beim Zeitraum „Gesamt“' : undefined}
          onAendern={(vergleichVorjahr) => aendern({ vergleichVorjahr })}
        />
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
            {(id) => (
              <Auswahl
                id={id}
                wert={definition.unterteilung}
                texte={unterteilungTexte}
                leer="Keine"
                gesperrt={unterteilungGesperrt}
                optionGesperrt={(w) => !!unterteilungen.find((o) => o.wert === w)?.grund}
                onAendern={(w) => aendern({ unterteilung: w as AuswertungKachel['unterteilung'] })}
              />
            )}
          </Feld>
        </Paar>
        <Paar>
          <Feld label="Limit" hinweis={limitMoeglich ? 'Leer = alle, 1 bis 50' : 'Nur ohne Zeitachse'}>
            {(id) => (
              <Input
                id={id}
                type="number"
                min={kachelRegeln.limit.minimum}
                max={kachelRegeln.limit.maximum}
                disabled={!limitMoeglich}
                placeholder="Alle"
                value={definition.limit ?? ''}
                onChange={(e) => {
                  const zahl = e.target.value === '' ? null : Math.trunc(Number(e.target.value))
                  if (zahl === null || Number.isFinite(zahl)) aendern({ limit: zahl })
                }}
              />
            )}
          </Feld>
          <div className="pt-[26px]">
            <Haken
              label="Leere Gruppe ausblenden"
              wert={definition.leereGruppeAusblenden}
              onAendern={(leereGruppeAusblenden) => aendern({ leereGruppeAusblenden })}
            />
          </div>
        </Paar>
      </Abschnitt>

      <Abschnitt titel="Darstellung">
        <Anzeigearten definition={definition} onWahl={(anzeige) => aendern({ anzeige })} />
      </Abschnitt>

      <Abschnitt titel="Filter">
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
            <span className="ml-auto font-normal text-gedaempft">Keine gewählt = alle</span>
          </legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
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
        <div className="flex flex-col gap-3 rounded-eingabe border border-rand p-3">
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
      </Abschnitt>
    </>
  )
}

function Haken({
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
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-2">
        <Checkbox id={id} checked={wert} disabled={!!gesperrt} onCheckedChange={(an) => onAendern(an === true)} />
        <label htmlFor={id} className={cn('text-sm', gesperrt && 'text-gedaempft')}>
          {label}
        </label>
      </div>
      {gesperrt && <span className="hinweis m-0 pl-[26px]">{gesperrt}</span>}
    </div>
  )
}

/**
 * Anzeigearten als Kacheln mit Icon (Radiogruppe). Eine gesperrte bleibt fokussierbar (`aria-disabled`); die Gründe
 * stehen gesammelt darunter und sind der jeweiligen Option als Beschreibung zugeordnet.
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
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="Anzeigeart" className="grid grid-cols-3 gap-2">
        {optionen.map(({ wert, grund }) => {
          const gewaehlt = definition.anzeige === wert
          return (
            <label
              key={wert}
              title={grund}
              className={cn(
                'flex flex-col items-center gap-1 rounded-eingabe border px-2 py-2.5 text-[13px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-akzent',
                gewaehlt
                  ? 'border-akzent bg-akzent-zart font-medium text-akzent-text'
                  : 'border-rand text-gedaempft-stark',
                grund
                  ? 'cursor-not-allowed opacity-45'
                  : !gewaehlt && 'cursor-pointer hover:bg-flaeche hover:text-text',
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
      </div>
      {gruende.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs text-gedaempft">
          {gruende.map((grund) => (
            <li key={grund}>
              {optionen
                .filter((o) => o.grund === grund)
                .map((o) => anzeigeText[o.wert])
                .join(', ')}
              : <span id={grundIdVon(grund)}>{grund}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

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
    <Abschnitt titel="Position und Größe">
      <div className="grid grid-cols-4 gap-2">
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
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-3">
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
                  className="btn size-8 justify-center p-0"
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
    </Abschnitt>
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
    <Abschnitt titel="Reihenfolge auf dem Handy">
      <div className="flex items-center gap-3">
        <div role="group" aria-label="Verschieben" className="flex gap-1">
          {knoepfe.map(([text, icon, schritt]) => {
            const ergebnis = umsortieren(kacheln, kachel.id, platz + schritt)
            return (
              <button
                key={text}
                type="button"
                className="btn size-8 justify-center p-0"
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
    </Abschnitt>
  )
}

/**
 * Seitenpanel (nicht modal) zur gewählten Kachel: Titel, bei Auswertungen Daten, Gruppierung, Darstellung und Filter,
 * dann Position und Größe (beim Handy-Dashboard, `handy`: die Reihenfolge); unten fest „Kachel löschen“. Jede Auswahl
 * geht über `kachelAnpassen`, jede Lageänderung über die Layout-Helfer. Raster bzw. Handy zeigen jede Änderung sofort.
 */
export function KachelPanel({
  kachel,
  kacheln,
  onAendern,
  onKacheln,
  onLoeschen,
  onSchliessen,
  handy = false,
}: {
  kachel?: Kachel
  kacheln: Kachel[]
  onAendern: (kachel: Kachel) => void
  onKacheln: (kacheln: Kachel[]) => void
  onLoeschen: () => void
  onSchliessen: () => void
  /** Handy-Dashboard: Reihenfolge in der Liste statt Lage im Raster. */
  handy?: boolean
}) {
  // Beim Ausfahren zeigt das Panel weiter die zuletzt gewählte Kachel.
  const [angezeigt, setAngezeigt] = useState(kachel)
  if (kachel && kachel !== angezeigt) setAngezeigt(kachel)
  const titelRef = useRef<HTMLInputElement>(null)
  const titelId = useId()
  const fehlerId = useId()

  // Wird eine (andere) Kachel gewählt, geht der Fokus ins Titel-Feld.
  const gewaehltId = kachel?.id
  useEffect(() => {
    if (gewaehltId) titelRef.current?.focus({ preventScroll: true })
  }, [gewaehltId])

  const k = kachel ?? angezeigt
  const titelFehler = k && !k.titel.trim() ? 'Der Titel fehlt.' : undefined

  return (
    <Seitenpanel offen={!!kachel} titel="Kachel bearbeiten" beschreibung={k?.titel} onSchliessen={onSchliessen} schmal>
      {k && (
        <>
          <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-1 pb-4">
            <Abschnitt titel="Allgemein">
              <div className="flex flex-col gap-1">
                <label className="label m-0" htmlFor={titelId}>
                  Titel
                </label>
                <Input
                  ref={titelRef}
                  id={titelId}
                  value={k.titel}
                  maxLength={maxTitelLaenge}
                  required
                  aria-invalid={titelFehler ? true : undefined}
                  aria-describedby={titelFehler ? fehlerId : undefined}
                  onChange={(e) => kachel && onAendern({ ...kachel, titel: e.target.value })}
                />
                {titelFehler && (
                  <span id={fehlerId} className="text-xs text-[var(--color-rot-text)]">
                    {titelFehler}
                  </span>
                )}
              </div>
            </Abschnitt>
            {k.art === 'Auswertung' && k.auswertung && (
              <AuswertungFelder
                definition={k.auswertung}
                aendern={(teil) =>
                  kachel?.auswertung && onAendern({ ...kachel, auswertung: kachelAnpassen(kachel.auswertung, teil) })
                }
              />
            )}
            {kachel &&
              (handy ? (
                <ReihenfolgeFelder kachel={kachel} kacheln={kacheln} onKacheln={onKacheln} />
              ) : (
                <LageFelder kachel={kachel} kacheln={kacheln} onKacheln={onKacheln} />
              ))}
          </div>
          <div className="-mx-4 -mb-4 border-t border-rand px-4 py-3">
            <button type="button" className="btn btn-gefaehrlich h-10 w-full" onClick={onLoeschen}>
              <Icon name="delete" />
              Kachel löschen
            </button>
          </div>
        </>
      )}
    </Seitenpanel>
  )
}

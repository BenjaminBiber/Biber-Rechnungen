import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useKorrespondenten } from '@/api/korrespondenten'
import { useKategorien, useTags } from '@/api/tags'
import type {
  AuswertungFilter,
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
import { KachelFehlergrenze } from '../kachel/KachelFehlergrenze'
import { bewegen, groesseAendern, platzieren } from '../raster/layoutBearbeiten'
import type { KachelUmgebung } from '../raster/Raster'
import { kachelRegeln, limitErlaubt, vorjahrErlaubt } from '../regeln'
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
    <div className="flex flex-col gap-1">
      <label className="label m-0" htmlFor={id}>
        {label}
      </label>
      {children(id)}
      {hinweis && <span className="hinweis m-0">{hinweis}</span>}
    </div>
  )
}

function Abschnitt({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="m-0 text-sm font-semibold text-text">{titel}</h3>
      {children}
    </section>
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
    <div className="flex flex-col gap-1.5">
      <span className="label m-0">{label}</span>
      {ids.length === 0 && <span className="hinweis m-0">Keine gewählt = alle</span>}
      {ids.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {ids.map((id) => (
            <Chip key={id} ton="grau" onEntfernen={() => onAendern(ids.filter((i) => i !== id))}>
              {namen.get(id) ?? 'Unbekannt'}
            </Chip>
          ))}
        </div>
      )}
      {voll ? (
        <span className="hinweis m-0">Höchstens {maxFilterIds} Einträge.</span>
      ) : (
        auswahl(
          <button type="button" className="btn btn-klein self-start">
            <Icon name="add" />
            {label} hinzufügen
          </button>,
        )
      )}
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
  const anzeigeId = useId()
  const kategorien = useKategorien()
  const korrespondenten = useKorrespondenten()
  const tags = useTags()
  const filter = definition.filter
  const filterAendern = (teil: Partial<AuswertungFilter>) => aendern({ filter: { ...filter, ...teil } })
  const namen = <T extends { id: string; name: string }>(liste: T[] | undefined) =>
    new Map((liste ?? []).map((e) => [e.id, e.name]))
  const unterteilungen = unterteilungOptionen(definition)
  const unterteilungGesperrt = unterteilungen.every((o) => o.grund)

  return (
    <>
      <Abschnitt titel="Auswertung">
        <Feld label="Kennzahl">
          {(id) => (
            <select
              id={id}
              className="eingabe"
              value={definition.kennzahl}
              onChange={(e) => aendern({ kennzahl: e.target.value as AuswertungKennzahl })}
            >
              {Object.entries(kennzahlText).map(([wert, text]) => (
                <option key={wert} value={wert}>
                  {text}
                </option>
              ))}
            </select>
          )}
        </Feld>
        <Feld label="Nebenkennzahl">
          {(id) => (
            <select
              id={id}
              className="eingabe"
              value={definition.nebenkennzahl ?? ''}
              onChange={(e) => aendern({ nebenkennzahl: (e.target.value || null) as AuswertungKennzahl | null })}
            >
              <option value="">Keine</option>
              {Object.entries(kennzahlText).map(([wert, text]) => (
                <option key={wert} value={wert} disabled={wert === definition.kennzahl}>
                  {text}
                </option>
              ))}
            </select>
          )}
        </Feld>
        <Feld label="Gruppierung">
          {(id) => (
            <select
              id={id}
              className="eingabe"
              value={definition.gruppierung}
              onChange={(e) => aendern({ gruppierung: e.target.value as AuswertungKachel['gruppierung'] })}
            >
              {Object.entries(gruppierungText).map(([wert, text]) => (
                <option key={wert} value={wert}>
                  {text}
                </option>
              ))}
            </select>
          )}
        </Feld>
        <Feld label="Unterteilung" hinweis={unterteilungGesperrt ? unterteilungen[0]?.grund : undefined}>
          {(id) => (
            <select
              id={id}
              className="eingabe"
              value={definition.unterteilung ?? ''}
              disabled={unterteilungGesperrt}
              onChange={(e) => aendern({ unterteilung: (e.target.value || null) as AuswertungKachel['unterteilung'] })}
            >
              <option value="">Keine</option>
              {unterteilungen.map((o) => (
                <option key={o.wert} value={o.wert} disabled={!!o.grund}>
                  {gruppierungText[o.wert]}
                  {o.grund && !unterteilungGesperrt ? ` – ${o.grund}` : ''}
                </option>
              ))}
            </select>
          )}
        </Feld>
        <Feld label="Zeitraum">
          {(id) => (
            <select
              id={id}
              className="eingabe"
              value={definition.zeitraum}
              onChange={(e) => aendern({ zeitraum: e.target.value as AuswertungKachel['zeitraum'] })}
            >
              {Object.entries(zeitraumText).map(([wert, text]) => (
                <option key={wert} value={wert}>
                  {text}
                </option>
              ))}
            </select>
          )}
        </Feld>
        <Haken
          label="Vergleich mit dem Vorjahr"
          wert={definition.vergleichVorjahr}
          gesperrt={!vorjahrErlaubt(definition.zeitraum) ? 'Nicht beim Zeitraum „Gesamt“' : undefined}
          onAendern={(vergleichVorjahr) => aendern({ vergleichVorjahr })}
        />
        <Feld
          label="Limit"
          hinweis={
            limitErlaubt(definition.gruppierung) ? 'Leer = alle, sonst 1 bis 50' : 'Nur bei Gruppierung ohne Zeitachse'
          }
        >
          {(id) => (
            <Input
              id={id}
              type="number"
              min={kachelRegeln.limit.minimum}
              max={kachelRegeln.limit.maximum}
              disabled={!limitErlaubt(definition.gruppierung)}
              value={definition.limit ?? ''}
              onChange={(e) => {
                const zahl = e.target.value === '' ? null : Math.trunc(Number(e.target.value))
                if (zahl === null || Number.isFinite(zahl)) aendern({ limit: zahl })
              }}
            />
          )}
        </Feld>
        <Haken
          label="Leere Gruppe ausblenden"
          wert={definition.leereGruppeAusblenden}
          onAendern={(leereGruppeAusblenden) => aendern({ leereGruppeAusblenden })}
        />
        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
          <legend id={anzeigeId} className="label m-0 mb-1 p-0">
            Anzeigeart
          </legend>
          <div role="radiogroup" aria-labelledby={anzeigeId} className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {anzeigeOptionen(definition).map((o) => (
              <AnzeigeOption
                key={o.wert}
                name={anzeigeId}
                wert={o.wert}
                grund={o.grund}
                gewaehlt={definition.anzeige === o.wert}
                onWahl={() => aendern({ anzeige: o.wert })}
              />
            ))}
          </div>
        </fieldset>
      </Abschnitt>

      <Abschnitt titel="Filter">
        <Feld label="Richtung">
          {(id) => (
            <select
              id={id}
              className="eingabe"
              value={filter.richtung ?? 'Beide'}
              onChange={(e) =>
                filterAendern({
                  richtung: e.target.value === 'Beide' ? null : (e.target.value as 'Eingang' | 'Ausgang'),
                })
              }
            >
              <option value="Eingang">Eingang</option>
              <option value="Ausgang">Ausgang</option>
              <option value="Beide">Beide</option>
            </select>
          )}
        </Feld>
        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
          <legend className="label m-0 mb-1 p-0">Belegarten</legend>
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
          <span className="hinweis m-0">Keine gewählt = alle Belegarten</span>
        </fieldset>
        <Feld label="Ansicht">
          {(id) => (
            <select
              id={id}
              className="eingabe"
              value={filter.ansicht}
              onChange={(e) => filterAendern({ ansicht: e.target.value as BelegAnsicht })}
            >
              {Object.entries(ansichtText).map(([wert, text]) => (
                <option key={wert} value={wert}>
                  {text}
                </option>
              ))}
            </select>
          )}
        </Feld>
        <Feld label="Zahlstatus">
          {(id) => (
            <select
              id={id}
              className="eingabe"
              value={filter.zahlstatus ?? ''}
              onChange={(e) => filterAendern({ zahlstatus: (e.target.value || null) as Zahlstatus | null })}
            >
              <option value="">Alle</option>
              {Object.entries(zahlstatusText).map(([wert, text]) => (
                <option key={wert} value={wert}>
                  {text}
                </option>
              ))}
            </select>
          )}
        </Feld>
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
        <label htmlFor={id} className="text-sm">
          {label}
        </label>
      </div>
      {gesperrt && <span className="hinweis m-0 pl-[26px]">{gesperrt}</span>}
    </div>
  )
}

/** Option der Anzeigeart; eine gesperrte bleibt fokussierbar (`aria-disabled`) und nennt ihren Grund sichtbar. */
function AnzeigeOption({
  name,
  wert,
  grund,
  gewaehlt,
  onWahl,
}: {
  name: string
  wert: AuswertungKachel['anzeige']
  grund?: string
  gewaehlt: boolean
  onWahl: () => void
}) {
  const grundId = useId()
  return (
    <div className="flex flex-col">
      <label className={`flex items-center gap-2 text-sm ${grund ? 'text-gedaempft' : 'cursor-pointer'}`}>
        <input
          type="radio"
          name={name}
          value={wert}
          checked={gewaehlt}
          aria-disabled={grund ? true : undefined}
          aria-describedby={grund ? grundId : undefined}
          onChange={() => {
            if (!grund) onWahl()
          }}
        />
        {anzeigeText[wert]}
      </label>
      {grund && (
        <span id={grundId} className="pl-[21px] text-xs text-gedaempft">
          {grund}
        </span>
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
  const knoepfe = [
    ['Nach links', 'arrow_back', schritt(bewegen(kacheln, id, -1, 0))],
    ['Nach rechts', 'arrow_forward', schritt(bewegen(kacheln, id, 1, 0))],
    ['Nach oben', 'arrow_upward', schritt(bewegen(kacheln, id, 0, -1))],
    ['Nach unten', 'arrow_downward', schritt(bewegen(kacheln, id, 0, 1))],
    ['Schmaler', 'remove', schritt(groesseAendern(kacheln, id, -1, 0))],
    ['Breiter', 'add', schritt(groesseAendern(kacheln, id, 1, 0))],
    ['Niedriger', 'remove', schritt(groesseAendern(kacheln, id, 0, -1))],
    ['Höher', 'add', schritt(groesseAendern(kacheln, id, 0, 1))],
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
      <div className="grid grid-cols-4 gap-2">
        {knoepfe.map(([text, icon, { gesperrt, ausfuehren }]) => (
          <button
            key={text}
            type="button"
            className="btn btn-klein justify-center px-1"
            disabled={gesperrt}
            onClick={ausfuehren}
          >
            <Icon name={icon} />
            {text}
          </button>
        ))}
      </div>
    </Abschnitt>
  )
}

/** Höhe der Vorschau im Panel: die gespeicherte Höhe der Kachel, höchstens aber so viel, dass die Felder sichtbar bleiben. */
function vorschauHoehe(h: number): number {
  return Math.min(h * 56 + (h - 1) * 16, 320)
}

/**
 * Vorschau der gewählten Kachel oben im Panel: Neben dem offenen Panel ist das Raster schmal, hier steht die Kachel
 * in lesbarer Größe. Sie bleibt beim Scrollen durch die Felder stehen und ist wie im Raster `inert`.
 */
function PanelVorschau({ kachel, umgebung }: { kachel: Kachel; umgebung: KachelUmgebung }) {
  return (
    <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-1 border-b border-rand bg-karte px-4 pb-4">
      <span className="label m-0" aria-hidden>
        Vorschau
      </span>
      <div
        inert
        className="grid overflow-hidden rounded-karte"
        style={{ height: vorschauHoehe(kachel.layout.h) }}
        data-vorschau
      >
        <KachelFehlergrenze titel={kachel.titel}>
          <KachelVorschau kachel={kachel} zeitraum={umgebung.zeitraum} jahr={umgebung.jahr} heute={umgebung.heute} />
        </KachelFehlergrenze>
      </div>
    </div>
  )
}

/**
 * Seitenpanel (nicht modal) zur gewählten Kachel: Titel, bei Auswertungen alle Felder samt Filter, Position und
 * Größe, Löschen. Jede Auswahl geht über `kachelAnpassen`, jede Lageänderung über die Layout-Helfer.
 */
export function KachelPanel({
  kachel,
  kacheln,
  onAendern,
  onKacheln,
  onLoeschen,
  onSchliessen,
  umgebung,
}: {
  kachel?: Kachel
  kacheln: Kachel[]
  umgebung: KachelUmgebung
  onAendern: (kachel: Kachel) => void
  onKacheln: (kacheln: Kachel[]) => void
  onLoeschen: () => void
  onSchliessen: () => void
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
        <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-4">
          <PanelVorschau kachel={k} umgebung={umgebung} />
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
          {k.art === 'Auswertung' && k.auswertung && (
            <AuswertungFelder
              definition={k.auswertung}
              aendern={(teil) =>
                kachel?.auswertung && onAendern({ ...kachel, auswertung: kachelAnpassen(kachel.auswertung, teil) })
              }
            />
          )}
          {kachel && <LageFelder kachel={kachel} kacheln={kacheln} onKacheln={onKacheln} />}
          <button type="button" className="btn btn-gefaehrlich self-start" onClick={onLoeschen}>
            <Icon name="delete" />
            Kachel löschen
          </button>
        </div>
      )}
    </Seitenpanel>
  )
}

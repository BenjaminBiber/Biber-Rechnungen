import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import ReactGridLayout, { useContainerWidth, type EventCallback } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import './rasterBearbeiten.css'
import type { Kachel } from '@/api/typen'
import { Icon } from '@/components/Icon'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { KachelVorschau } from '../editor/KachelVorschau'
import { KachelFehlergrenze } from '../kachel/KachelFehlergrenze'
import { kachelRegeln } from '../regeln'
import { lesereihenfolge, RASTER_ABSTAND, RASTER_ZEILE } from './layout'
import { bewegen, groesseAendern, layoutUebernehmen, rasterLayout, verschieben } from './layoutBearbeiten'
import type { KachelUmgebung } from './Raster'

const gridConfig = {
  cols: kachelRegeln.layout.spalten,
  rowHeight: RASTER_ZEILE,
  margin: [RASTER_ABSTAND, RASTER_ABSTAND] as [number, number],
  containerPadding: [0, 0] as [number, number],
}
/** Die ganze Kachel ist der Griff: ziehen verschiebt, ein Klick ohne Ziehen öffnet die Einstellungen. */
const dragConfig = { handle: '[data-griff]' }
/** Größe an der rechten und unteren Kante und an der Ecke dazwischen; sichtbar ist nur der Griff in der Ecke. */
const resizeConfig = { handles: ['e', 's', 'se'] as const }

const pfeile: Partial<Record<string, [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

const knopf = (id: string) => document.querySelector<HTMLElement>(`[data-kachel="${id}"] > button`)

/**
 * Rahmen der Vorschau in der gespeicherten Höhe – dieselbe wie im lesenden Raster. Ist der Inhalt höher als der
 * Platz, scrollt er dort in der Kachel; hier (die Vorschau ist `inert`) zeigt unten ein Verlauf, dass etwas fehlt.
 */
function VorschauRahmen({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const rahmen = ref.current
    if (!rahmen || typeof ResizeObserver === 'undefined') return
    const pruefen = () => {
      const zuHoch = [rahmen, rahmen.firstElementChild, rahmen.querySelector('[data-kachel-inhalt]')].some(
        (el) => el && el.scrollHeight > el.clientHeight + 1,
      )
      rahmen.toggleAttribute('data-abgeschnitten', zuHoch)
    }
    const groesse = new ResizeObserver(pruefen)
    groesse.observe(rahmen)
    // Inhalt, der nachlädt (Daten, Diagramme), ändert die Höhe des Rahmens nicht – daher auch auf das DOM hören.
    const dom = new MutationObserver(pruefen)
    dom.observe(rahmen, { childList: true, subtree: true, characterData: true })
    pruefen()
    return () => {
      groesse.disconnect()
      dom.disconnect()
    }
  }, [])
  return (
    <div ref={ref} inert className="vorschau-rahmen relative h-full overflow-hidden rounded-karte">
      {children}
    </div>
  )
}

/**
 * Raster im Bearbeitungsmodus (`react-grid-layout`, gleiche Maße wie das lesende Raster). Die Kacheln sehen aus wie
 * im lesenden Dashboard; erst beim Überfahren (oder mit Tastaturfokus) legt sich ein zarter Schleier in der
 * Akzentfarbe mit einem Stift darüber, oben rechts erscheint ein Menü (Bearbeiten, Duplizieren, Löschen) und unten
 * rechts der Griff für die Größe. Ein Klick öffnet die Einstellungen, ziehen verschiebt die Kachel, an der rechten und
 * unteren Kante und an der Ecke ändert man die Größe – währenddessen steht sie als „8 × 6“ in der Kachel. Am Ende
 * steht eine gestrichelte Fläche „Kachel hinzufügen“.
 *
 * Pfeiltasten auf einer Kachel verschieben sie, mit Umschalt ändern sie die Größe. Übernommen wird erst beim Loslassen
 * (`onDragStop`/`onResizeStop`), damit das erste Rendern den Entwurf nicht ändert. Nach dem Ziehen schließen sich
 * die Lücken (`verschieben`): Die alte Zeile rückt auf und füllt sich, alles rückt nach links und oben zusammen –
 * die Anordnung kann sich beim Loslassen also noch einmal ändern. Die Vorschau darunter ist `inert`:
 * ihre Links und Knöpfe sind im Modus weder klick- noch fokussierbar. `onKacheln` bekommt bei Tastatur-Änderungen die
 * ID der Kachel mit (für die Ansage).
 */
export function RasterBearbeiten({
  kacheln,
  gewaehlt,
  onWahl,
  onKacheln,
  onDuplizieren,
  onLoeschen,
  onHinzufuegen,
  umgebung,
}: {
  kacheln: Kachel[]
  /** Kachel, deren Einstellungen gerade offen sind. */
  gewaehlt?: string
  onWahl: (id: string) => void
  onKacheln: (kacheln: Kachel[], id?: string) => void
  /** Fehlt, wenn das Dashboard voll ist. */
  onDuplizieren?: (id: string) => void
  onLoeschen: (id: string) => void
  /** Gestrichelte Fläche am Ende; fehlt, wenn das Dashboard voll ist. */
  onHinzufuegen?: () => void
  umgebung: KachelUmgebung
}) {
  const { width, containerRef, mounted } = useContainerWidth()
  const hinweisId = useId()
  const fokusNach = useRef<string | null>(null)
  // Größe während des Ziehens an einem Griff, für das Etikett „b × h“.
  const [zwischengroesse, setZwischengroesse] = useState<{ id: string; b: number; h: number }>()
  const groesseZiehen: EventCallback = (_layout, _alt, neu) =>
    neu && setZwischengroesse({ id: neu.i, b: neu.w, h: neu.h })
  const groesseUebernehmen: EventCallback = (layout) => {
    setZwischengroesse(undefined)
    onKacheln(layoutUebernehmen(kacheln, layout))
  }
  // Die Kachel ist als Ganzes der Griff: Ein Zug endet mit einem Klick auf ihr, und der soll nichts öffnen. Das Raster
  // meldet den Beginn erst, wenn die Maus sich wirklich bewegt hat (3 px) – ein einfacher Klick bleibt ein Klick.
  const nachZug = useRef(false)
  const zugBeginn: EventCallback = () => {
    nachZug.current = true
  }
  // Vom Raster zählt nur, wohin die gezogene Kachel fiel; den Rest ordnet `verschieben`.
  const zugUebernehmen: EventCallback = (layout, _alt, gezogen) => {
    // Der Klick folgt unmittelbar auf das Loslassen; danach zählt der nächste wieder.
    setTimeout(() => {
      nachZug.current = false
    })
    const ziel = layout.find((l) => l.i === gezogen?.i)
    onKacheln(ziel ? verschieben(kacheln, ziel.i, ziel) : layoutUebernehmen(kacheln, layout))
  }

  // Die DOM-Reihenfolge folgt der Lage; nach einem Tastaturschritt bleibt der Fokus auf der bewegten Kachel.
  useEffect(() => {
    const id = fokusNach.current
    fokusNach.current = null
    if (id && document.activeElement !== knopf(id)) knopf(id)?.focus({ preventScroll: true })
  }, [kacheln])

  function taste(e: KeyboardEvent, id: string) {
    const schritt = pfeile[e.key]
    if (!schritt || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    fokusNach.current = id
    onKacheln(e.shiftKey ? groesseAendern(kacheln, id, ...schritt) : bewegen(kacheln, id, ...schritt), id)
  }

  return (
    <div ref={containerRef} className="raster-bearbeiten relative">
      <p id={hinweisId} className="sr-only">
        Pfeiltasten verschieben, Umschalt und Pfeiltasten ändern die Größe, Eingabe öffnet die Einstellungen.
      </p>
      {mounted && (
        <ReactGridLayout
          layout={rasterLayout(kacheln)}
          width={width}
          gridConfig={gridConfig}
          dragConfig={dragConfig}
          resizeConfig={resizeConfig}
          onDragStart={zugBeginn}
          onDragStop={zugUebernehmen}
          onResize={groesseZiehen}
          onResizeStop={groesseUebernehmen}
        >
          {/* DOM-Reihenfolge = Lesereihenfolge, damit Tab und Screenreader der Anordnung folgen. */}
          {lesereihenfolge(kacheln).map((k) => {
            const istGewaehlt = k.id === gewaehlt
            const groesse = zwischengroesse?.id === k.id ? zwischengroesse : undefined
            return (
              <div
                key={k.id}
                data-kachel={k.id}
                data-gewaehlt={istGewaehlt || undefined}
                className="group/kachel rounded-karte"
              >
                <VorschauRahmen>
                  <KachelFehlergrenze titel={k.titel}>
                    <KachelVorschau kachel={k} umgebung={umgebung} />
                  </KachelFehlergrenze>
                </VorschauRahmen>
                <button
                  type="button"
                  data-griff
                  aria-label={`Kachel ${k.titel} bearbeiten`}
                  aria-haspopup="dialog"
                  aria-describedby={hinweisId}
                  onClick={() => {
                    if (!nachZug.current) onWahl(k.id)
                  }}
                  onKeyDown={(e) => taste(e, k.id)}
                  className="kachel-flaeche absolute inset-0 z-[1] flex cursor-pointer items-center justify-center rounded-karte border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-akzent focus-visible:outline-dashed"
                >
                  {/* Schleier und Stift: sichtbar beim Überfahren, mit Tastaturfokus und solange die Einstellungen offen sind. */}
                  <span
                    aria-hidden
                    className="absolute inset-0 rounded-karte bg-[color-mix(in_srgb,var(--color-akzent)_10%,transparent)] opacity-0 shadow-[inset_0_0_0_1.5px_var(--color-akzent)] transition-opacity duration-150 group-has-[:focus-visible]/kachel:opacity-100 group-hover/kachel:opacity-100 group-data-[gewaehlt]/kachel:opacity-100"
                  />
                  <span
                    aria-hidden
                    className="kachel-stift relative flex size-9 items-center justify-center rounded-full bg-karte text-akzent-text opacity-0 shadow-blatt transition-opacity duration-150 group-has-[:focus-visible]/kachel:opacity-100 group-hover/kachel:opacity-100"
                  >
                    <Icon name="edit" className="text-[20px]" ausloeser="aus" />
                  </span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={`Aktionen für Kachel ${k.titel}`}
                      title="Aktionen"
                      className="kachel-menue absolute -top-2 -right-2 z-[2] flex size-7 cursor-pointer items-center justify-center rounded-full border border-rand bg-karte p-0 text-gedaempft-stark opacity-0 shadow-blatt transition-opacity duration-150 group-has-[:focus-visible]/kachel:opacity-100 group-hover/kachel:opacity-100 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-akzent data-[state=open]:opacity-100"
                    >
                      <Icon name="more_vert" className="text-[18px]" ausloeser="aus" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem onSelect={() => onWahl(k.id)}>
                      <Icon name="edit" />
                      Bearbeiten
                    </DropdownMenuItem>
                    {onDuplizieren && (
                      <DropdownMenuItem onSelect={() => onDuplizieren(k.id)}>
                        <Icon name="content_copy" />
                        Duplizieren
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem gefaehrlich onSelect={() => onLoeschen(k.id)}>
                      <Icon name="delete" />
                      Löschen
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                {groesse && (
                  <span
                    aria-hidden
                    className="absolute right-8 bottom-2 z-[3] rounded-full bg-akzent px-2 py-0.5 text-[11px] leading-4 font-semibold text-[var(--color-auf-akzent)] tabular-nums"
                  >
                    {groesse.b} × {groesse.h}
                  </span>
                )}
              </div>
            )
          })}
        </ReactGridLayout>
      )}
      {onHinzufuegen && (
        <button
          type="button"
          onClick={onHinzufuegen}
          className="relative mt-4 flex h-32 w-full cursor-pointer items-center justify-center gap-2 rounded-karte border-2 border-dashed border-eingabe-rand bg-transparent text-sm font-medium text-gedaempft-stark hover:border-akzent hover:bg-akzent-zart hover:text-akzent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-akzent"
        >
          <Icon name="add" />
          Kachel hinzufügen
        </button>
      )}
    </div>
  )
}

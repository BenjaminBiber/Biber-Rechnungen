import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import ReactGridLayout, { useContainerWidth, type EventCallback } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import './rasterBearbeiten.css'
import type { Kachel } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { cn } from '@/lib/utils'
import { KachelVorschau } from '../editor/KachelVorschau'
import { KachelFehlergrenze } from '../kachel/KachelFehlergrenze'
import { kachelRegeln } from '../regeln'
import { lesereihenfolge } from './layout'
import { bewegen, groesseAendern, layoutUebernehmen, rasterLayout, verschieben } from './layoutBearbeiten'
import type { KachelUmgebung } from './Raster'

const gridConfig = {
  cols: kachelRegeln.layout.spalten,
  rowHeight: 56,
  margin: [16, 16] as [number, number],
  containerPadding: [0, 0] as [number, number],
}
const dragConfig = { handle: '[data-griff]' }
/** Griffe an allen Kanten und Ecken; sichtbar erst beim Überfahren oder an der gewählten Kachel. */
const resizeConfig = { handles: ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const }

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

/** Spaltenlinien hinter dem Raster: zwölf Spalten mit demselben Abstand wie `react-grid-layout`. */
function Spaltenlinien() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-12 gap-x-4">
      {Array.from({ length: gridConfig.cols }, (_, i) => (
        <div key={i} className="rounded-md bg-[color-mix(in_srgb,var(--color-text)_4%,transparent)]" />
      ))}
    </div>
  )
}

/**
 * Raster im Bearbeitungsmodus (`react-grid-layout`, gleiche Maße wie das lesende Raster) vor Spaltenlinien:
 * Kacheln am Kopf (oder an der Lasche) ziehen und an Kanten und Ecken in der Größe ändern – die Griffe erscheinen
 * beim Überfahren und an der gewählten Kachel. Die gewählte trägt außerdem ihre Größe („8 × 6“) und eine kleine
 * Leiste mit Ziehen, Duplizieren und Löschen. Am Ende steht eine gestrichelte Fläche „Kachel hinzufügen“.
 * Ein Knopf über jeder Kachel wählt sie, Pfeiltasten auf ihm
 * verschieben die Kachel, mit Umschalt ändern sie die Größe. Übernommen wird erst beim Loslassen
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
  // Vom Raster zählt nur, wohin die gezogene Kachel fiel; den Rest ordnet `verschieben`.
  const zugUebernehmen: EventCallback = (layout, _alt, gezogen) => {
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
      <Spaltenlinien />
      {mounted && (
        <ReactGridLayout
          layout={rasterLayout(kacheln)}
          width={width}
          gridConfig={gridConfig}
          dragConfig={dragConfig}
          resizeConfig={resizeConfig}
          onDragStop={zugUebernehmen}
          onResize={groesseZiehen}
          onResizeStop={groesseUebernehmen}
        >
          {/* DOM-Reihenfolge = Lesereihenfolge, damit Tab und Screenreader der Anordnung folgen. */}
          {lesereihenfolge(kacheln).map((k) => {
            const istGewaehlt = k.id === gewaehlt
            const groesse = zwischengroesse?.id === k.id ? zwischengroesse : k.layout
            return (
              <div
                key={k.id}
                data-kachel={k.id}
                data-gewaehlt={istGewaehlt || undefined}
                className={cn(
                  'group rounded-karte outline-offset-[3px]',
                  istGewaehlt
                    ? 'outline-2 outline-akzent outline-solid'
                    : 'hover:outline-2 hover:outline-[color-mix(in_srgb,var(--color-akzent)_45%,transparent)] hover:outline-dashed',
                )}
              >
                <VorschauRahmen>
                  <KachelFehlergrenze titel={k.titel}>
                    <KachelVorschau kachel={k} umgebung={umgebung} />
                  </KachelFehlergrenze>
                </VorschauRahmen>
                <button
                  type="button"
                  aria-label={`Kachel ${k.titel} bearbeiten`}
                  aria-pressed={istGewaehlt}
                  aria-describedby={hinweisId}
                  onClick={() => onWahl(k.id)}
                  onKeyDown={(e) => taste(e, k.id)}
                  className="absolute inset-0 z-[1] cursor-pointer rounded-karte border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-akzent focus-visible:outline-dashed"
                >
                  {/* Am Kopf der Kachel zieht man sie; ein Klick ohne Ziehen wählt sie wie überall sonst. */}
                  <span
                    data-griff
                    aria-hidden
                    className="absolute inset-x-0 top-0 h-12 cursor-grab active:cursor-grabbing"
                  />
                </button>
                {istGewaehlt ? (
                  <>
                    <div
                      role="group"
                      aria-label={`Kachel ${k.titel}`}
                      className="absolute top-3 right-3 z-[2] flex items-center rounded-lg border border-rand bg-karte p-0.5 shadow-sm"
                    >
                      <span
                        data-griff
                        aria-hidden
                        title="Zum Verschieben ziehen"
                        className="flex size-7 cursor-grab items-center justify-center rounded-md text-gedaempft-stark active:cursor-grabbing"
                      >
                        <Icon name="drag_indicator" className="text-[18px]" ausloeser="aus" />
                      </span>
                      {onDuplizieren && (
                        <button
                          type="button"
                          title="Duplizieren"
                          className="flex size-7 items-center justify-center rounded-md border-0 bg-transparent p-0 text-gedaempft-stark hover:bg-hover hover:text-text"
                          onClick={() => onDuplizieren(k.id)}
                        >
                          <Icon name="content_copy" label="Duplizieren" className="text-[18px]" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Löschen"
                        className="flex size-7 items-center justify-center rounded-md border-0 bg-transparent p-0 text-gedaempft-stark hover:bg-hover hover:text-[var(--color-rot-text)]"
                        onClick={() => onLoeschen(k.id)}
                      >
                        <Icon name="delete" label="Löschen" className="text-[18px]" />
                      </button>
                    </div>
                    <span
                      aria-hidden
                      className="absolute right-6 -bottom-[13px] z-[3] rounded-full bg-akzent px-2 py-0.5 text-[11px] leading-4 font-semibold text-[var(--color-auf-akzent)] tabular-nums"
                    >
                      {groesse.b} × {groesse.h}
                    </span>
                  </>
                ) : (
                  // Lasche mittig auf der Oberkante, beim Überfahren: verdeckt weder Titel noch Zusatz der Kachel.
                  <span
                    data-griff
                    aria-hidden
                    title="Zum Verschieben ziehen"
                    className="absolute -top-2.5 left-1/2 z-[2] flex h-5 w-10 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border border-rand bg-karte text-gedaempft-stark opacity-0 shadow-sm group-focus-within:opacity-100 group-hover:opacity-100 active:cursor-grabbing"
                  >
                    <Icon name="drag_indicator" className="rotate-90 text-[16px]" ausloeser="aus" />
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
          className="relative mt-4 flex h-32 w-full cursor-pointer items-center justify-center gap-2 rounded-karte border-2 border-dashed border-rand bg-transparent text-sm font-medium text-gedaempft-stark hover:border-akzent hover:bg-akzent-zart hover:text-akzent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-akzent"
        >
          <Icon name="add" />
          Kachel hinzufügen
        </button>
      )}
    </div>
  )
}

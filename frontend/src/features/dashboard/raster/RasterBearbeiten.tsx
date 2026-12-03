import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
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
const resizeConfig = { handles: ['se' as const] }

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
 * Raster im Bearbeitungsmodus (`react-grid-layout`, gleiche Maße wie das lesende Raster): Kacheln am Griff ziehen
 * und an der Ecke unten rechts in der Größe ändern; ein Knopf über jeder Kachel wählt sie, Pfeiltasten auf ihm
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
  umgebung,
}: {
  kacheln: Kachel[]
  gewaehlt?: string
  onWahl: (id: string) => void
  onKacheln: (kacheln: Kachel[], id?: string) => void
  umgebung: KachelUmgebung
}) {
  const { width, containerRef, mounted } = useContainerWidth()
  const hinweisId = useId()
  const fokusNach = useRef<string | null>(null)
  const groesseUebernehmen: EventCallback = (layout) => onKacheln(layoutUebernehmen(kacheln, layout))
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
    <div ref={containerRef} className="raster-bearbeiten">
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
          onDragStop={zugUebernehmen}
          onResizeStop={groesseUebernehmen}
        >
          {/* DOM-Reihenfolge = Lesereihenfolge, damit Tab und Screenreader der Anordnung folgen. */}
          {lesereihenfolge(kacheln).map((k) => {
            const istGewaehlt = k.id === gewaehlt
            return (
              <div
                key={k.id}
                data-kachel={k.id}
                className={cn(
                  'rounded-karte',
                  istGewaehlt && 'outline-2 outline-offset-2 outline-akzent outline-solid',
                )}
              >
                <VorschauRahmen>
                  <KachelFehlergrenze titel={k.titel}>
                    <KachelVorschau
                      kachel={k}
                      zeitraum={umgebung.zeitraum}
                      jahr={umgebung.jahr}
                      heute={umgebung.heute}
                    />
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
                />
                {/* Lasche mittig auf der Oberkante: verdeckt weder Titel noch Zusatz der Kachel. */}
                <span
                  data-griff
                  aria-hidden
                  title="Zum Verschieben ziehen"
                  className="absolute -top-2.5 left-1/2 z-[2] flex h-5 w-10 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border border-rand bg-karte text-gedaempft-stark shadow-sm active:cursor-grabbing"
                >
                  <Icon name="drag_indicator" className="rotate-90 text-[16px]" />
                </span>
              </div>
            )
          })}
        </ReactGridLayout>
      )}
    </div>
  )
}

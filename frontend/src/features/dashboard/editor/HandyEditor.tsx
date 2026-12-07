import { Fragment, useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import type { Kachel } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { BottomNavigation } from '@/components/shell/BottomNavigation'
import { MobilKopfzeile } from '@/components/shell/MobilKopfzeile'
import { cn } from '@/lib/utils'
import { KeineKacheln } from '../DashboardSeite'
import { KachelFehlergrenze } from '../kachel/KachelFehlergrenze'
import { lesereihenfolge } from '../raster/layout'
import { platzVon, umsortieren } from './handyReihenfolge'
import type { KachelUmgebung } from '../raster/Raster'
import { KachelVorschau } from './KachelVorschau'

/** Breite des Bildschirms in CSS-Pixeln (übliches Smartphone, wie im Design `Mobil*.dc.html`). */
export const HANDY_BREITE = 390
/** Breite des Geräts samt Rahmen (2 × 11 px). */
const RAHMEN_BREITE = HANDY_BREITE + 22
const KLEINSTER_MASSSTAB = 0.55

const knopf = (id: string) => document.querySelector<HTMLElement>(`[data-kachel="${id}"] > button`)

/**
 * Maßstab des Geräts: 1, solange es in den Elternknoten passt; sonst kleiner (bis 0,55), etwa in schmalen Fenstern
 * mit offenem Kachel-Panel.
 */
function useMassstab() {
  const ref = useRef<HTMLElement>(null)
  const [massstab, setMassstab] = useState(1)
  useEffect(() => {
    const eltern = ref.current?.parentElement
    if (!eltern || typeof ResizeObserver === 'undefined') return
    const messen = () => {
      const passt = eltern.clientWidth / RAHMEN_BREITE
      setMassstab(Math.round(Math.min(1, Math.max(KLEINSTER_MASSSTAB, passt)) * 100) / 100)
    }
    const beobachter = new ResizeObserver(messen)
    beobachter.observe(eltern)
    messen()
    return () => beobachter.disconnect()
  }, [])
  return { ref, massstab }
}

/**
 * Editor des Handy-Dashboards: der Entwurf in einem Handy (390 px breit) so, wie ihn das Handy zeigt – Statusleiste,
 * mobile Kopfzeile, Kacheln einspaltig in Lesereihenfolge (Zeitraum „Jahr“ wie auf dem Handy), Bottom-Navigation.
 * Bearbeitet wird direkt darin: Ein Klick auf eine Kachel wählt sie (Panel), am Griff zieht man sie an einen anderen
 * Platz, Pfeil hoch/runter auf der gewählten Kachel verschiebt sie um einen Platz. Kopfzeile und Navigation sind nur
 * Kulisse (`inert`, für Screenreader verborgen); der Kachelbereich scrollt wie auf dem Handy.
 *
 * `transform` macht den Bildschirm zum Bezugsrahmen der fest positionierten Bottom-Navigation, sie sitzt also unten im
 * Handy statt unten im Fenster. Wird es eng, schrumpft das Gerät per CSS `zoom` als Ganzes – das Layout darin bleibt
 * das eines 390 px breiten Bildschirms.
 */
export function HandyEditor({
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
  const { ref, massstab } = useMassstab()
  const hinweisId = useId()
  const fokusNach = useRef<string | null>(null)
  const [gezogen, setGezogen] = useState<string | null>(null)
  /** Platz, vor dem die gezogene Kachel landen würde (0 … Anzahl). */
  const [einfuegen, setEinfuegen] = useState<number | null>(null)
  const liste = lesereihenfolge(kacheln)

  // Nach einem Tastaturschritt bleibt der Fokus auf der bewegten Kachel (die DOM-Reihenfolge folgt der Liste).
  useEffect(() => {
    const id = fokusNach.current
    fokusNach.current = null
    if (id && document.activeElement !== knopf(id)) knopf(id)?.focus({ preventScroll: true })
  }, [kacheln])

  // Die gewählte Kachel (auch eine eben hinzugefügte ganz unten) ins Bild des Handys holen.
  useEffect(() => {
    if (gewaehlt) knopf(gewaehlt)?.parentElement?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [gewaehlt])

  function taste(e: KeyboardEvent, id: string) {
    const schritt = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (!schritt || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    const neu = umsortieren(kacheln, id, platzVon(kacheln, id) + schritt)
    // Schon ganz oben bzw. unten: nichts ändern, damit der Entwurf nicht als geändert gilt.
    if (neu === kacheln) return
    fokusNach.current = id
    onKacheln(neu, id)
  }

  function ziehenUeber(e: DragEvent, index: number) {
    if (!gezogen) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const { top, height } = e.currentTarget.getBoundingClientRect()
    setEinfuegen(e.clientY < top + height / 2 ? index : index + 1)
  }

  function ablegen(e: DragEvent) {
    if (!gezogen || einfuegen === null) return
    e.preventDefault()
    const alt = platzVon(kacheln, gezogen)
    onKacheln(umsortieren(kacheln, gezogen, einfuegen > alt ? einfuegen - 1 : einfuegen), gezogen)
    ziehenEnde()
  }

  function ziehenEnde() {
    setGezogen(null)
    setEinfuegen(null)
  }

  const marke = (index: number) =>
    gezogen && einfuegen === index ? (
      // Einfügemarke; die negativen Ränder heben den zusätzlichen Abstand auf, damit nichts springt.
      <div data-einfuegen className="-my-[8.5px] h-[3px] flex-none rounded-full bg-akzent" />
    ) : null

  return (
    <figure ref={ref} aria-label="Handy" className="sticky top-20 m-0 flex flex-col items-center gap-2" data-handy>
      <figcaption className="label m-0 flex items-center gap-1.5">
        <Icon name="smartphone" className="text-[16px]" />
        Auf dem Handy
      </figcaption>
      <div
        style={{ zoom: massstab }}
        data-massstab={massstab}
        className="rounded-[54px] bg-[#101014] p-[11px] shadow-[0_0_0_1.5px_#3a3a44,0_18px_40px_-12px_rgba(0,0,0,0.45)]"
      >
        <div
          className="relative flex min-h-[480px] flex-col overflow-hidden rounded-[43px] bg-flaeche text-text [transform:translateZ(0)]"
          // Höhe in Bildschirm-Pixeln: Fensterhöhe abzüglich Kopf, durch den Maßstab geteilt, höchstens 844 px.
          style={{ width: HANDY_BREITE, height: `min(844px, calc((100vh - 11rem) / ${massstab}))` }}
        >
          <Statusleiste />
          <div inert aria-hidden="true" className="flex-none">
            <MobilKopfzeile ladebalken={false} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-[84px] [scrollbar-width:none]">
            <p id={hinweisId} className="sr-only">
              Pfeil hoch und runter verschieben die Kachel, Eingabe öffnet die Einstellungen.
            </p>
            <div
              className="flex w-full min-w-0 flex-col gap-3.5 px-4 pt-4 pb-6"
              onDragOver={(e) => gezogen && e.preventDefault()}
              onDrop={ablegen}
            >
              {liste.length === 0 && <KeineKacheln />}
              {liste.map((k, index) => {
                const istGewaehlt = k.id === gewaehlt
                return (
                  <Fragment key={k.id}>
                    {marke(index)}
                    <div
                      data-kachel={k.id}
                      onDragOver={(e) => ziehenUeber(e, index)}
                      className={cn(
                        'relative grid min-w-0 rounded-karte',
                        istGewaehlt && 'outline-2 outline-offset-2 outline-akzent outline-solid',
                        gezogen === k.id && 'opacity-40',
                      )}
                    >
                      <div inert className="grid min-w-0">
                        <KachelFehlergrenze titel={k.titel}>
                          <KachelVorschau kachel={k} umgebung={{ ...umgebung, mobil: true }} />
                        </KachelFehlergrenze>
                      </div>
                      <button
                        type="button"
                        aria-label={`Kachel ${k.titel} bearbeiten`}
                        aria-pressed={istGewaehlt}
                        aria-describedby={hinweisId}
                        onClick={() => onWahl(k.id)}
                        onKeyDown={(e) => taste(e, k.id)}
                        className="absolute inset-0 z-[1] cursor-pointer rounded-karte border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-akzent focus-visible:outline-dashed"
                      />
                      {/* Lasche mittig auf der Oberkante, wie im Raster. */}
                      <span
                        data-griff
                        aria-hidden
                        draggable
                        title="Zum Verschieben ziehen"
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', k.id)
                          const kachel = e.currentTarget.parentElement
                          if (kachel) e.dataTransfer.setDragImage(kachel, kachel.clientWidth / 2, 12)
                          setGezogen(k.id)
                        }}
                        onDragEnd={ziehenEnde}
                        className="absolute -top-2.5 left-1/2 z-[2] flex h-5 w-10 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border border-rand bg-karte text-gedaempft-stark shadow-sm active:cursor-grabbing"
                      >
                        <Icon name="drag_indicator" className="rotate-90 text-[16px]" />
                      </span>
                    </div>
                  </Fragment>
                )
              })}
              {marke(liste.length)}
            </div>
          </div>
          <div inert aria-hidden="true">
            <BottomNavigation />
          </div>
          {/* Home-Indikator über der Bottom-Navigation, wie bei Geräten ohne Home-Taste. */}
          <span
            aria-hidden
            className="absolute bottom-2 left-1/2 z-50 h-[5px] w-[134px] -translate-x-1/2 rounded-full bg-text/80"
          />
        </div>
      </div>
    </figure>
  )
}

/** Statusleiste des Geräts mit Dynamic Island; die Uhrzeit ist fest, damit das Bild ruhig bleibt. */
function Statusleiste() {
  return (
    <div
      aria-hidden
      className="relative flex h-[47px] flex-none items-center justify-between bg-karte px-8 pt-1.5 text-[15px] font-semibold"
    >
      <span className="tabular-nums">9:41</span>
      <span className="absolute top-[11px] left-1/2 h-[33px] w-[122px] -translate-x-1/2 rounded-full bg-black" />
      <span className="flex items-center gap-1 [&_.material-symbols-outlined]:text-[17px]">
        <Icon name="signal_cellular_alt" />
        <Icon name="wifi" />
        <Icon name="battery_full" className="rotate-90" />
      </span>
    </div>
  )
}

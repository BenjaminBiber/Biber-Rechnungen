import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Kachel } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { BottomNavigation } from '@/components/shell/BottomNavigation'
import { MobilKopfzeile } from '@/components/shell/MobilKopfzeile'
import { cn } from '@/lib/utils'
import { KeineKacheln } from '../DashboardSeite'
import { KachelFehlergrenze } from '../kachel/KachelFehlergrenze'
import { lesereihenfolge } from '../raster/layout'
import {
  ausweichen,
  einfuegestelle,
  platzNachEinfuegen,
  platzVon,
  umsortieren,
  zielOberkante,
  type Kasten,
} from './handyReihenfolge'
import type { KachelUmgebung } from '../raster/Raster'
import { KachelVorschau } from './KachelVorschau'

/** Breite des Bildschirms in CSS-Pixeln (übliches Smartphone, wie im Design `Mobil*.dc.html`). */
export const HANDY_BREITE = 390
/** Breite des Geräts samt Rahmen (2 × 11 px). */
const RAHMEN_BREITE = HANDY_BREITE + 22
const KLEINSTER_MASSSTAB = 0.55

/** Ab so vielen Pixeln Bewegung ist ein gedrückter Zeiger ein Zug; darunter bleibt es ein Klick. */
const ZUG_SCHWELLE = 4
/** Zone am oberen und unteren Rand des Bildschirms, in der das Handy beim Ziehen von selbst scrollt (px im Handy). */
const ROLL_ZONE = 56
/** Höhe der Bottom-Navigation: Sie verdeckt den unteren Rand des Kachelbereichs (px im Handy). */
const NAVIGATION_HOEHE = 84
/** Schnellstes Scrollen beim Ziehen am Rand (px je Bild). */
const ROLL_TEMPO = 14

/** Laufender Zug: welche Kachel, wo der Zeiger war und ist, und die Plätze der Liste beim Beginn. */
type Zug = {
  id: string
  zeiger: number
  kachel: HTMLElement
  startX: number
  startY: number
  /** Letzte Höhe des Zeigers im Fenster. */
  y: number
  /** Scroll-Stand des Handys beim Beginn. */
  rollStart: number
  massstab: number
  /** Erst ab `ZUG_SCHWELLE` Bewegung; vorher kann es noch ein Klick werden. */
  aktiv: boolean
  /** Plätze aller Kacheln beim Beginn (px im Handy ab der Oberkante der Liste). */
  kaesten: Kasten[]
  /** Platz der Kachel beim Beginn und der, auf dem sie gerade landen würde (ab 0). */
  von: number
  nach: number
}

/** Was das Bild vom laufenden Zug braucht: Die übrigen Kacheln weichen aus, ein Platzhalter zeigt das Ziel. */
type Ziehen = { id: string; von: number; nach: number; kaesten: Kasten[]; abstand: number }

const knopf = (id: string) => document.querySelector<HTMLElement>(`[data-kachel="${id}"] > button`)
const kachelnIn = (liste: Element | null) => [...(liste?.querySelectorAll<HTMLElement>(':scope > [data-kachel]') ?? [])]

/**
 * Maßstab des Geräts: 1, solange es in den Elternknoten passt; sonst kleiner (bis 0,55), etwa in schmalen Fenstern.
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
 * Bearbeitet wird direkt darin, wie im Raster: Ein Klick auf eine Kachel öffnet ihre Einstellungen (Dialog), ziehen
 * verschiebt sie an einen anderen Platz, Pfeil hoch/runter auf einer Kachel verschiebt sie um einen Platz. Beim
 * Überfahren zeigt die Kachel denselben Schleier mit Stift wie im Raster. Kopfzeile und Navigation sind nur
 * Kulisse (`inert`, für Screenreader verborgen); der Kachelbereich scrollt wie auf dem Handy.
 *
 * Gezogen wird mit Zeiger-Ereignissen an der ganzen Kachel: Sie folgt dem Zeiger, die übrigen Kacheln weichen aus,
 * ein Platzhalter zeigt, wo sie landet, und am oberen und unteren Rand scrollt das Handy mit. Mit dem Finger zieht
 * man am Griff oben rechts auf der Ecke – auf der Kachel selbst scrollt eine Wischbewegung das Handy.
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
  const rollbereich = useRef<HTMLDivElement>(null)
  const zug = useRef<Zug | null>(null)
  // Ein Zug endet mit einem Klick auf der gezogenen Kachel; der soll die Einstellungen nicht öffnen.
  const nachZug = useRef(false)
  const [ziehen, setZiehen] = useState<Ziehen | null>(null)
  const liste = lesereihenfolge(kacheln)
  // Um so viel weicht eine Kachel aus, an der die gezogene vorbeizieht: deren Höhe samt Abstand.
  const hub = ziehen ? ziehen.kaesten[ziehen.von].hoehe + ziehen.abstand : 0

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

  /**
   * Zeiger gedrückt: Der Zug ist vorgemerkt und beginnt erst, wenn sich der Zeiger wirklich bewegt. Mit dem Finger
   * nur am Griff – auf der Kachel selbst soll eine Wischbewegung weiter das Handy scrollen.
   */
  function zugVormerken(e: PointerEvent<HTMLElement>, id: string, amGriff: boolean) {
    const kachel = e.currentTarget.closest<HTMLElement>('[data-kachel]')
    if (e.button !== 0 || !kachel || (e.pointerType === 'touch' && !amGriff)) return
    // Alle weiteren Ereignisse dieses Zeigers gehen an dieses Element, auch außerhalb des Handys.
    e.currentTarget.setPointerCapture(e.pointerId)
    zug.current = {
      id,
      zeiger: e.pointerId,
      kachel,
      startX: e.clientX,
      startY: e.clientY,
      y: e.clientY,
      rollStart: rollbereich.current?.scrollTop ?? 0,
      massstab,
      aktiv: false,
      kaesten: [],
      von: -1,
      nach: -1,
    }
  }

  /** Die Kachel dem Zeiger nachführen und bestimmen, auf welchem Platz sie landen würde. */
  function zugNachfuehren(z: Zug) {
    const liste = z.kachel.parentElement
    if (!liste) return
    const eigener = z.kaesten[z.von]
    const letzter = z.kaesten[z.kaesten.length - 1]
    const gerollt = (rollbereich.current?.scrollTop ?? z.rollStart) - z.rollStart
    // Weg in Pixeln des Handys: der Zeiger (um den Maßstab bereinigt) plus das, was das Handy seither gescrollt hat –
    // begrenzt auf den ersten und letzten Platz, damit die schwebende Kachel den Scrollbereich nicht verlängert.
    const weg = (z.y - z.startY) / z.massstab + gerollt
    const hoechstens = letzter.oben + letzter.hoehe - eigener.oben - eigener.hoehe
    const versatz = Math.min(hoechstens, Math.max(z.kaesten[0].oben - eigener.oben, weg))
    z.kachel.style.transform = `translateY(${versatz}px)`
    // Das Ziel ist der Platz unter dem Zeiger, gemessen an den Plätzen beim Beginn: Die übrigen Kacheln weichen aus,
    // ihre Lage im Bild sagt deshalb nichts mehr.
    const y = (z.y - liste.getBoundingClientRect().top) / z.massstab
    const nach = platzNachEinfuegen(z.von, einfuegestelle(z.kaesten, y))
    if (nach !== z.nach) {
      z.nach = nach
      setZiehen((stand) => stand && { ...stand, nach })
    }
  }

  /** Solange gezogen wird: Steht der Zeiger am oberen oder unteren Rand des Bildschirms, scrollt das Handy. */
  function amRandRollen() {
    const z = zug.current
    const bereich = rollbereich.current
    if (!z?.aktiv || !bereich || !z.kachel.isConnected) return
    const { top, bottom } = bereich.getBoundingClientRect()
    const zone = ROLL_ZONE * z.massstab
    const oben = top + zone - z.y
    const unten = z.y - (bottom - NAVIGATION_HOEHE * z.massstab - zone)
    const tiefe = Math.max(oben, unten)
    if (tiefe > 0) {
      const vorher = bereich.scrollTop
      bereich.scrollTop += (oben > 0 ? -1 : 1) * Math.min(ROLL_TEMPO, Math.ceil(tiefe / 4))
      if (bereich.scrollTop !== vorher) zugNachfuehren(z)
    }
    requestAnimationFrame(amRandRollen)
  }

  function zugBewegt(e: PointerEvent<HTMLElement>) {
    const z = zug.current
    if (!z || z.zeiger !== e.pointerId) return
    z.y = e.clientY
    if (!z.aktiv) {
      if (Math.hypot(e.clientX - z.startX, e.clientY - z.startY) < ZUG_SCHWELLE) return
      const liste = z.kachel.parentElement
      if (!liste) return
      // Der Zug beginnt: die Plätze aller Kacheln festhalten, solange noch keine verschoben ist.
      const elemente = kachelnIn(liste)
      const oberkante = liste.getBoundingClientRect().top
      z.kaesten = elemente.map((el) => {
        const { top, height } = el.getBoundingClientRect()
        return { oben: (top - oberkante) / z.massstab, hoehe: height / z.massstab }
      })
      z.von = z.nach = elemente.indexOf(z.kachel)
      z.aktiv = true
      const abstand = parseFloat(getComputedStyle(liste).rowGap) || 0
      setZiehen({ id: z.id, von: z.von, nach: z.von, kaesten: z.kaesten, abstand })
      requestAnimationFrame(amRandRollen)
    }
    zugNachfuehren(z)
  }

  /** Zeiger losgelassen (oder der Zug wurde abgebrochen): Kachel an ihren neuen Platz setzen. */
  function zugBeenden(e: PointerEvent<HTMLElement>, abgebrochen: boolean) {
    const z = zug.current
    if (!z || z.zeiger !== e.pointerId) return
    zug.current = null
    z.kachel.style.transform = ''
    if (!z.aktiv) return
    setZiehen(null)
    // Der Klick folgt unmittelbar auf das Loslassen; danach zählt der nächste wieder.
    nachZug.current = true
    setTimeout(() => {
      nachZug.current = false
    })
    // Am alten Platz losgelassen: nichts ändern, damit der Entwurf nicht als geändert gilt.
    if (abgebrochen || z.nach === z.von) return
    onKacheln(umsortieren(kacheln, z.id, z.nach), z.id)
  }

  /** Zeiger-Ereignisse für alles, woran man eine Kachel ziehen kann: die Kachel selbst und ihr Griff. */
  const ziehbar = (id: string, amGriff: boolean) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => zugVormerken(e, id, amGriff),
    onPointerMove: zugBewegt,
    onPointerUp: (e: PointerEvent<HTMLElement>) => zugBeenden(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => zugBeenden(e, true),
    // Fängt der Browser den Zeiger nicht mehr (ohne dass er losgelassen wurde), endet der Zug ohne Wirkung.
    onLostPointerCapture: (e: PointerEvent<HTMLElement>) => zugBeenden(e, true),
  })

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
          <div ref={rollbereich} className="min-h-0 flex-1 overflow-y-auto pb-[84px] [scrollbar-width:none]">
            <p id={hinweisId} className="sr-only">
              Pfeil hoch und runter verschieben die Kachel, Eingabe öffnet die Einstellungen.
            </p>
            <div className="relative flex w-full min-w-0 flex-col gap-3.5 px-4 pt-4 pb-6">
              {liste.length === 0 && <KeineKacheln />}
              {ziehen && (
                // Platzhalter dort, wo die gezogene Kachel landet – wie im Raster.
                <div
                  data-einfuegen
                  aria-hidden
                  className="pointer-events-none absolute inset-x-4 rounded-karte bg-[color-mix(in_srgb,var(--color-akzent)_15%,transparent)] transition-[top] duration-150 motion-reduce:transition-none"
                  style={{
                    top: zielOberkante(ziehen.kaesten, ziehen.abstand, ziehen.von, ziehen.nach),
                    height: ziehen.kaesten[ziehen.von].hoehe,
                  }}
                />
              )}
              {liste.map((k, index) => {
                const istGewaehlt = k.id === gewaehlt
                const istGezogen = k.id === ziehen?.id
                // Kacheln, an denen die gezogene vorbeizieht, rücken in die Lücke, die sie hinterlässt.
                const versatz = ziehen && !istGezogen ? ausweichen(index, ziehen.von, ziehen.nach) * hub : 0
                // Stift und Griff zeigen sich beim Überfahren und mit Tastaturfokus; beim Ziehen weichen sie.
                const beimUeberfahren = istGezogen
                  ? 'opacity-0'
                  : 'opacity-0 group-has-[:focus-visible]/kachel:opacity-100 group-hover/kachel:opacity-100'
                return (
                  <div
                    key={k.id}
                    data-kachel={k.id}
                    data-gewaehlt={istGewaehlt || undefined}
                    data-gezogen={istGezogen || undefined}
                    // Die gezogene Kachel führt `zugNachfuehren` direkt am Element nach, nicht über React.
                    style={versatz ? { transform: `translateY(${versatz}px)` } : undefined}
                    className={cn(
                      'group/kachel relative grid min-w-0 rounded-karte',
                      // Die gezogene Kachel schwebt über den anderen; die übrigen gleiten an ihren Platz.
                      istGezogen
                        ? 'z-10 shadow-popover'
                        : ziehen && 'transition-transform duration-150 motion-reduce:transition-none',
                    )}
                  >
                    <div inert className="grid min-w-0">
                      <KachelFehlergrenze titel={k.titel}>
                        <KachelVorschau kachel={k} umgebung={{ ...umgebung, mobil: true }} />
                      </KachelFehlergrenze>
                    </div>
                    {/* Die ganze Kachel ist der Griff: ziehen verschiebt, ein Klick ohne Ziehen öffnet die Einstellungen. */}
                    <button
                      type="button"
                      aria-label={`Kachel ${k.titel} bearbeiten`}
                      aria-haspopup="dialog"
                      aria-describedby={hinweisId}
                      {...ziehbar(k.id, false)}
                      onClick={() => {
                        if (!nachZug.current) onWahl(k.id)
                      }}
                      onKeyDown={(e) => taste(e, k.id)}
                      className={cn(
                        'absolute inset-0 z-[1] flex items-center justify-center rounded-karte border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-akzent focus-visible:outline-dashed',
                        istGezogen ? 'cursor-grabbing' : 'cursor-pointer',
                      )}
                    >
                      {/* Wie im Raster: Schleier und Stift beim Überfahren, mit Fokus und bei offenen Einstellungen. */}
                      <span
                        aria-hidden
                        className="absolute inset-0 rounded-karte bg-[color-mix(in_srgb,var(--color-akzent)_10%,transparent)] opacity-0 shadow-[inset_0_0_0_1.5px_var(--color-akzent)] transition-opacity duration-150 group-has-[:focus-visible]/kachel:opacity-100 group-hover/kachel:opacity-100 group-data-[gewaehlt]/kachel:opacity-100 group-data-[gezogen]/kachel:opacity-100"
                      />
                      <span
                        aria-hidden
                        className={cn(
                          'relative flex size-9 items-center justify-center rounded-full bg-karte text-akzent-text shadow-blatt transition-opacity duration-150',
                          beimUeberfahren,
                        )}
                      >
                        <Icon name="edit" className="text-[20px]" ausloeser="aus" />
                      </span>
                    </button>
                    {/* Griff oben rechts auf der Ecke (im Raster sitzt dort das Menü): Er zeigt, dass man ziehen kann,
                        und ist der Griff für den Finger – ohne Maus steht er deshalb immer da. */}
                    <span
                      data-griff
                      aria-hidden
                      title="Zum Verschieben ziehen"
                      {...ziehbar(k.id, true)}
                      className={cn(
                        'absolute -top-2 -right-2 z-[2] flex size-7 cursor-grab touch-none items-center justify-center rounded-full border border-rand bg-karte text-gedaempft-stark shadow-blatt transition-opacity duration-150 active:cursor-grabbing [@media(hover:none)]:opacity-100',
                        beimUeberfahren,
                      )}
                    >
                      <Icon name="drag_indicator" className="text-[18px]" ausloeser="aus" />
                    </span>
                  </div>
                )
              })}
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

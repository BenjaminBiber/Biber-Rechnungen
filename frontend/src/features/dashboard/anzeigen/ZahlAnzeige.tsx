import { useRef } from 'react'
import type { AuswertungErgebnis, AuswertungKachel } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { Skelett } from '@/components/ui/skelett'
import { formatProzent } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Hinweis, teileZahl, Verlaufskurve, ZielLink } from '../gemeinsam'
import { fokusAufUeberschrift, KachelFehler, type KachelZustand } from '../kachel/KachelHuelle'
import { kachelSuche } from '../links'
import { belegeText, formatWert, vergleichText } from '../texte'
import type { AnzeigeProps } from './typen'

type Ton = 'neutral' | 'gut' | 'schlecht'

/**
 * Ton der Veränderung zum Vorjahr: Bei Kosten (Richtung Eingang) ist ein Anstieg schlecht (orange), ein Rückgang
 * gut (grün); bei Ausgang umgekehrt; ohne Richtung oder bei Belegzahlen neutral.
 */
export function vergleichTon(kachel: AuswertungKachel, aenderung: number): Ton {
  if (aenderung === 0 || kachel.kennzahl === 'Anzahl') return 'neutral'
  if (kachel.filter.richtung === 'Eingang') return aenderung > 0 ? 'schlecht' : 'gut'
  if (kachel.filter.richtung === 'Ausgang') return aenderung > 0 ? 'gut' : 'schlecht'
  return 'neutral'
}

const tonFarbe: Record<Ton, string> = {
  neutral: 'var(--color-gedaempft-stark)',
  gut: 'var(--color-gruen-text)',
  schlecht: 'var(--color-orange-text)',
}

/** Bestände, die Aufmerksamkeit brauchen: überfällige Rechnungen (rot) und Belege mit offenem Befund (orange). */
function art(kachel: AuswertungKachel): 'ueberfaellig' | 'zuPruefen' | null {
  const { ansicht, zahlstatus } = kachel.filter
  if (ansicht === 'Ueberfaellig' || zahlstatus === 'Ueberfaellig') return 'ueberfaellig'
  if (ansicht === 'ZuPruefen') return 'zuPruefen'
  return null
}

/** Farbe der Verlaufskurve: Akzent, bei „Überfällig“ rot, bei „Zu prüfen“ orange. */
export function kurvenFarbe(kachel: AuswertungKachel): string {
  const a = art(kachel)
  if (a === 'ueberfaellig') return 'var(--color-gefahr)'
  if (a === 'zuPruefen') return 'var(--color-diagramm-3)'
  return 'var(--color-akzent)'
}

/** Kleine Zeile unter der Zahl ohne Vorjahresvergleich: Nebenkennzahl, Belegzahl oder Einheit. */
export function nebenText(kachel: AuswertungKachel, ergebnis: AuswertungErgebnis): string {
  const zeile = ergebnis.zeilen[0]
  const neben = kachel.nebenkennzahl
  if (neben && zeile?.nebenwert != null)
    return neben === 'Anzahl' ? belegeText(zeile.nebenwert) : formatWert(neben, zeile.nebenwert)
  if (kachel.kennzahl === 'Anzahl') {
    if (art(kachel) === 'zuPruefen') return 'mit offenem Befund'
    return ergebnis.summe === 1 ? 'Beleg' : 'Belege'
  }
  return belegeText(ergebnis.anzahlBelege)
}

/** Tooltip der Kachel: Zeitraum, Belegzahl, genauer Vergleich und woraus die Kurve besteht. */
export function kennzahlDetails(ergebnis: AuswertungErgebnis): string {
  const { verlauf } = ergebnis
  return [
    ergebnis.zeitraum.von ? ergebnis.zeitraum.bezeichnung : null,
    belegeText(ergebnis.anzahlBelege),
    vergleichText(ergebnis),
    verlauf && verlauf.punkte.length > 1
      ? verlauf.aufgelaufen
        ? 'Verlauf aufgelaufen seit Januar'
        : `Verlauf der letzten ${verlauf.punkte.length} Monate`
      : null,
    ...ergebnis.hinweise,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Titelzeile: optional Punkt (offene Befunde), Titel, rechts der Pfeil beim Überfahren bzw. mobil die Belegzahl. */
function Titelzeile({
  titel,
  punkt,
  rechts,
  pfeil,
  fokusZiel = false,
}: {
  titel: string
  punkt?: boolean
  rechts?: string
  pfeil?: boolean
  /** Im Lade- und Fehlerzustand landet der Fokus nach „Erneut versuchen“ hier (sonst auf dem Link). */
  fokusZiel?: boolean
}) {
  return (
    <span className="relative flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-[var(--color-gedaempft-stark)]">
      {punkt && <span aria-hidden className="size-[7px] flex-none rounded-full bg-[var(--color-diagramm-3)]" />}
      <span className="truncate" data-kachel-titel={fokusZiel || undefined}>
        {titel}
      </span>
      {rechts && <span className="num ml-auto pl-1 text-xs font-normal text-[var(--color-gedaempft)]">{rechts}</span>}
      {pfeil && (
        <Icon
          name="arrow_outward"
          ausloeser="aus"
          className="ml-auto text-[16px] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
        />
      )}
    </span>
  )
}

const kartenKlassen = 'karte relative flex h-full min-w-0 flex-col overflow-hidden @container'

/**
 * Kennzahl-Kachel: Titel, darunter die Zahl (Nachkommastellen und Währung kleiner), darunter die Veränderung zum
 * Vorjahr bzw. die Belegzahl, im Hintergrund die Verlaufskurve. Die ganze Kachel führt in die Belegliste mit
 * derselben Menge. `mobil`: Belegzahl neben dem Titel, Kurve flacher, keine Vergleichszeile ohne Vergleich.
 */
export function KennzahlKachel({
  titel,
  kachel,
  ergebnis,
  zustand,
  onErneut,
  erneutLaeuft,
  fehlerText = 'Konnte nicht geladen werden.',
  mobil = false,
}: {
  titel: string
  kachel: AuswertungKachel
  ergebnis?: AuswertungErgebnis
  zustand: KachelZustand
  onErneut?: () => void
  erneutLaeuft?: boolean
  fehlerText?: string
  mobil?: boolean
}) {
  const platz = useRef<HTMLDivElement>(null)
  const abstand = mobil ? 'gap-0.5 px-3.5 pt-3' : 'px-4 pt-3.5'

  if (!ergebnis || zustand === 'fehler' || zustand === 'laedt')
    return (
      <div ref={platz} className={cn(kartenKlassen, abstand, 'pb-3')}>
        <Titelzeile titel={titel} fokusZiel />
        {zustand === 'fehler' ? (
          <div className="mt-1.5">
            <KachelFehler
              titel={titel}
              text={fehlerText}
              onErneut={onErneut}
              erneutLaeuft={erneutLaeuft}
              onKlick={() => fokusAufUeberschrift(platz.current?.parentElement ?? null)}
            />
          </div>
        ) : (
          <div role="status" aria-label={`${titel} wird geladen`} className="mt-2">
            <Skelett hoehe={26} breite="60%" />
          </div>
        )}
      </div>
    )

  const a = art(kachel)
  const wert = formatWert(kachel.kennzahl, ergebnis.summe)
  const { haupt, rest } = teileZahl(wert)
  const warnung = a === 'ueberfaellig' && ergebnis.summe > 0
  const aenderung = ergebnis.zeitraum.vergleichsbezeichnung ? ergebnis.aenderungProzent : null
  const neben = nebenText(kachel, ergebnis)
  const details = kennzahlDetails(ergebnis)
  // Für Screenreader ohne Wiederholung: Die Belegzahl steht dort schon als Nebentext.
  const detailsVorgelesen = details
    .split(' · ')
    .filter((t) => aenderung != null || t !== neben)
    .join(' · ')
  const werte = ergebnis.verlauf?.punkte.map((p) => p.wert) ?? []

  return (
    <Hinweis text={details}>
      <ZielLink
        ziel={{ to: '/belege', search: kachelSuche(kachel, ergebnis.zeitraum) }}
        className={cn(
          kartenKlassen,
          abstand,
          'group text-text no-underline transition-[box-shadow,border-color,translate] duration-150 hover:-translate-y-px hover:border-[var(--color-eingabe-rand)] hover:text-text hover:shadow-[0_8px_20px_rgba(21,25,34,0.08)] motion-reduce:transition-none motion-reduce:hover:translate-y-0',
        )}
        data-kachel-titel
      >
        <span className="sr-only">
          {titel}: {wert}
          {aenderung != null ? `, ${formatProzent(aenderung / 100, true)} gegenüber Vorjahr` : `, ${neben}`}.{' '}
          {detailsVorgelesen}
        </span>
        {/* Sichtbar, aber für Screenreader steht alles im Satz davor. */}
        <span aria-hidden className="contents">
          <Verlaufskurve werte={werte} farbe={kurvenFarbe(kachel)} className={mobil ? 'h-[34px]' : 'h-[46px]'} />
          <Titelzeile
            titel={titel}
            punkt={a === 'zuPruefen' && ergebnis.summe > 0}
            rechts={mobil && aenderung == null && kachel.kennzahl !== 'Anzahl' ? neben : undefined}
            pfeil={!mobil}
          />
          <span
            className={cn('num relative mt-1 flex items-baseline', mobil && 'mt-0')}
            style={{ color: warnung ? 'var(--color-rot-text)' : undefined }}
            data-zahl
          >
            <span className="truncate leading-[1.15] font-semibold tracking-[-0.01em] [font-size:min(26px,18cqi)] max-lg:[font-size:min(24px,18cqi)]">
              {haupt}
            </span>
            {rest && (
              <span
                className="text-[15px] font-medium"
                style={{ color: warnung ? 'var(--color-rot-text)' : 'var(--color-gedaempft-stark)' }}
              >
                {rest}
              </span>
            )}
          </span>
          {(aenderung != null || !mobil) && (
            <span className="num relative mt-0.5 flex min-w-0 items-center gap-1 text-xs text-[var(--color-gedaempft)]">
              {aenderung != null ? (
                <>
                  <span
                    className="inline-flex items-center gap-0.5 font-medium"
                    style={{ color: tonFarbe[vergleichTon(kachel, aenderung)] }}
                  >
                    <Icon
                      name={aenderung >= 0 ? 'trending_up' : 'trending_down'}
                      ausloeser="aus"
                      className="text-[14px]"
                    />
                    {formatProzent(Math.abs(aenderung) / 100)}
                  </span>
                  <span className="truncate">ggü. Vorjahr</span>
                </>
              ) : (
                <span className="truncate">{neben}</span>
              )}
            </span>
          )}
        </span>
      </ZielLink>
    </Hinweis>
  )
}

/** Renderer der Anzeigeart „Zahl“ für Ergebnisse, die schon da sind (Registry, Tests). */
export function ZahlAnzeige({ titel, kachel, ergebnis }: AnzeigeProps) {
  return <KennzahlKachel titel={titel} kachel={kachel} ergebnis={ergebnis} zustand="daten" />
}

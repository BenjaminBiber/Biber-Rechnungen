import { useBlocker } from '@tanstack/react-router'
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { istApiFehler } from '@/api/client'
import { useDashboards, useDashboardSpeichern } from '@/api/dashboards'
import type { DashboardDefinition, Kachel } from '@/api/typen'
import { useToast } from '@/components/toast'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { buttonVariants } from '@/components/ui/button'
import type { KachelUmgebung } from '../raster/Raster'
import { RasterBearbeiten } from '../raster/RasterBearbeiten'
import { kachelRegeln } from '../regeln'
import { alsSpeichern, dashboardName, kachelKopie } from './entwurf'
import { EditorLeiste } from './EditorLeiste'
import { HandyEditor } from './HandyEditor'
import { platzText } from './handyReihenfolge'
import { KachelDialog, lageText } from './KachelDialog'
import { neueKachel } from './katalog'
import { KatalogDialog } from './KatalogDialog'
import { useDashboardEntwurf } from './useDashboardEntwurf'

/** Problem eines 400: alle Meldungen je Feld, sonst der Titel. */
function problemText(fehler: Record<string, string[]> | undefined, titel: string) {
  return (
    Object.values(fehler ?? {})
      .flat()
      .join(' ') || titel
  )
}

/** Ob eine Taste in einem Eingabefeld landet – dort gilt Strg+Z für den Text, nicht für das Dashboard. */
function imEingabefeld(ziel: EventTarget | null): boolean {
  return (
    ziel instanceof HTMLElement && (ziel.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(ziel.tagName))
  )
}

/**
 * Bearbeitungsmodus des Desktop- oder Handy-Dashboards (nur Desktop, nur Admin). Hält den Entwurf, speichert ihn per
 * `PUT` mit der geladenen Version und beendet den Modus über `onFertig`. Das Desktop-Dashboard bearbeitet man im
 * 12er-Raster, das Handy-Dashboard im Handy. Wird per `lazy()` geladen, damit `react-grid-layout` nur im Editor-Chunk
 * liegt.
 */
export default function Editor({
  titel,
  umschalter,
  dashboard,
  umgebung,
  onFertig,
  onGeaendert,
}: {
  /** Seitentitel; steht mit dem Umschalter in der Zeile der Editor-Aktionen. */
  titel?: string
  /** Umschalter Desktop | Handy der Seite. */
  umschalter?: ReactNode
  dashboard: DashboardDefinition
  umgebung: KachelUmgebung
  onFertig: () => void
  /** Meldet, ob der Entwurf ungespeicherte Änderungen hat (z. B. um den Wechsel Desktop/Handy zu sperren). */
  onGeaendert?: (geaendert: boolean) => void
}) {
  const {
    entwurf,
    aendern,
    geaendert,
    aenderungen,
    fehler,
    kannRueckgaengig,
    kannWiederholen,
    rueckgaengig,
    wiederholen,
    zuruecksetzen,
  } = useDashboardEntwurf(dashboard)
  const [gewaehlt, setGewaehlt] = useState<string>()
  const [serverFehler, setServerFehler] = useState<string>()
  const [frage, setFrage] = useState<'verwerfen'>()
  const [katalogOffen, setKatalogOffen] = useState(false)
  const [ansage, setAnsage] = useState('')
  const hinzufuegenRef = useRef<HTMLButtonElement>(null)
  const dashboards = useDashboards()
  const speichern = useDashboardSpeichern()
  const toast = useToast()
  const handy = dashboard.istMobil
  const name = dashboardName(dashboard)

  useEffect(() => onGeaendert?.(geaendert), [geaendert, onGeaendert])

  // Verlassen der Seite mit ungespeicherten Änderungen fragt nach; Zeitraum und Jahr (nur die Suche) nicht.
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => geaendert && current.pathname !== next.pathname,
    enableBeforeUnload: geaendert,
    withResolver: true,
  })

  const gewaehlteKachel = entwurf.kacheln.find((k) => k.id === gewaehlt)
  const voll = entwurf.kacheln.length >= kachelRegeln.dashboard.maxKacheln

  function verlauf(richtung: 'zurueck' | 'vor') {
    if (richtung === 'zurueck' ? !kannRueckgaengig : !kannWiederholen) return
    if (richtung === 'zurueck') rueckgaengig()
    else wiederholen()
    setAnsage(richtung === 'zurueck' ? 'Rückgängig gemacht' : 'Wiederholt')
  }

  // Strg+Z / Strg+Y (auch Strg+Umschalt+Z, auf dem Mac ⌘) – außer in Eingabefeldern und offenen Dialogen.
  const verlaufTaste = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || !(e.ctrlKey || e.metaKey) || imEingabefeld(e.target)) return
    if (document.querySelector('[role="alertdialog"], [role="dialog"][aria-modal="true"]')) return
    const taste = e.key.toLowerCase()
    const richtung = taste === 'z' ? (e.shiftKey ? 'vor' : 'zurueck') : taste === 'y' ? 'vor' : undefined
    if (!richtung) return
    e.preventDefault()
    verlauf(richtung)
  })
  useEffect(() => {
    window.addEventListener('keydown', verlaufTaste)
    return () => window.removeEventListener('keydown', verlaufTaste)
  }, [])

  /**
   * Lage oder Größe geändert (Raster, Handy, Tastatur, Dialog); mit `id` wird das Ergebnis angesagt – im Handy der
   * Platz in der Liste, im Raster Spalte, Zeile und Größe.
   */
  function lageAendern(kacheln: Kachel[], id?: string) {
    aendern({ art: 'kacheln', kacheln })
    const layout = id && kacheln.find((k) => k.id === id)?.layout
    if (layout) setAnsage(handy ? platzText(kacheln, id) : lageText(layout))
  }

  /** Dialog schließen; der Fokus geht zurück an die Kachel, deren Einstellungen offen waren. */
  function dialogSchliessen() {
    const id = gewaehlt
    setGewaehlt(undefined)
    if (id)
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(`[data-kachel="${id}"] > button`)?.focus({ preventScroll: true }),
      )
  }

  function kachelLoeschen(id = gewaehlt) {
    if (!id) return
    aendern({ art: 'kachelLoeschen', id })
    setGewaehlt(undefined)
    requestAnimationFrame(() => hinzufuegenRef.current?.focus())
  }

  /** Kopie ans Ende stellen und wählen; der Dialog öffnet mit ihr. */
  function kachelDuplizieren(id: string) {
    const original = entwurf.kacheln.find((k) => k.id === id)
    if (!original || voll) return
    const kopie = kachelKopie(original, entwurf.kacheln)
    aendern({ art: 'kachelHinzu', kachel: kopie })
    setGewaehlt(kopie.id)
  }

  /** Nach einem 409: den Stand des Servers laden und den Entwurf darauf zurücksetzen; der Modus bleibt. */
  async function neuLaden() {
    const { data } = await dashboards.refetch()
    const neu = data?.find((d) => d.id === dashboard.id)
    if (!neu) return onFertig()
    zuruecksetzen(neu)
    setGewaehlt(undefined)
    setServerFehler(undefined)
  }

  function speichernKlick() {
    setServerFehler(undefined)
    speichern.mutate(
      { id: dashboard.id, dashboard: alsSpeichern(entwurf) },
      {
        onSuccess: () => {
          toast.erfolg('Dashboard gespeichert')
          onFertig()
        },
        onError: (f) => {
          if (istApiFehler(f) && f.status === 409)
            toast.fehler('Inzwischen von jemand anderem geändert.', {
              aktion: { text: 'Neu laden', ausfuehren: () => void neuLaden() },
            })
          else if (istApiFehler(f) && f.status === 400) setServerFehler(problemText(f.fehler, f.titel))
          else toast.fehler('Das Dashboard konnte nicht gespeichert werden.')
        },
      },
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <EditorLeiste
        titel={titel}
        umschalter={umschalter}
        anzahlKacheln={entwurf.kacheln.length}
        hinzufuegenRef={hinzufuegenRef}
        onHinzufuegen={() => setKatalogOffen(true)}
        uebersprungeneKacheln={entwurf.basis.uebersprungeneKacheln}
        aenderungen={aenderungen}
        kannRueckgaengig={kannRueckgaengig}
        kannWiederholen={kannWiederholen}
        onRueckgaengig={() => verlauf('zurueck')}
        onWiederholen={() => verlauf('vor')}
        fehler={fehler}
        serverFehler={serverFehler}
        speichertGerade={speichern.isPending}
        onVerwerfen={() => (geaendert ? setFrage('verwerfen') : onFertig())}
        onSpeichern={speichernKlick}
      />
      {/* Ansage nach jeder Änderung von Lage oder Größe per Tastatur oder Panel – auch ohne offenes Panel. */}
      <p aria-live="polite" className="sr-only">
        {ansage}
      </p>
      {entwurf.kacheln.length === 0 && (
        <p className="gedaempft m-0 text-sm">
          Dieses Dashboard hat noch keine Kacheln. Füge über „Kachel hinzufügen“ die erste hinzu.
        </p>
      )}
      {/* Das Handy-Dashboard bearbeitet man im Handy (einspaltig), das Desktop-Dashboard im 12er-Raster. */}
      {handy ? (
        <HandyEditor
          kacheln={entwurf.kacheln}
          gewaehlt={gewaehlt}
          onWahl={setGewaehlt}
          onKacheln={lageAendern}
          umgebung={umgebung}
        />
      ) : (
        <RasterBearbeiten
          kacheln={entwurf.kacheln}
          gewaehlt={gewaehlt}
          onWahl={setGewaehlt}
          onKacheln={lageAendern}
          onDuplizieren={voll ? undefined : kachelDuplizieren}
          onLoeschen={kachelLoeschen}
          onHinzufuegen={voll ? undefined : () => setKatalogOffen(true)}
          umgebung={umgebung}
        />
      )}
      {/* Einstellungen der gewählten Kachel: modaler Dialog mit eigener Vorschau – er verdeckt die Kachel nie. */}
      <KachelDialog
        kachel={gewaehlteKachel}
        kacheln={entwurf.kacheln}
        umgebung={umgebung}
        onAendern={(kachel) => aendern({ art: 'kachelAendern', id: kachel.id, kachel })}
        onKacheln={(kacheln) => lageAendern(kacheln, gewaehlt)}
        handy={handy}
        onLoeschen={() => kachelLoeschen()}
        onDuplizieren={voll || !gewaehlt ? undefined : () => kachelDuplizieren(gewaehlt)}
        onSchliessen={dialogSchliessen}
      />
      <KatalogDialog
        offen={katalogOffen}
        onOffen={setKatalogOffen}
        handy={handy}
        onWahl={(vorlage) => {
          const kachel = neueKachel(vorlage, entwurf.kacheln)
          aendern({ art: 'kachelHinzu', kachel })
          setGewaehlt(kachel.id)
        }}
      />

      <AlertDialog open={frage === 'verwerfen'} onOpenChange={(o) => !o && setFrage(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Änderungen verwerfen?</AlertDialogTitle>
            <AlertDialogDescription>Die ungespeicherten Änderungen am {name} gehen verloren.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Weiter bearbeiten</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: 'gefaehrlich' })} onClick={onFertig}>
              Verwerfen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={blocker.status === 'blocked'} onOpenChange={(o) => !o && blocker.reset?.()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ungespeicherte Änderungen verwerfen?</AlertDialogTitle>
            <AlertDialogDescription>Die Änderungen am {name} sind noch nicht gespeichert.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => blocker.reset?.()}>Weiter bearbeiten</AlertDialogCancel>
            <button type="button" className="btn btn-gefaehrlich" onClick={() => blocker.proceed?.()}>
              Verwerfen und verlassen
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

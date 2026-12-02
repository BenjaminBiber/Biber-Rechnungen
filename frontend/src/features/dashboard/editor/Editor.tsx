import { useBlocker } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { istApiFehler } from '@/api/client'
import { useDashboardLoeschen, useDashboardReihenfolge, useDashboards, useDashboardSpeichern } from '@/api/dashboards'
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
import { alsSpeichern, nameFehler } from './entwurf'
import { EditorLeiste } from './EditorLeiste'
import { KachelPanel, lageText } from './KachelPanel'
import { neueKachel } from './katalog'
import { KatalogDialog } from './KatalogDialog'
import { useDashboardEntwurf } from './useDashboardEntwurf'

const ERST_SPEICHERN = 'Erst speichern oder verwerfen'

/** Problem eines 400: Meldungen je Feld (Name getrennt, weil er am Feld steht), sonst der Titel. */
function problemText(fehler: Record<string, string[]> | undefined, titel: string) {
  const { name, ...rest } = fehler ?? {}
  return { name: name?.join(' '), allgemein: Object.values(rest).flat().join(' ') || (name ? undefined : titel) }
}

/**
 * Bearbeitungsmodus eines Dashboards (nur Desktop, nur Admin). Hält den Entwurf, speichert ihn per `PUT` mit der
 * geladenen Version und beendet den Modus über `onFertig`. Wird per `lazy()` geladen, damit `react-grid-layout` nur
 * im Editor-Chunk liegt.
 */
export default function Editor({
  dashboard,
  umgebung,
  onFertig,
  onGeloescht = onFertig,
}: {
  dashboard: DashboardDefinition
  umgebung: KachelUmgebung
  onFertig: () => void
  /** Nach „Dashboard löschen“: das erste Dashboard wählen und den Modus beenden. */
  onGeloescht?: () => void
}) {
  const { entwurf, aendern, geaendert, fehler, zuruecksetzen } = useDashboardEntwurf(dashboard)
  const [gewaehlt, setGewaehlt] = useState<string>()
  const [serverFehler, setServerFehler] = useState<{ name?: string; allgemein?: string }>({})
  const [frage, setFrage] = useState<'verwerfen' | 'loeschen'>()
  const [katalogOffen, setKatalogOffen] = useState(false)
  const [ansage, setAnsage] = useState('')
  const hinzufuegenRef = useRef<HTMLButtonElement>(null)
  const dashboards = useDashboards()
  const speichern = useDashboardSpeichern()
  const loeschen = useDashboardLoeschen()
  const reihenfolge = useDashboardReihenfolge()
  const toast = useToast()

  // Verlassen der Seite mit ungespeicherten Änderungen fragt nach; Zeitraum und Jahr (nur die Suche) nicht.
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => geaendert && current.pathname !== next.pathname,
    enableBeforeUnload: geaendert,
    withResolver: true,
  })

  const gewaehlteKachel = entwurf.kacheln.find((k) => k.id === gewaehlt)
  const liste = dashboards.data ?? []
  const index = liste.findIndex((d) => d.id === dashboard.id)
  const fehlerName = nameFehler(entwurf.name)

  /** Lage oder Größe geändert (Raster, Tastatur, Panel); mit `id` wird das Ergebnis angesagt. */
  function lageAendern(kacheln: Kachel[], id?: string) {
    aendern({ art: 'kacheln', kacheln })
    const layout = id && kacheln.find((k) => k.id === id)?.layout
    if (layout) setAnsage(lageText(layout))
  }

  function panelSchliessen() {
    const id = gewaehlt
    setGewaehlt(undefined)
    if (id)
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(`[data-kachel="${id}"] > button`)?.focus({ preventScroll: true }),
      )
  }

  function kachelLoeschen() {
    if (!gewaehlt) return
    aendern({ art: 'kachelLoeschen', id: gewaehlt })
    setGewaehlt(undefined)
    requestAnimationFrame(() => hinzufuegenRef.current?.focus())
  }

  /** Nach einem 409: den Stand des Servers laden und den Entwurf darauf zurücksetzen; der Modus bleibt. */
  async function neuLaden() {
    const { data } = await dashboards.refetch()
    const neu = data?.find((d) => d.id === dashboard.id)
    if (!neu) return onFertig()
    zuruecksetzen(neu)
    setGewaehlt(undefined)
    setServerFehler({})
  }

  function speichernKlick() {
    setServerFehler({})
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

  function verschieben(richtung: -1 | 1) {
    const ids = liste.map((d) => d.id)
    const ziel = index + richtung
    if (index < 0 || ziel < 0 || ziel >= ids.length) return
    ;[ids[index], ids[ziel]] = [ids[ziel], ids[index]]
    reihenfolge.mutate(ids, { onError: () => toast.fehler('Die Reihenfolge konnte nicht geändert werden.') })
  }

  function dashboardLoeschen() {
    loeschen.mutate(
      { id: dashboard.id, version: entwurf.basis.version },
      {
        onSuccess: () => {
          toast.erfolg(`Dashboard „${entwurf.basis.name}“ gelöscht`)
          onGeloescht()
        },
        onError: (f) =>
          toast.fehler(
            istApiFehler(f) && f.status === 409
              ? String(f.problem.detail ?? 'Inzwischen von jemand anderem geändert.')
              : 'Das Dashboard konnte nicht gelöscht werden.',
          ),
      },
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <EditorLeiste
        name={entwurf.name}
        nameFehler={fehlerName}
        nameServerFehler={serverFehler.name}
        onName={(name) => {
          aendern({ art: 'name', name })
          if (serverFehler.name) setServerFehler((s) => ({ ...s, name: undefined }))
        }}
        istMobil={entwurf.istMobil}
        mobilGesperrt={entwurf.basis.istMobil}
        onMobil={(istMobil) => aendern({ art: 'mobil', istMobil })}
        anzahlKacheln={entwurf.kacheln.length}
        hinzufuegenRef={hinzufuegenRef}
        onHinzufuegen={() => setKatalogOffen(true)}
        reihenfolgeGrund={
          geaendert ? ERST_SPEICHERN : reihenfolge.isPending ? 'Reihenfolge wird gespeichert' : undefined
        }
        linksGrund={index <= 0 ? 'Schon ganz links' : undefined}
        rechtsGrund={index < 0 || index >= liste.length - 1 ? 'Schon ganz rechts' : undefined}
        onNachLinks={() => verschieben(-1)}
        onNachRechts={() => verschieben(1)}
        loeschenGrund={liste.length <= 1 ? 'Das letzte Dashboard kann nicht gelöscht werden.' : undefined}
        onLoeschen={() => setFrage('loeschen')}
        uebersprungeneKacheln={entwurf.basis.uebersprungeneKacheln}
        geaendert={geaendert}
        fehler={fehler.filter((f) => f !== fehlerName)}
        serverFehler={serverFehler.allgemein}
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
      <RasterBearbeiten
        kacheln={entwurf.kacheln}
        gewaehlt={gewaehlt}
        onWahl={setGewaehlt}
        onKacheln={lageAendern}
        umgebung={umgebung}
      />
      <KachelPanel
        kachel={gewaehlteKachel}
        kacheln={entwurf.kacheln}
        onAendern={(kachel) => aendern({ art: 'kachelAendern', id: kachel.id, kachel })}
        onKacheln={(kacheln) => lageAendern(kacheln, gewaehlt)}
        onLoeschen={kachelLoeschen}
        onSchliessen={panelSchliessen}
        umgebung={umgebung}
      />
      <KatalogDialog
        offen={katalogOffen}
        onOffen={setKatalogOffen}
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
            <AlertDialogDescription>
              Die ungespeicherten Änderungen an „{entwurf.basis.name}“ gehen verloren.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Weiter bearbeiten</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: 'gefaehrlich' })} onClick={onFertig}>
              Verwerfen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={frage === 'loeschen'} onOpenChange={(o) => !o && setFrage(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Dashboard „{entwurf.basis.name}“ löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Das Dashboard und seine Kacheln werden gelöscht. Belege bleiben unberührt.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: 'gefaehrlich' })} onClick={dashboardLoeschen}>
              Dashboard löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={blocker.status === 'blocked'} onOpenChange={(o) => !o && blocker.reset?.()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ungespeicherte Änderungen verwerfen?</AlertDialogTitle>
            <AlertDialogDescription>
              Die Änderungen an „{entwurf.basis.name}“ sind noch nicht gespeichert.
            </AlertDialogDescription>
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

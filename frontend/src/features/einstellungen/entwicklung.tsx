import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useAllesLoeschen } from '@/api/einstellungen'
import { Icon } from '@/components/Icon'
import { useRolle } from '@/components/shell/useRolle'
import { useToast } from '@/components/toast'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Bereich } from './Bereich'
import { Zeile } from './Zeile'

/** Rückfrage vor „Alles löschen“; nach Erfolg geht es zur Anmeldung, dort wartet die Ersteinrichtung. */
function AllesLoeschenDialog({ onSchliessen }: { onSchliessen: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const loeschen = useAllesLoeschen()

  const absenden = () =>
    loeschen.mutateAsync().then(
      async () => {
        toast.erfolg('Alles gelöscht – die Anwendung ist zurückgesetzt')
        await navigate({ to: '/anmelden', replace: true })
      },
      (f: Error) => void toast.fehler(f.message),
    )

  return (
    <AlertDialog open onOpenChange={(offen) => !offen && !loeschen.isPending && onSchliessen()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[20px] bg-rot-flaeche text-rot-text">
              <Icon name="delete_forever" />
            </span>
            <AlertDialogTitle className="pt-2">Wirklich alles löschen?</AlertDialogTitle>
          </div>
        </AlertDialogHeader>
        <AlertDialogDescription className="m-0 text-sm">
          Gelöscht werden alle Belege, Korrespondenten, Artikel, Tags, Einstellungen, Benutzer und das
          Änderungsprotokoll sowie die Dateien in Eingang, Staging, Ablage, Daten und Backup. Danach bist du abgemeldet
          und richtest die Anwendung neu ein.
        </AlertDialogDescription>
        <AlertDialogFooter>
          <Button type="button" onClick={onSchliessen} disabled={loeschen.isPending}>
            Abbrechen
          </Button>
          <Button
            type="button"
            variant="gefaehrlich"
            disabled={loeschen.isPending}
            laedt={loeschen.isPending}
            onClick={() => void absenden()}
          >
            Alles löschen
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/**
 * Bereich „Entwicklung“: nur in der Entwicklungsversion (API in der Umgebung `Development`, z. B. Debug in Rider)
 * und nur für Admins. „Alles löschen“ setzt die Anwendung auf den Stand einer Neuinstallation zurück.
 */
export function EntwicklungBereich() {
  const { istAdmin } = useRolle()
  const [dialogOffen, setDialogOffen] = useState(false)

  return (
    <Bereich titel="Entwicklung">
      {(e) =>
        e.umgebung.entwicklungsversion && istAdmin ? (
          <>
            <p className="gedaempft m-0 text-sm">
              Die API läuft als Entwicklungsversion. Diese Werkzeuge gibt es nur hier, nie im Betrieb.
            </p>
            <Zeile
              titel="Alles löschen"
              beschreibung="Leert Datenbank und Ordner und setzt die Anwendung auf eine Neuinstallation zurück."
            >
              <Button type="button" variant="gefaehrlich" onClick={() => setDialogOffen(true)}>
                <Icon name="delete_forever" />
                Alles löschen
              </Button>
            </Zeile>
            {dialogOffen && <AllesLoeschenDialog onSchliessen={() => setDialogOffen(false)} />}
          </>
        ) : (
          <p className="gedaempft m-0 text-sm">Nur in der Entwicklungsversion für Admins verfügbar.</p>
        )
      }
    </Bereich>
  )
}

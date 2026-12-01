import { useKorrespondent } from '@/api/korrespondenten'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SkelettListe } from '@/components/ui/skelett'
import { KorrespondentFormular } from '@/features/korrespondenten/KorrespondentFormular'

/**
 * „Korrespondent bearbeiten“ aus dem Beleg-Detail: lädt die Stammdaten und öffnet das bekannte Formular.
 * Speichern markiert den Korrespondenten als geprüft (er ist dann nicht mehr „neu“).
 */
export function KorrespondentBearbeitenDialog({
  korrespondentId,
  onSchliessen,
}: {
  korrespondentId: string
  onSchliessen: () => void
}) {
  const { data, isError } = useKorrespondent(korrespondentId)

  if (data) return <KorrespondentFormular korrespondent={data} onSchliessen={onSchliessen} />

  return (
    <Dialog open onOpenChange={(offen) => !offen && onSchliessen()}>
      <DialogContent className="max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Korrespondent bearbeiten</DialogTitle>
        </DialogHeader>
        {isError ? (
          <p role="alert" className="m-0 text-sm text-rot-text">
            Der Korrespondent konnte nicht geladen werden.
          </p>
        ) : (
          <SkelettListe zeilen={6} label="Korrespondent wird geladen" symbol={false} />
        )}
        <DialogFooter>
          <Button onClick={onSchliessen}>Abbrechen</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

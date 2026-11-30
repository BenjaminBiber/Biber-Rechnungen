import { Icon } from '@/components/Icon'
import { useRolle } from '@/components/shell/useRolle'
import { Button } from '@/components/ui/button'
import { useAuslesen } from '../useAuslesen'

/** Hinweis für DI-Belege ohne gespeicherte Antwort; „Erneut auslesen“ nur mit Schreibrecht. */
export function AnalyseFehlt({ belegId }: { belegId: string }) {
  const { darfBearbeiten } = useRolle()
  const { auslesen, laeuft } = useAuslesen(belegId)
  return (
    <div
      role="note"
      aria-label="Analyse fehlt"
      className="flex flex-none items-start gap-3 rounded-lg bg-blau-flaeche p-3 text-[13px] text-text"
    >
      <Icon name="info" className="text-[18px] text-blau-text" />
      <p className="m-0 flex-1">
        Die Antwort von Document Intelligence wurde für diesen Beleg noch nicht gespeichert. Erneut auslesen verbraucht
        DI-Seiten und ersetzt Kopfdaten und Positionen durch das neue Ergebnis.
      </p>
      {darfBearbeiten && (
        <Button size="klein" disabled={laeuft} onClick={() => void auslesen()}>
          Erneut auslesen
        </Button>
      )}
    </div>
  )
}

import { useErneutAuslesen } from '@/api/belege'
import { konfliktText } from '@/api/client'
import { useToast } from '@/components/toast'
import { aenderungenSpeichern } from './offeneAenderungen'

/**
 * „Erneut auslesen“ für das Menü „Weitere Aktionen“ und den Hinweis „Analyse fehlt“: speichert vorher offene
 * Änderungen im Tab „Daten“; gelingt das nicht, wird nicht ausgelesen.
 */
export function useAuslesen(belegId: string) {
  const toast = useToast()
  const erneutAuslesen = useErneutAuslesen()

  async function auslesen() {
    if (!(await aenderungenSpeichern(belegId))) {
      toast.fehler('Nicht erneut ausgelesen: Änderungen im Tab „Daten“ sind nicht gespeichert')
      return
    }
    try {
      await erneutAuslesen.mutateAsync(belegId)
      toast.info('Beleg wird erneut ausgelesen')
    } catch (f) {
      toast.fehler(konfliktText(f) ?? 'Erneut auslesen fehlgeschlagen')
    }
  }

  return { auslesen, laeuft: erneutAuslesen.isPending }
}

import { useEffect } from 'react'
import { useImportVorgang, vorgangFehlt } from '@/api/import'
import { warteschlange, type UploadEintrag } from './uploadWarteschlange'

/** Verfolgt den Import-Vorgang (Polling) und meldet jeden Stand an die Warteschlange. */
export function Verfolgung({ eintrag }: { eintrag: UploadEintrag }) {
  const { data, error } = useImportVorgang((eintrag.vorgang?.id ?? eintrag.vorgangId)!)
  useEffect(() => {
    if (data) warteschlange.vorgangAktualisiert(eintrag.id, data)
  }, [data, eintrag.id])
  const fehlt = !data && vorgangFehlt(error)
  useEffect(() => {
    if (fehlt) warteschlange.vorgangUnbekannt(eintrag.id)
  }, [fehlt, eintrag.id])
  return null
}

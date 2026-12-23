import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { istApiFehler } from '@/api/client'
import { useKategorieAnlegen, useKategorien } from '@/api/tags'
import { Icon } from '@/components/Icon'
import { useToast } from '@/components/toast'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SkelettListe } from '@/components/ui/skelett'
import { kategorieBaum } from '@/lib/kategorien'
import { Option, Suchfeld, useListenNavigation, listeScrollbar } from './gemeinsam'

/** Farbe einer direkt aus der Auswahl angelegten Kategorie (Grau des Designs); ändern lässt sie sich unter Tags & Kategorien. */
const NEUE_KATEGORIE_FARBE = '#9AA4B5'

/**
 * „Kategorie setzen“ (Massenaktion, Beleg-Detail): Einfachauswahl; erneutes Wählen leert.
 * Unterkategorien stehen eingerückt unter ihrer Hauptkategorie; die Suche findet sie auch über deren Namen.
 * Mit `neuAnlegenErlaubt` legt „„Name“ als neue Kategorie anlegen“ (oder Enter ohne Markierung) den eingetippten
 * Namen als Hauptkategorie an und wählt sie gleich.
 */
export function KategorieAuswahl({
  wert,
  onAendern,
  ausloeser,
  leerText = 'Leer lassen = Default des Korrespondenten',
  neuAnlegenErlaubt = false,
}: {
  wert: string | null
  onAendern: (id: string | null) => void
  ausloeser: ReactNode
  leerText?: string
  neuAnlegenErlaubt?: boolean
}) {
  const listId = useId()
  const [offen, setOffen] = useState(false)
  const [suche, setSuche] = useState('')
  const { data } = useKategorien()
  const anlegen = useKategorieAnlegen()
  const toast = useToast()
  const kategorien = data ?? []
  const laedt = data === undefined

  const eingabe = suche.trim()
  const begriff = eingabe.toLocaleLowerCase('de')
  const passt = (name?: string) => name !== undefined && name.toLocaleLowerCase('de').includes(begriff)
  const treffer = kategorieBaum(kategorien).filter(
    ({ kategorie }) => passt(kategorie.name) || passt(kategorien.find((e) => e.id === kategorie.elternId)?.name),
  )
  // Leere oder schon vorhandene Namen (ohne Rücksicht auf Groß-/Kleinschreibung) bieten kein Anlegen an.
  const neuMoeglich =
    neuAnlegenErlaubt && !laedt && eingabe !== '' && !kategorien.some((k) => k.name.toLocaleLowerCase('de') === begriff)

  function waehlen(id: string) {
    onAendern(id === wert ? null : id)
    setOffen(false)
  }

  async function neuAnlegen() {
    if (anlegen.isPending || !neuMoeglich) return
    try {
      const kategorie = await anlegen.mutateAsync({
        name: eingabe,
        farbe: NEUE_KATEGORIE_FARBE,
        euerZeile: null,
        elternId: null,
        matching: { algorithmus: 'Keiner', muster: null, grossKlein: false },
      })
      setSuche('')
      onAendern(kategorie.id)
      setOffen(false)
    } catch (fehler) {
      toast.fehler(istApiFehler(fehler) ? fehler.titel : `Kategorie „${eingabe}“ konnte nicht angelegt werden`)
    }
  }

  const navigation = useListenNavigation(treffer.length + (neuMoeglich ? 1 : 0), (i) =>
    i < treffer.length ? waehlen(treffer[i].kategorie.id) : void neuAnlegen(),
  )

  // Enter ohne markierten Eintrag legt den eingetippten Namen direkt als neue Kategorie an.
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter' && navigation.aktiv < 0 && neuMoeglich) {
      e.preventDefault()
      void neuAnlegen()
      return
    }
    navigation.onKeyDown(e)
  }

  return (
    <Popover open={offen} onOpenChange={setOffen}>
      <PopoverTrigger asChild>{ausloeser}</PopoverTrigger>
      <PopoverContent className="p-3">
        <Suchfeld
          wert={suche}
          onAendern={setSuche}
          platzhalter="Kategorie suchen"
          ladend={anlegen.isPending}
          onKeyDown={onKeyDown}
          listId={listId}
          aktivId={navigation.aktiv >= 0 ? `${listId}-${navigation.aktiv}` : undefined}
        />
        {laedt && <SkelettListe zeilen={4} kompakt label="Kategorien werden geladen" />}
        <div
          id={listId}
          role="listbox"
          aria-label="Kategorien"
          aria-busy={laedt || undefined}
          className={listeScrollbar}
        >
          {treffer.map(({ kategorie, ebene }, i) => (
            <Option
              key={kategorie.id}
              id={`${listId}-${i}`}
              gewaehlt={kategorie.id === wert}
              aktiv={navigation.aktiv === i}
              onWaehlen={() => waehlen(kategorie.id)}
            >
              {ebene > 0 && <span aria-hidden className="w-3 shrink-0" />}
              <span aria-hidden className="size-2.5 rounded-full" style={{ background: kategorie.farbe }} />
              {kategorie.name}
              {kategorie.id === wert && <Icon name="check" className="ml-auto text-akzent-text" label="gewählt" />}
            </Option>
          ))}
          {neuMoeglich && (
            <Option
              id={`${listId}-${treffer.length}`}
              gewaehlt={false}
              aktiv={navigation.aktiv === treffer.length}
              onWaehlen={() => void neuAnlegen()}
            >
              <Icon name="add" />
              {`„${eingabe}“ als neue Kategorie anlegen`}
            </Option>
          )}
        </div>
        <p className="hinweis mt-2 border-t border-linie px-2.5 pt-2">{leerText}</p>
      </PopoverContent>
    </Popover>
  )
}

import { useRef } from 'react'
import { Icon } from '@/components/Icon'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { auswertungsVorlagen, fertigVorlagen, type Vorlage } from './katalog'

function Abschnitt({ titel, vorlagen, onWahl }: { titel: string; vorlagen: Vorlage[]; onWahl: (v: Vorlage) => void }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="m-0 text-sm font-semibold text-text">{titel}</h3>
      <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
        {vorlagen.map((v) => (
          <li key={v.id}>
            <button
              type="button"
              className="flex w-full cursor-pointer items-start gap-3 rounded-button border border-rand bg-karte p-3 text-left text-text hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-akzent"
              onClick={() => onWahl(v)}
            >
              <Icon name={v.icon} className="mt-0.5 text-[20px] text-akzent-text" />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium">{v.titel}</span>
                <span className="text-xs text-gedaempft">{v.beschreibung}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Dialog „Kachel hinzufügen“: Vorlagen für Auswertungen und alle Fertigkacheln. Die Wahl schließt den Dialog. */
export function KatalogDialog({
  offen,
  onOffen,
  onWahl,
  handy = false,
}: {
  offen: boolean
  onOffen: (offen: boolean) => void
  onWahl: (vorlage: Vorlage) => void
  /** Handy-Dashboard: die Kachel landet unten im Handy statt im Raster. */
  handy?: boolean
}) {
  // Nach einer Wahl übernimmt das Panel den Fokus; sonst geht er wie üblich zurück an den Auslöser.
  const gewaehlt = useRef(false)
  function waehlen(vorlage: Vorlage) {
    gewaehlt.current = true
    onWahl(vorlage)
    onOffen(false)
  }
  return (
    <Dialog
      open={offen}
      onOpenChange={(o) => {
        if (o) gewaehlt.current = false
        onOffen(o)
      }}
    >
      <DialogContent
        className="max-w-[640px]"
        onCloseAutoFocus={(e) => {
          if (gewaehlt.current) e.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>Kachel hinzufügen</DialogTitle>
          <DialogDescription>
            Die neue Kachel erscheint unten im {handy ? 'Handy' : 'Raster'} und lässt sich gleich einstellen.
          </DialogDescription>
        </DialogHeader>
        <Abschnitt titel="Auswertungen" vorlagen={auswertungsVorlagen} onWahl={waehlen} />
        <Abschnitt titel="Fertige Kacheln" vorlagen={fertigVorlagen} onWahl={waehlen} />
      </DialogContent>
    </Dialog>
  )
}

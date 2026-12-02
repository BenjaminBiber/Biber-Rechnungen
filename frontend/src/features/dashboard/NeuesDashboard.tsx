import { useId, useState } from 'react'
import { istApiFehler } from '@/api/client'
import { useDashboardAnlegen } from '@/api/dashboards'
import type { DashboardDefinition } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { kachelRegeln } from './regeln'

/** „Neues Dashboard“ (nur Admin): Name eingeben, anlegen (leer, nicht mobil), danach geht es in den Editor. */
export function NeuesDashboard({ onAngelegt }: { onAngelegt: (dashboard: DashboardDefinition) => void }) {
  const [offen, setOffen] = useState(false)
  const [name, setName] = useState('')
  const [fehler, setFehler] = useState<string>()
  const anlegen = useDashboardAnlegen()
  const nameId = useId()
  const fehlerId = useId()
  const { maxNameLaenge } = kachelRegeln.dashboard

  function absenden() {
    if (!name.trim()) return setFehler('Der Name fehlt.')
    anlegen.mutate(
      { name: name.trim(), istMobil: false, version: 0, kacheln: [] },
      {
        onSuccess: (neu) => {
          setOffen(false)
          onAngelegt(neu)
        },
        onError: (f) =>
          setFehler(
            istApiFehler(f)
              ? Object.values(f.fehler ?? {})
                  .flat()
                  .join(' ') || f.titel
              : 'Anlegen fehlgeschlagen.',
          ),
      },
    )
  }

  return (
    <Dialog
      open={offen}
      onOpenChange={(o) => {
        setOffen(o)
        if (o) {
          setName('')
          setFehler(undefined)
        }
      }}
    >
      <DialogTrigger asChild>
        <button type="button" className="btn btn-klein mb-1.5 flex-none">
          <Icon name="add" />
          Neues Dashboard
        </button>
      </DialogTrigger>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            absenden()
          }}
        >
          <DialogHeader>
            <DialogTitle>Neues Dashboard</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-1">
            <label className="label m-0" htmlFor={nameId}>
              Name
            </label>
            <Input
              id={nameId}
              value={name}
              maxLength={maxNameLaenge}
              aria-invalid={fehler ? true : undefined}
              aria-describedby={fehler ? fehlerId : undefined}
              onChange={(e) => {
                setName(e.target.value)
                setFehler(undefined)
              }}
            />
            {fehler && (
              <span id={fehlerId} className="text-xs text-[var(--color-rot-text)]">
                {fehler}
              </span>
            )}
          </div>
          <DialogFooter>
            <button type="button" className="btn" onClick={() => setOffen(false)}>
              Abbrechen
            </button>
            <button type="submit" className="btn btn-primaer" aria-busy={anlegen.isPending || undefined}>
              Anlegen und bearbeiten
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

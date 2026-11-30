import type { ReactNode } from 'react'
import { Icon } from '@/components/Icon'
import { useToast } from '@/components/toast'

/** Klassen für die `<dl>` mit {@link Angabe}n: Titel links, Inhalt rechts. */
export const angabenListe = 'm-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]'

function KopierKnopf({ text, label }: { text: string; label: string }) {
  const toast = useToast()
  async function kopieren() {
    try {
      await navigator.clipboard.writeText(text)
      toast.erfolg('Kopiert')
    } catch {
      toast.fehler('Kopieren nicht möglich')
    }
  }
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => void kopieren()}
      className="inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gedaempft-stark hover:bg-hover"
    >
      <Icon name="content_copy" className="text-[16px]" />
    </button>
  )
}

/** Eine Angabe der Liste; mit `kopieren` steht daneben „<titel> kopieren“. */
export function Angabe({
  titel,
  kopieren,
  children,
}: {
  titel: string
  kopieren?: string | null
  children: ReactNode
}) {
  return (
    <>
      <dt className="text-gedaempft">{titel}</dt>
      <dd className="m-0 flex min-w-0 items-start gap-1">
        <span className="min-w-0 flex-1 break-words">{children}</span>
        {kopieren && <KopierKnopf text={kopieren} label={`${titel} kopieren`} />}
      </dd>
    </>
  )
}

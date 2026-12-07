import { useId, type ComponentProps, type ReactNode, type Ref } from 'react'
import { Icon } from '@/components/Icon'
import { kachelRegeln } from '../regeln'

/** Knopf, der gesperrt seinen Grund nennt (sichtbar als Tooltip, für Screenreader per `aria-describedby`). */
function GrundKnopf({ grund, children, ...props }: { grund?: string } & Omit<ComponentProps<'button'>, 'disabled'>) {
  const id = useId()
  return (
    <>
      <button
        type="button"
        {...props}
        disabled={!!grund}
        title={grund ?? props.title}
        aria-describedby={grund ? id : undefined}
      >
        {children}
      </button>
      {grund && (
        <span id={id} hidden>
          {grund}
        </span>
      )}
    </>
  )
}

/**
 * Kopfzeile des Bearbeitungsmodus über Raster bzw. Handy, alles in einer Zeile: Seitentitel, Umschalter Desktop |
 * Handy, Kachel hinzufügen, Verwerfen und Speichern. Speichern ist ohne
 * Änderung oder mit Fehlern im Entwurf gesperrt; die Fehler stehen als Liste darunter, eine Ablehnung des Servers
 * (400) als Alert.
 */
export function EditorLeiste({
  titel,
  umschalter,
  anzahlKacheln,
  hinzufuegenRef,
  onHinzufuegen,
  uebersprungeneKacheln,
  geaendert,
  fehler,
  serverFehler,
  speichertGerade,
  onVerwerfen,
  onSpeichern,
}: {
  /** Seitentitel (h1) links in der Zeile; die Seite zeigt im Bearbeitungsmodus keinen eigenen Seitenkopf. */
  titel?: string
  /** Umschalter Desktop | Handy, steht neben dem Titel. */
  umschalter?: ReactNode
  anzahlKacheln: number
  hinzufuegenRef?: Ref<HTMLButtonElement>
  onHinzufuegen: () => void
  uebersprungeneKacheln: number
  geaendert: boolean
  fehler: readonly string[]
  serverFehler?: string
  speichertGerade: boolean
  onVerwerfen: () => void
  onSpeichern: () => void
}) {
  const fehlerId = useId()
  const { maxKacheln } = kachelRegeln.dashboard
  const voll = anzahlKacheln >= maxKacheln

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        {titel && <h1 className="m-0 mr-2 text-[22px] font-semibold text-text">{titel}</h1>}
        {umschalter}
        <GrundKnopf
          ref={hinzufuegenRef}
          className="btn"
          grund={voll ? `Höchstens ${maxKacheln} Kacheln je Dashboard.` : undefined}
          onClick={onHinzufuegen}
        >
          <Icon name="add" />
          Kachel hinzufügen
        </GrundKnopf>
        {voll && <span className="hinweis m-0">Höchstens {maxKacheln} Kacheln je Dashboard.</span>}
        <div className="ml-auto flex items-center gap-3">
          <button type="button" className="btn" onClick={onVerwerfen}>
            Verwerfen
          </button>
          <button
            type="button"
            className="btn btn-primaer"
            onClick={onSpeichern}
            disabled={!geaendert || fehler.length > 0 || speichertGerade}
            aria-busy={speichertGerade || undefined}
            aria-describedby={fehler.length > 0 ? fehlerId : undefined}
          >
            <Icon name="check" />
            Speichern
          </button>
        </div>
      </div>

      {uebersprungeneKacheln > 0 && (
        <p className="m-0 flex items-start gap-1.5 text-sm text-[var(--color-orange-text)]">
          <Icon name="warning" className="text-[16px]" />
          {uebersprungeneKacheln === 1
            ? 'Beim Speichern geht eine nicht lesbare Kachel verloren.'
            : `Beim Speichern gehen ${uebersprungeneKacheln} nicht lesbare Kacheln verloren.`}
        </p>
      )}
      {fehler.length > 0 && (
        <ul
          id={fehlerId}
          aria-label="Vor dem Speichern beheben"
          className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-[var(--color-rot-text)]"
        >
          {fehler.map((f) => (
            <li key={f} className="flex items-start gap-1.5">
              <Icon name="error" className="text-[16px]" />
              {f}
            </li>
          ))}
        </ul>
      )}
      {serverFehler && (
        <p role="alert" className="m-0 flex items-start gap-1.5 text-sm text-[var(--color-rot-text)]">
          <Icon name="error" className="text-[16px]" />
          {serverFehler}
        </p>
      )}
    </div>
  )
}

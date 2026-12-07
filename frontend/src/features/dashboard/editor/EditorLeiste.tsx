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

/** Text für den Zähler der ungespeicherten Änderungen. */
export function aenderungenText(anzahl: number): string {
  return anzahl === 1 ? '1 ungespeicherte Änderung' : `${anzahl} ungespeicherte Änderungen`
}

/**
 * Kopfzeile des Bearbeitungsmodus über Raster bzw. Handy, alles in einer Zeile: Seitentitel, Umschalter Desktop |
 * Handy, Kachel hinzufügen, Rückgängig und Wiederholen (auch Strg+Z / Strg+Y, siehe Editor), rechts die Zahl der
 * ungespeicherten Änderungen, Verwerfen und Speichern. Speichern ist ohne Änderung oder mit Fehlern im Entwurf
 * gesperrt; die Fehler stehen als Liste darunter, eine Ablehnung des Servers (400) als Alert.
 */
export function EditorLeiste({
  titel,
  umschalter,
  anzahlKacheln,
  hinzufuegenRef,
  onHinzufuegen,
  uebersprungeneKacheln,
  aenderungen,
  kannRueckgaengig,
  kannWiederholen,
  onRueckgaengig,
  onWiederholen,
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
  /** Schritte seit dem geladenen Stand; 0 = nichts zu speichern. */
  aenderungen: number
  kannRueckgaengig: boolean
  kannWiederholen: boolean
  onRueckgaengig: () => void
  onWiederholen: () => void
  fehler: readonly string[]
  serverFehler?: string
  speichertGerade: boolean
  onVerwerfen: () => void
  onSpeichern: () => void
}) {
  const fehlerId = useId()
  const { maxKacheln } = kachelRegeln.dashboard
  const voll = anzahlKacheln >= maxKacheln
  const verlauf = [
    ['Rückgängig', 'undo', 'Strg+Z', 'Control+Z', kannRueckgaengig, onRueckgaengig],
    ['Wiederholen', 'redo', 'Strg+Y', 'Control+Y', kannWiederholen, onWiederholen],
  ] as const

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
        <div role="group" aria-label="Verlauf" className="flex">
          {verlauf.map(([text, icon, taste, kuerzel, moeglich, ausfuehren], i) => (
            <button
              key={text}
              type="button"
              className={
                i === 0
                  ? 'btn w-9 justify-center rounded-r-none px-0'
                  : 'btn -ml-px w-9 justify-center rounded-l-none px-0'
              }
              aria-label={text}
              aria-keyshortcuts={kuerzel}
              title={`${text} (${taste})`}
              disabled={!moeglich}
              onClick={ausfuehren}
            >
              <Icon name={icon} />
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3">
          {aenderungen > 0 && (
            <span className="flex items-center gap-2 text-sm text-gedaempft-stark">
              <span aria-hidden className="size-1.5 rounded-full bg-[var(--color-orange-text)]" />
              {aenderungenText(aenderungen)}
            </span>
          )}
          <button type="button" className="btn" onClick={onVerwerfen}>
            Verwerfen
          </button>
          <button
            type="button"
            className="btn btn-primaer"
            onClick={onSpeichern}
            disabled={aenderungen === 0 || fehler.length > 0 || speichertGerade}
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

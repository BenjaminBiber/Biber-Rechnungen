import { useId, type ComponentProps, type Ref } from 'react'
import { Icon } from '@/components/Icon'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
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
 * Leiste des Bearbeitungsmodus über dem Raster: Name, Mobil-Markierung, Reihenfolge der Reiter, Kachel hinzufügen,
 * Dashboard löschen, Verwerfen und Speichern. Speichern ist ohne Änderung oder mit Fehlern im Entwurf gesperrt; die
 * Fehler stehen als Liste darunter, eine Ablehnung des Servers (400) als Alert.
 */
export function EditorLeiste({
  name,
  nameFehler,
  nameServerFehler,
  onName,
  istMobil,
  mobilGesperrt,
  onMobil,
  anzahlKacheln,
  hinzufuegenRef,
  onHinzufuegen,
  reihenfolgeGrund,
  linksGrund,
  rechtsGrund,
  onNachLinks,
  onNachRechts,
  loeschenGrund,
  onLoeschen,
  uebersprungeneKacheln,
  geaendert,
  fehler,
  serverFehler,
  speichertGerade,
  onVerwerfen,
  onSpeichern,
}: {
  name: string
  nameFehler?: string
  /** Ablehnung des Namens durch den Server (400, z. B. schon vergeben). */
  nameServerFehler?: string
  onName: (name: string) => void
  istMobil: boolean
  mobilGesperrt: boolean
  onMobil: (istMobil: boolean) => void
  anzahlKacheln: number
  hinzufuegenRef?: Ref<HTMLButtonElement>
  onHinzufuegen: () => void
  reihenfolgeGrund?: string
  linksGrund?: string
  rechtsGrund?: string
  onNachLinks: () => void
  onNachRechts: () => void
  loeschenGrund?: string
  onLoeschen: () => void
  uebersprungeneKacheln: number
  geaendert: boolean
  fehler: readonly string[]
  serverFehler?: string
  speichertGerade: boolean
  onVerwerfen: () => void
  onSpeichern: () => void
}) {
  const nameId = useId()
  const nameFehlerId = useId()
  const mobilId = useId()
  const mobilHinweisId = useId()
  const fehlerId = useId()
  const { maxKacheln, maxNameLaenge } = kachelRegeln.dashboard
  const voll = anzahlKacheln >= maxKacheln

  return (
    <div className="karte flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        <div className="flex min-w-[220px] flex-1 flex-col gap-1">
          <label className="label m-0" htmlFor={nameId}>
            Name
          </label>
          <Input
            id={nameId}
            value={name}
            maxLength={maxNameLaenge}
            aria-invalid={nameFehler || nameServerFehler ? true : undefined}
            aria-describedby={nameFehler || nameServerFehler ? nameFehlerId : undefined}
            onChange={(e) => onName(e.target.value)}
          />
          {(nameFehler || nameServerFehler) && (
            // Die Ablehnung des Servers kommt erst nach dem Klick auf Speichern und wird deshalb angesagt.
            <span
              id={nameFehlerId}
              role={nameFehler ? undefined : 'alert'}
              className="text-xs text-[var(--color-rot-text)]"
            >
              {nameFehler ?? nameServerFehler}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-1 pt-6">
          <div className="flex items-center gap-2">
            <Switch
              id={mobilId}
              checked={istMobil}
              disabled={mobilGesperrt}
              aria-describedby={mobilGesperrt || istMobil ? mobilHinweisId : undefined}
              onCheckedChange={onMobil}
            />
            <label htmlFor={mobilId} className="text-sm">
              Auf dem Handy anzeigen
            </label>
          </div>
          {(mobilGesperrt || istMobil) && (
            <span id={mobilHinweisId} className="hinweis m-0">
              {mobilGesperrt
                ? 'Markiere stattdessen ein anderes Dashboard'
                : 'Das bisherige Handy-Dashboard verliert die Markierung.'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 pt-6" role="group" aria-label="Reihenfolge der Reiter">
          <GrundKnopf
            className="btn btn-klein"
            aria-label="Reiter nach links"
            grund={reihenfolgeGrund ?? linksGrund}
            onClick={onNachLinks}
          >
            <Icon name="arrow_back" />
          </GrundKnopf>
          <GrundKnopf
            className="btn btn-klein"
            aria-label="Reiter nach rechts"
            grund={reihenfolgeGrund ?? rechtsGrund}
            onClick={onNachRechts}
          >
            <Icon name="arrow_forward" />
          </GrundKnopf>
        </div>
        <div className="pt-6">
          <GrundKnopf className="btn btn-klein" grund={loeschenGrund} onClick={onLoeschen}>
            <Icon name="delete" />
            Dashboard löschen
          </GrundKnopf>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-rand pt-3">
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
        <p className="gedaempft m-0 flex flex-1 items-center gap-1.5 text-sm">
          Kacheln am Griff ziehen, an der Ecke unten rechts in der Größe ändern.
        </p>
        <button type="button" className="btn" onClick={onVerwerfen}>
          Verwerfen
        </button>
        <button
          type="button"
          className="btn btn-primaer"
          onClick={onSpeichern}
          disabled={!geaendert || fehler.length > 0 || !!nameFehler || speichertGerade}
          aria-busy={speichertGerade || undefined}
          aria-describedby={fehler.length > 0 ? fehlerId : nameFehler ? nameFehlerId : undefined}
        >
          <Icon name="check" />
          Speichern
        </button>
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

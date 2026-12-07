import { useSystemStatus } from '@/api/dashboard'
import { heute } from '@/lib/heute'
import type { SystemStatusEintrag } from '@/api/typen'
import { KachelStatus, KachelZeile, ZeilenName } from './gemeinsam'
import { KachelHuelle } from './kachel/KachelHuelle'

/** Kurze Namen der Zeilen; der volle Titel steht im Tooltip. */
const namen: Record<string, string> = {
  integritaet: 'Integritätsprüfung',
  backup: 'Datenbank-Backup',
  postfach: 'Postfach',
  eingangsordner: 'Eingangsordner',
}

const farben: Record<SystemStatusEintrag['schweregrad'], string> = {
  Ok: 'var(--color-gedaempft)',
  Info: 'var(--color-gedaempft)',
  Warnung: 'var(--color-orange-text)',
  Fehler: 'var(--color-rot-text)',
}

const uhrzeit = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })
const tagMonat = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Berlin' })
const tagSchluessel = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' })

/** „vor 3 Min.“, „heute 03:00“, „gestern 14:00“ oder „21.11.“. */
export function zeitText(iso: string, jetzt: Date): string {
  const zeit = new Date(iso)
  const minuten = Math.floor((jetzt.getTime() - zeit.getTime()) / 60_000)
  if (minuten >= 0 && minuten < 60) return minuten < 1 ? 'gerade eben' : `vor ${minuten} Min.`
  const tag = tagSchluessel.format(zeit)
  if (tag === tagSchluessel.format(jetzt)) return `heute ${uhrzeit.format(zeit)}`
  if (tag === tagSchluessel.format(new Date(jetzt.getTime() - 86_400_000))) return `gestern ${uhrzeit.format(zeit)}`
  return tagMonat.format(zeit)
}

/** Rechter Wert einer Zeile: Zeitpunkt, beim Eingangsordner die wartenden Dateien. */
function wertText(e: SystemStatusEintrag, jetzt: Date): string | null {
  if (e.zeitpunkt) return zeitText(e.zeitpunkt, jetzt)
  const wartend = /(\d+)\s+(?:Dateien?\s+)?wartend/.exec(e.text)
  return wartend ? `${wartend[1]} wartend` : null
}

/** Status oben rechts: grüner Punkt „Alles in Ordnung“, sonst die Zahl der Fehler bzw. Warnungen. */
function gesamtStatus(eintraege: readonly SystemStatusEintrag[]) {
  const fehler = eintraege.filter((e) => e.schweregrad === 'Fehler').length
  const warnungen = eintraege.filter((e) => e.schweregrad === 'Warnung').length
  if (fehler > 0)
    return (
      <KachelStatus ton="rot" punkt>
        {fehler === 1 ? '1 Fehler' : `${fehler} Fehler`}
      </KachelStatus>
    )
  if (warnungen > 0)
    return (
      <KachelStatus ton="orange" punkt>
        {warnungen === 1 ? '1 Warnung' : `${warnungen} Warnungen`}
      </KachelStatus>
    )
  return (
    <KachelStatus ton="gruen" punkt>
      Alles in Ordnung
    </KachelStatus>
  )
}

/** „Ablage und Sicherung“: Statusmeldungen aus `/api/system/status`, je Meldung eine Zeile, Details im Tooltip. */
export function SystemKarte({ titel = 'Ablage und Sicherung', jetzt = heute() }: { titel?: string; jetzt?: Date }) {
  const status = useSystemStatus()
  const eintraege = status.data ?? []
  return (
    <KachelHuelle
      titel={titel}
      ziel={{ to: '/einstellungen/integritaet' }}
      status={gesamtStatus(eintraege)}
      zustand={status.data ? (eintraege.length ? 'daten' : 'leer') : status.isError ? 'fehler' : 'laedt'}
      leerText="Keine Statusmeldungen."
      fehlerText="Systemstatus konnte nicht geladen werden."
      onErneut={() => void status.refetch()}
      erneutLaeuft={status.isFetching}
    >
      {eintraege.map((e) => {
        const wert = wertText(e, jetzt)
        return (
          <KachelZeile
            key={e.schluessel}
            hinweis={`${e.titel} · ${e.text}`}
            className="py-[13px] hover:bg-transparent"
            links={<ZeilenName>{namen[e.schluessel] ?? e.titel}</ZeilenName>}
            rechts={
              wert || e.schweregrad === 'Warnung' || e.schweregrad === 'Fehler' ? (
                <span className="num flex-none text-[13px]" style={{ color: farben[e.schweregrad] }}>
                  {wert ?? e.schweregrad}
                </span>
              ) : undefined
            }
          />
        )
      })}
    </KachelHuelle>
  )
}

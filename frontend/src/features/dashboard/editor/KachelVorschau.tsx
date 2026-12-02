import { useMemo } from 'react'
import { useAuswertungVorschau } from '@/api/auswertung'
import type {
  AuswertungAbfrage,
  AuswertungKachel as AuswertungDefinition,
  DashboardZeitraum,
  Kachel,
} from '@/api/typen'
import { useEntprellt } from '@/components/auswahl/gemeinsam'
import { AuswertungInhalt } from '../kachel/AuswertungKachel'
import { FertigKachel } from '../kachel/FertigKachel'
import { KachelHuelle } from '../kachel/KachelHuelle'
import { pruefeKachel } from '../regeln'

/** Wartezeit, bis eine geänderte Definition die Vorschau neu rechnet (Tippen im Panel). */
const VORSCHAU_ENTPRELLT_MS = 300

function AuswertungVorschau({
  titel,
  definition,
  zeitraum,
  jahr,
}: {
  titel: string
  definition: AuswertungDefinition
  zeitraum: DashboardZeitraum
  jahr: number
}) {
  const fehler = Object.values(pruefeKachel(definition))[0]
  const abfrage = useMemo<AuswertungAbfrage>(
    () => ({ kachel: definition, zeitraum, jahr }),
    [definition, zeitraum, jahr],
  )
  const entprellt = useEntprellt(abfrage, VORSCHAU_ENTPRELLT_MS)
  const vorschau = useAuswertungVorschau(entprellt, { aktiv: !fehler })

  if (fehler) return <KachelHuelle titel={titel} status="fehler" fehlerText={fehler} />
  return (
    <AuswertungInhalt
      titel={titel}
      definition={entprellt.kachel}
      abfrage={{
        // Das vorige Ergebnis gehört zu einer anderen Definition; bis das neue da ist, lädt die Kachel.
        data: vorschau.isPlaceholderData ? undefined : vorschau.data,
        isError: vorschau.isError,
        isFetching: vorschau.isFetching,
        refetch: vorschau.refetch,
      }}
    />
  )
}

/**
 * Kachel aus dem Entwurf: Fertigkacheln wie gespeichert, Auswertungen über `POST /api/auswertung/abfrage` mit der
 * ungespeicherten Definition. Verletzt die Definition eine Regel, steht der erste Fehler in der Kachel.
 */
export function KachelVorschau({
  kachel,
  zeitraum,
  jahr,
  heute,
}: {
  kachel: Kachel
  zeitraum: DashboardZeitraum
  jahr: number
  heute: Date
}) {
  if (kachel.art === 'Fertig') return <FertigKachel kachel={kachel} jahr={jahr} heute={heute} />
  if (!kachel.auswertung) return <KachelHuelle titel={kachel.titel} status="fehler" />
  return <AuswertungVorschau titel={kachel.titel} definition={kachel.auswertung} zeitraum={zeitraum} jahr={jahr} />
}

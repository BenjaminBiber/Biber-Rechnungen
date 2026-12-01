import { useKachelDaten } from '@/api/dashboards'
import type { DashboardZeitraum, Kachel } from '@/api/typen'
import { anzeigen } from '../anzeigen/registry'
import { kachelSuche } from '../links'
import { KachelHuelle, type KachelStatus } from './KachelHuelle'

/** Auswertungs-Kachel: lädt ihr Ergebnis selbst und zeigt es mit dem Renderer ihrer Anzeigeart. */
export function AuswertungKachel({
  dashboardId,
  version,
  kachel,
  zeitraum,
  jahr,
}: {
  dashboardId: string
  version: number
  kachel: Kachel
  zeitraum: DashboardZeitraum
  jahr: number
}) {
  const definition = kachel.auswertung
  const abfrage = useKachelDaten(
    { dashboardId, kachelId: kachel.id, version, zeitraum, jahr },
    { aktiv: definition != null },
  )
  if (!definition) return <KachelHuelle titel={kachel.titel} status="fehler" />

  const ergebnis = abfrage.data
  const istZahl = definition.anzeige === 'Zahl'
  let status: KachelStatus = 'daten'
  if (!ergebnis) status = abfrage.isError ? 'fehler' : 'laedt'
  else if (!istZahl && ergebnis.zeilen.length === 0) status = 'leer'

  const Anzeige = anzeigen[definition.anzeige]
  // „Gesamt“ hat keine Grenzen; dort sagt die Bezeichnung nichts Neues.
  const zusatz = ergebnis?.zeitraum.von ? <span className="gedaempft">{ergebnis.zeitraum.bezeichnung}</span> : undefined
  return (
    <KachelHuelle
      titel={kachel.titel}
      zusatz={zusatz}
      belege={ergebnis && !istZahl ? kachelSuche(definition, ergebnis.zeitraum) : undefined}
      status={status}
      onErneut={() => void abfrage.refetch()}
      erneutLaeuft={abfrage.isFetching}
      kompakt={istZahl}
    >
      {ergebnis && (
        <>
          <Anzeige titel={kachel.titel} kachel={definition} ergebnis={ergebnis} />
          {ergebnis.hinweise.map((h) => (
            <p key={h} className="gedaempft m-0 text-xs">
              {h}
            </p>
          ))}
        </>
      )}
    </KachelHuelle>
  )
}

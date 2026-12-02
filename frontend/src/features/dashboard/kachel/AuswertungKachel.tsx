import { useKachelDaten } from '@/api/dashboards'
import type { DashboardZeitraum, Kachel } from '@/api/typen'
import { anzeigen } from '../anzeigen/registry'
import { istZeitachse, kachelSuche } from '../links'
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

  // Ein älteres Frontend aus dem Cache kennt eine neue Anzeigeart des Servers nicht: Hinweis nur für diese Kachel.
  const Anzeige = (anzeigen as Partial<Record<string, (typeof anzeigen)[keyof typeof anzeigen]>>)[definition.anzeige]
  if (!Anzeige)
    return (
      <KachelHuelle
        titel={kachel.titel}
        status="fehler"
        fehlerText="Diese Anzeigeart kennt die App noch nicht. Bitte die Seite neu laden."
      />
    )

  const ergebnis = abfrage.data
  const istZahl = definition.anzeige === 'Zahl'
  let status: KachelStatus = 'daten'
  if (!ergebnis) status = abfrage.isError ? 'fehler' : 'laedt'
  else if (!istZahl && ergebnis.zeilen.length === 0) status = 'leer'
  // Zeitachsen sind lückenlos (Monate ohne Belege mit 0): ohne einen Beleg nur ein leeres Achsenkreuz.
  else if (!istZahl && istZeitachse(definition.gruppierung) && ergebnis.anzahlBelege === 0) status = 'leer'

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
      hinweise={ergebnis?.hinweise}
      kompakt={istZahl}
    >
      {ergebnis && <Anzeige titel={kachel.titel} kachel={definition} ergebnis={ergebnis} />}
    </KachelHuelle>
  )
}

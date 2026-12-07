import type { UseQueryResult } from '@tanstack/react-query'
import { useKachelDaten } from '@/api/dashboards'
import type { AuswertungErgebnis, AuswertungKachel as AuswertungDefinition, Kachel } from '@/api/typen'
import { anzeigen } from '../anzeigen/registry'
import { KennzahlKachel } from '../anzeigen/ZahlAnzeige'
import { istZeitachse, kachelSuche } from '../links'
import type { KachelUmgebung } from '../raster/Raster'
import { KachelHuelle, type KachelZustand } from './KachelHuelle'

/** Was die Darstellung von der Abfrage braucht (gespeicherte Kachel oder Vorschau im Editor). */
export type AuswertungAbfrageZustand = Pick<
  UseQueryResult<AuswertungErgebnis>,
  'data' | 'isError' | 'isFetching' | 'refetch'
>

/** Ergebnis einer Auswertung mit dem Renderer ihrer Anzeigeart, samt Lade-, Fehler- und Leerzustand. */
export function AuswertungInhalt({
  titel,
  definition,
  abfrage,
  mobil = false,
}: {
  titel: string
  definition: AuswertungDefinition
  abfrage: AuswertungAbfrageZustand
  mobil?: boolean
}) {
  // Ein älteres Frontend aus dem Cache kennt eine neue Anzeigeart des Servers nicht: Hinweis nur für diese Kachel.
  const Anzeige = (anzeigen as Partial<Record<string, (typeof anzeigen)[keyof typeof anzeigen]>>)[definition.anzeige]
  if (!Anzeige)
    return (
      <KachelHuelle
        titel={titel}
        zustand="fehler"
        fehlerText="Diese Anzeigeart kennt die App noch nicht. Bitte die Seite neu laden."
      />
    )

  const ergebnis = abfrage.data
  let zustand: KachelZustand = 'daten'
  if (!ergebnis) zustand = abfrage.isError ? 'fehler' : 'laedt'

  if (definition.anzeige === 'Zahl')
    return (
      <KennzahlKachel
        titel={titel}
        kachel={definition}
        ergebnis={ergebnis}
        zustand={zustand}
        onErneut={() => void abfrage.refetch()}
        erneutLaeuft={abfrage.isFetching}
        mobil={mobil}
      />
    )

  if (ergebnis && ergebnis.zeilen.length === 0) zustand = 'leer'
  // Zeitachsen sind lückenlos (Monate ohne Belege mit 0): ohne einen Beleg nur ein leeres Achsenkreuz.
  else if (ergebnis && istZeitachse(definition.gruppierung) && ergebnis.anzahlBelege === 0) zustand = 'leer'

  return (
    <KachelHuelle
      titel={titel}
      ziel={ergebnis ? { to: '/belege', search: kachelSuche(definition, ergebnis.zeitraum) } : undefined}
      // „Gesamt“ hat keine Grenzen; dort sagt die Bezeichnung nichts Neues.
      status={
        ergebnis?.zeitraum.von ? (
          <span className="text-[var(--color-gedaempft)]">{ergebnis.zeitraum.bezeichnung}</span>
        ) : undefined
      }
      zustand={zustand}
      onErneut={() => void abfrage.refetch()}
      erneutLaeuft={abfrage.isFetching}
      hinweise={ergebnis?.hinweise}
    >
      {ergebnis && <Anzeige titel={titel} kachel={definition} ergebnis={ergebnis} />}
    </KachelHuelle>
  )
}

/** Auswertungs-Kachel: lädt ihr Ergebnis selbst und zeigt es mit dem Renderer ihrer Anzeigeart. */
export function AuswertungKachel({
  dashboardId,
  version,
  kachel,
  umgebung,
}: {
  dashboardId: string
  version: number
  kachel: Kachel
  umgebung: KachelUmgebung
}) {
  const definition = kachel.auswertung
  const { zeitraum, jahr, stichtag } = umgebung
  const abfrage = useKachelDaten(
    { dashboardId, kachelId: kachel.id, version, zeitraum, jahr, stichtag },
    { aktiv: definition != null },
  )
  if (!definition) return <KachelHuelle titel={kachel.titel} zustand="fehler" />
  return <AuswertungInhalt titel={kachel.titel} definition={definition} abfrage={abfrage} mobil={umgebung.mobil} />
}

import type { ReactNode } from 'react'
import { useDashboard } from '@/api/dashboard'
import type { Dashboard, DashboardZeitraum, FertigKachel as FertigArt, Kachel } from '@/api/typen'
import { DiVerbrauchKarte } from '../DiVerbrauchKarte'
import { OffenKarte } from '../OffenKarte'
import { PreisaenderungenKarte } from '../PreisaenderungenKarte'
import { SkontoKarte } from '../SkontoKarte'
import { SystemKarte } from '../SystemKarte'
import { VorsteuerKarte } from '../VorsteuerKarte'
import { ZuPruefenKarte } from '../ZuPruefenKarte'
import { KachelHuelle } from './KachelHuelle'

type Inhalt = (p: { titel: string; daten: Dashboard; jahr: number; heute: Date }) => ReactNode

/** Karte je Fertigkachel; alle lesen aus demselben `GET /api/dashboard` (eine Anfrage für alle Kacheln). */
const karten: Record<Exclude<FertigArt, 'AblageUndSicherung'>, Inhalt> = {
  ZuPruefenListe: ({ titel, daten }) => (
    <ZuPruefenKarte titel={titel} anzahl={daten.zuPruefen.anzahl} eintraege={daten.zuPruefenListe} />
  ),
  OffenUndUeberfaellig: ({ titel, daten }) => (
    <OffenKarte
      titel={titel}
      offen={daten.offen}
      ueberfaellig={daten.ueberfaellig}
      wirdEingezogen={daten.wirdEingezogen}
      eintraege={daten.offeneBelege}
    />
  ),
  Skonto: ({ titel, daten, heute }) => <SkontoKarte titel={titel} skonto={daten.skonto} heute={heute} />,
  Preisaenderungen: ({ titel, daten }) => <PreisaenderungenKarte titel={titel} eintraege={daten.preisaenderungen} />,
  Vorsteuer: ({ titel, daten, jahr }) =>
    daten.vorsteuer ? (
      <VorsteuerKarte titel={titel} vorsteuer={daten.vorsteuer} jahr={jahr} />
    ) : (
      <KachelHuelle titel={titel} zustand="leer" leerText="Keine Vorsteuer – es gilt die Kleinunternehmer-Regelung." />
    ),
  DiVerbrauch: ({ titel, daten }) => <DiVerbrauchKarte titel={titel} verbrauch={daten.diVerbrauch} />,
}

/**
 * Zeitraum für `GET /api/dashboard`: Er wirkt dort nur auf die Kosten-Kennzahl, die keine Fertigkarte zeigt. Ein fester
 * Wert hält den Query-Key für alle Fertigkacheln gleich (eine Anfrage) und erspart beim Umschalten neue Anfragen.
 */
export const FERTIG_ZEITRAUM: DashboardZeitraum = 'Jahr'

/** Fertigkachel aus dem Katalog; „Ablage und Sicherung“ lädt den Systemstatus selbst. */
export function FertigKachel({ kachel, jahr, heute }: { kachel: Kachel; jahr: number; heute: Date }) {
  if (kachel.fertig === 'AblageUndSicherung') return <SystemKarte titel={kachel.titel} />
  return <DashboardFertigKachel kachel={kachel} jahr={jahr} heute={heute} />
}

function DashboardFertigKachel({ kachel, jahr, heute }: { kachel: Kachel; jahr: number; heute: Date }) {
  const dashboard = useDashboard({ zeitraum: FERTIG_ZEITRAUM, jahr })
  const karte = kachel.fertig ? karten[kachel.fertig as keyof typeof karten] : undefined
  if (!karte) return <KachelHuelle titel={kachel.titel} zustand="fehler" />
  if (!dashboard.data)
    return (
      <KachelHuelle
        titel={kachel.titel}
        zustand={dashboard.isError ? 'fehler' : 'laedt'}
        onErneut={() => void dashboard.refetch()}
        erneutLaeuft={dashboard.isFetching}
      />
    )
  // Beim Wechsel des Jahres bleiben die alten Zahlen stehen, bis die neuen da sind.
  return <>{karte({ titel: kachel.titel, daten: dashboard.data, jahr, heute })}</>
}

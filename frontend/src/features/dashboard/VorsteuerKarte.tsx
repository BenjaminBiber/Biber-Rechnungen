import type { Vorsteuer } from '@/api/typen'
import { formatEuro } from '@/lib/format'
import { DashboardKarte, KachelStatus } from './gemeinsam'

const zeitraumText: Record<Vorsteuer['zeitraum'], string> = {
  Monatlich: 'je Monat',
  Quartalsweise: 'je Quartal',
  Jaehrlich: 'je Jahr',
}

/** „Vorsteuer <Jahr>“ je UStVA-Zeitraum (Umsatzsteuer-Voranmeldung); ohne Vorsteuer (Kleinunternehmer) nichts. */
export function VorsteuerKarte({
  titel = 'Vorsteuer',
  vorsteuer,
  jahr,
}: {
  titel?: string
  vorsteuer: Vorsteuer | null | undefined
  jahr: number
}) {
  if (vorsteuer == null) return null
  return (
    <DashboardKarte
      titel={`${titel} ${jahr}`}
      erklaerung="Vorsteuer aus den Eingangsrechnungen je Voranmeldungszeitraum."
      status={<KachelStatus ton="gedaempft">{zeitraumText[vorsteuer.zeitraum]}</KachelStatus>}
    >
      {vorsteuer.zeilen.map((z) => (
        <div
          key={z.bezeichnung}
          className="flex justify-between gap-3 border-t border-[var(--color-linie)] py-2.5 text-sm"
        >
          <span className="font-medium">{z.bezeichnung}</span>
          <span className="num">{formatEuro(z.betrag)}</span>
        </div>
      ))}
      <div className="flex justify-between gap-3 border-t border-[var(--color-rand)] py-2.5 text-sm font-semibold">
        <span>Summe</span>
        <span className="num">{formatEuro(vorsteuer.summe)}</span>
      </div>
    </DashboardKarte>
  )
}

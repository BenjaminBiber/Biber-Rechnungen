import { createFileRoute } from '@tanstack/react-router'
import { DashboardSeite } from '@/features/dashboard/DashboardSeite'
import type { DashboardZeitraum } from '@/features/dashboard/gemeinsam'
import { MobilDashboard } from '@/features/dashboard/MobilDashboard'
import { wahlAus, zeitraumArten, type ZeitraumWahl } from '@/features/dashboard/zeitraum'
import { heute as heuteDatum } from '@/lib/heute'
import { useIstMobil } from '@/lib/useIstMobil'

type DashboardSuche = { zeitraum?: DashboardZeitraum; jahr?: number; monat?: number }

export const Route = createFileRoute('/_app/')({
  validateSearch: (suche: Record<string, unknown>): DashboardSuche => {
    const zeitraum = zeitraumArten.find((z) => z === suche.zeitraum)
    const jahr = Number(suche.jahr)
    const monat = Number(suche.monat)
    return {
      ...(zeitraum ? { zeitraum } : {}),
      ...(Number.isInteger(jahr) && jahr > 1900 ? { jahr } : {}),
      ...(Number.isInteger(monat) && monat >= 1 && monat <= 12 ? { monat } : {}),
    }
  },
  component: DashboardRoute,
})

/** Zeitraum aus der URL (Standard: der laufende Monat); künftige Zeiträume werden auf heute begrenzt. */
function DashboardRoute() {
  const suche = Route.useSearch()
  const navigate = Route.useNavigate()
  const istMobil = useIstMobil()
  const heute = heuteDatum()
  const wahl = wahlAus(suche, heute)
  const waehlen = (w: ZeitraumWahl) =>
    void navigate({
      search: { zeitraum: w.zeitraum, jahr: w.jahr, monat: w.monat },
    })
  if (istMobil) return <MobilDashboard wahl={wahl} onWahl={waehlen} heute={heute} />
  return <DashboardSeite wahl={wahl} onWahl={waehlen} heute={heute} />
}

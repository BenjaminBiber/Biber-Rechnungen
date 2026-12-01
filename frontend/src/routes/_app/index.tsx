import { createFileRoute } from '@tanstack/react-router'
import { DashboardSeite } from '@/features/dashboard/DashboardSeite'
import type { DashboardZeitraum } from '@/features/dashboard/gemeinsam'
import { MobilDashboard } from '@/features/dashboard/MobilDashboard'
import { useIstMobil } from '@/lib/useIstMobil'

/** `dashboard`: ID des gewählten Reiters; eine unbekannte ID zeigt das erste Dashboard. */
type DashboardSuche = { zeitraum?: DashboardZeitraum; jahr?: number; dashboard?: string }

const zeitraeume: DashboardZeitraum[] = ['Monat', 'Quartal', 'Jahr']

export const Route = createFileRoute('/_app/')({
  validateSearch: (suche: Record<string, unknown>): DashboardSuche => {
    const zeitraum = zeitraeume.find((z) => z === suche.zeitraum)
    const jahr = Number(suche.jahr)
    const dashboard = typeof suche.dashboard === 'string' && suche.dashboard ? suche.dashboard : undefined
    return {
      ...(zeitraum ? { zeitraum } : {}),
      ...(Number.isInteger(jahr) && jahr > 1900 ? { jahr } : {}),
      ...(dashboard ? { dashboard } : {}),
    }
  },
  component: DashboardRoute,
})

function DashboardRoute() {
  const suche = Route.useSearch()
  const navigate = Route.useNavigate()
  const istMobil = useIstMobil()
  const jahr = suche.jahr ?? new Date().getFullYear()
  if (istMobil) return <MobilDashboard jahr={jahr} />
  return (
    <DashboardSeite
      zeitraum={suche.zeitraum ?? 'Jahr'}
      jahr={jahr}
      dashboardId={suche.dashboard}
      onWahl={(wahl) => void navigate({ search: (alt) => ({ ...alt, ...wahl }) })}
    />
  )
}

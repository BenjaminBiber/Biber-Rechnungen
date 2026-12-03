import { act, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { dashboardIds, kachelIds } from '@/mocks/fixtures/ids'
import { useDashboardSpeichern, useDashboards, useKachelDaten } from './dashboards'
import { erwarteDaten, renderMitQuery } from './testHilfe'

describe('Dashboard-Hooks', () => {
  it('useDashboards liefert genau zwei: zuerst Desktop, dann Handy', async () => {
    const { result } = renderMitQuery(() => useDashboards())
    const liste = await erwarteDaten(() => result.current)
    expect(liste.map((d) => [d.id, d.istMobil])).toEqual([
      [dashboardIds.ueberblick, false],
      [dashboardIds.mobil, true],
    ])
  })

  it('useDashboardSpeichern schreibt die Kacheln, erhöht die Version und erneuert die Liste', async () => {
    const { result } = renderMitQuery(() => ({ liste: useDashboards(), speichern: useDashboardSpeichern() }))
    await erwarteDaten(() => result.current.liste)
    const neu = await act(() =>
      result.current.speichern.mutateAsync({ id: dashboardIds.mobil, dashboard: { version: 1, kacheln: [] } }),
    )
    expect(neu).toMatchObject({ id: dashboardIds.mobil, istMobil: true, version: 2, kacheln: [] })
    await waitFor(() => expect(result.current.liste.data?.[1].kacheln).toEqual([]))
  })

  it('useDashboardSpeichern meldet 409 bei veralteter Version', async () => {
    const { result } = renderMitQuery(() => useDashboardSpeichern())
    const fehler = await act(() =>
      result.current
        .mutateAsync({ id: dashboardIds.ueberblick, dashboard: { version: 99, kacheln: [] } })
        .catch((e: unknown) => e),
    )
    expect(fehler).toMatchObject({ status: 409 })
  })

  it('useKachelDaten rechnet eine Auswertungs-Kachel', async () => {
    const { result } = renderMitQuery(() =>
      useKachelDaten({
        dashboardId: dashboardIds.ueberblick,
        kachelId: kachelIds.kosten,
        version: 1,
        zeitraum: 'Monat',
        jahr: 2026,
      }),
    )
    const ergebnis = await erwarteDaten(() => result.current)
    expect(ergebnis.zeilen[0].schluessel).toBe('gesamt')
  })

  it('useKachelDaten meldet 404 für eine Fertigkachel', async () => {
    const { result } = renderMitQuery(() =>
      useKachelDaten({ dashboardId: dashboardIds.ueberblick, kachelId: kachelIds.skonto, version: 1 }),
    )
    await waitFor(() => expect(result.current.error).toMatchObject({ status: 404 }))
  })
})

import { act, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { dashboardIds, kachelIds } from '@/mocks/fixtures/ids'
import {
  useDashboardAnlegen,
  useDashboardLoeschen,
  useDashboardReihenfolge,
  useDashboardSpeichern,
  useDashboards,
  useKachelDaten,
} from './dashboards'
import { erwarteDaten, renderMitQuery } from './testHilfe'
import type { DashboardSpeichern } from './typen'

const leer: DashboardSpeichern = { name: 'Neu', istMobil: false, version: 0, kacheln: [] }

describe('Dashboard-Hooks', () => {
  it('useDashboards liefert Überblick und Mobil, genau eines mobil', async () => {
    const { result } = renderMitQuery(() => useDashboards())
    const liste = await erwarteDaten(() => result.current)
    expect(liste.map((d) => d.name)).toEqual(['Überblick', 'Mobil'])
    expect(liste.filter((d) => d.istMobil)).toHaveLength(1)
  })

  it('useDashboardAnlegen hängt an und erneuert die Liste', async () => {
    const { result } = renderMitQuery(() => ({ liste: useDashboards(), anlegen: useDashboardAnlegen() }))
    await erwarteDaten(() => result.current.liste)
    const neu = await act(() => result.current.anlegen.mutateAsync(leer))
    expect(neu.reihenfolge).toBe(2)
    await waitFor(() => expect(result.current.liste.data).toHaveLength(3))
  })

  it('useDashboardSpeichern meldet 409 bei veralteter Version', async () => {
    const { result } = renderMitQuery(() => useDashboardSpeichern())
    const fehler = await act(() =>
      result.current
        .mutateAsync({ id: dashboardIds.ueberblick, dashboard: { ...leer, name: 'Überblick', version: 99 } })
        .catch((e: unknown) => e),
    )
    expect(fehler).toMatchObject({ status: 409 })
  })

  it('useDashboardLoeschen gibt Mobil weiter und verweigert das letzte Dashboard', async () => {
    const { result } = renderMitQuery(() => useDashboardLoeschen())
    await act(() => result.current.mutateAsync({ id: dashboardIds.mobil, version: 1 }))
    // „Überblick“ ist jetzt mobil und hat Version 2.
    const fehler = await act(() =>
      result.current.mutateAsync({ id: dashboardIds.ueberblick, version: 2 }).catch((e: unknown) => e),
    )
    expect(fehler).toMatchObject({ status: 409 })
  })

  it('useDashboardReihenfolge sortiert um und verlangt alle IDs', async () => {
    const { result } = renderMitQuery(() => ({ liste: useDashboards(), reihenfolge: useDashboardReihenfolge() }))
    await erwarteDaten(() => result.current.liste)
    await act(() => result.current.reihenfolge.mutateAsync([dashboardIds.mobil, dashboardIds.ueberblick]))
    await waitFor(() => expect(result.current.liste.data?.map((d) => d.name)).toEqual(['Mobil', 'Überblick']))
    const fehler = await act(() =>
      result.current.reihenfolge.mutateAsync([dashboardIds.mobil]).catch((e: unknown) => e),
    )
    expect(fehler).toMatchObject({ status: 400 })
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

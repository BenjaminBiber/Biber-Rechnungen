import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DashboardKarte } from './gemeinsam'

/** jsdom misst nichts: Höhen und der ResizeObserver kommen aus dem Test. */
function hoehen(inhalt: number, platz: number) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(inhalt)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(platz)
}

describe('DashboardKarte', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('macht den Inhalt zum erreichbaren Scrollbereich, wenn er höher ist als sein Platz', () => {
    hoehen(400, 274)
    render(
      <DashboardKarte titel="Skonto">
        <p>Inhalt</p>
      </DashboardKarte>,
    )
    const bereich = screen.getByRole('group', { name: 'Skonto' })
    expect(bereich).toHaveAttribute('tabindex', '0')
    expect(bereich).toHaveAttribute('data-scrollt')
    expect(bereich).toContainElement(screen.getByText('Inhalt'))
    // Die Überschrift steht außerhalb und bleibt beim Scrollen stehen.
    expect(bereich).not.toContainElement(screen.getByRole('heading', { name: 'Skonto' }))
  })

  it('lässt den Inhalt unauffällig, wenn er passt: kein Tab-Stopp, keine Rolle', () => {
    hoehen(274, 274)
    render(
      <DashboardKarte titel="Skonto">
        <p>Inhalt</p>
      </DashboardKarte>,
    )
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    const bereich = screen.getByText('Inhalt').parentElement!
    expect(bereich).not.toHaveAttribute('tabindex')
    expect(bereich).not.toHaveAttribute('data-scrollt')
  })
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Kachel, KachelArt } from './kacheln'
import { KachelEbene } from './KachelEbene'

function kachel(schluessel: string, gewaehlt = false, art: KachelArt = 'feld'): Kachel {
  return {
    schluessel,
    art,
    gewaehlt,
    farbe: 'rot',
    punkte: [
      { x: 0.62, y: 0.18 },
      { x: 0.82, y: 0.18 },
      { x: 0.82, y: 0.2 },
      { x: 0.62, y: 0.2 },
    ],
  }
}

const ebene = () => screen.getByTestId('kachel-ebene')
const polygon = (schluessel: string) => ebene().querySelector(`[data-kachel="${schluessel}"]`)!

describe('KachelEbene', () => {
  it('zeichnet normierte Polygone im Raum 0..1 über das ganze Blatt', () => {
    render(<KachelEbene kacheln={[kachel('feld:InvoiceId')]} ueber={null} onWaehlen={vi.fn()} onUeber={vi.fn()} />)
    expect(ebene()).toHaveAttribute('viewBox', '0 0 1 1')
    expect(ebene()).toHaveAttribute('preserveAspectRatio', 'none')
    expect(ebene()).toHaveAttribute('aria-hidden', 'true')
    expect(ebene()).toHaveClass('absolute', 'inset-0', 'size-full')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('points', '0.62,0.18 0.82,0.18 0.82,0.2 0.62,0.2')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('fill', 'var(--color-rot-text)')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('stroke', 'var(--color-rot-text)')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('fill-opacity', '0.18')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('stroke-width', '1.5')
    expect(polygon('feld:InvoiceId')).toHaveAttribute('vector-effect', 'non-scaling-stroke')
    expect(polygon('feld:InvoiceId')).not.toHaveAttribute('data-gewaehlt')
  })

  it('hebt Auswahl und Mauszeiger hervor und zieht den Umriss der Auswahl obenauf', () => {
    render(
      <KachelEbene
        kacheln={[kachel('feld:Items[1]', true), kachel('feld:Items[1].Amount')]}
        ueber="feld:Items[1].Amount"
        onWaehlen={vi.fn()}
        onUeber={vi.fn()}
      />,
    )
    expect(polygon('feld:Items[1]')).toHaveAttribute('data-gewaehlt', 'true')
    expect(polygon('feld:Items[1]')).toHaveAttribute('fill-opacity', '0.38')
    expect(polygon('feld:Items[1]')).toHaveAttribute('stroke-width', '2.5')
    expect(polygon('feld:Items[1].Amount')).toHaveAttribute('data-ueber', 'true')
    expect(polygon('feld:Items[1].Amount')).toHaveAttribute('fill-opacity', '0.3')

    const umrisse = ebene().querySelectorAll('[data-umriss]')
    expect([...umrisse].map((u) => u.getAttribute('data-umriss'))).toEqual(['feld:Items[1]'])
    expect(umrisse[0]).toHaveAttribute('fill', 'none')
    expect(umrisse[0].parentElement).toHaveAttribute('pointer-events', 'none')
    expect(ebene().lastElementChild).toBe(umrisse[0].parentElement)
  })

  it('meldet Klick und Mauszeiger mit dem Schlüssel der Kachel', async () => {
    const nutzer = userEvent.setup()
    const onWaehlen = vi.fn()
    const onUeber = vi.fn()
    render(
      <KachelEbene
        kacheln={[kachel('zelle:0:5', false, 'zelle')]}
        ueber={null}
        onWaehlen={onWaehlen}
        onUeber={onUeber}
      />,
    )
    expect(polygon('zelle:0:5')).toHaveAttribute('stroke-width', '0.5')

    await nutzer.hover(polygon('zelle:0:5'))
    expect(onUeber).toHaveBeenLastCalledWith('zelle:0:5')
    await nutzer.click(polygon('zelle:0:5'))
    expect(onWaehlen).toHaveBeenCalledExactlyOnceWith('zelle:0:5')
    await nutzer.unhover(ebene())
    expect(onUeber).toHaveBeenLastCalledWith(null)
  })
})

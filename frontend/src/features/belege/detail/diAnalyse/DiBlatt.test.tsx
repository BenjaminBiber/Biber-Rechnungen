import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DiBlatt } from './DiBlatt'

vi.mock('react-pdf', () => import('../testHilfe').then((m) => m.reactPdfMock))

const grundwerte = {
  url: '/api/belege/b/dateien/d?inline=true',
  pdf: true,
  alt: 'Original 2026-48817',
  seite: 1,
  verhaeltnis: 1.5,
  breite: 400,
  onSeiten: vi.fn(),
}

const px = (el: HTMLElement, eigenschaft: 'width' | 'height') => parseFloat(el.style[eigenschaft])

describe('DiBlatt', () => {
  it('legt Seite und Ebene im Seitenverhältnis der Analyse übereinander', () => {
    render(
      <DiBlatt {...grundwerte} drehung={0}>
        <svg data-testid="ebene" />
      </DiBlatt>,
    )
    expect(px(screen.getByTestId('di-blatt'), 'width')).toBe(400)
    expect(px(screen.getByTestId('di-blatt'), 'height')).toBe(600)
    const inhalt = screen.getByTestId('di-blatt-inhalt')
    expect(px(inhalt, 'width')).toBe(400)
    expect(px(inhalt, 'height')).toBe(600)
    expect(inhalt.style.transform).toBe('translate(-50%, -50%) rotate(0deg)')
    expect(inhalt).toContainElement(screen.getByTestId('ebene'))
    expect(inhalt).toContainElement(screen.getByTestId('pdf-seite'))
    expect(screen.getByTestId('pdf-seite')).toHaveAttribute('data-breite', '400')
  })

  it('dreht Seite und Ebene gemeinsam per CSS und belegt den gedrehten Platz', () => {
    render(
      <DiBlatt {...grundwerte} drehung={90}>
        <svg data-testid="ebene" />
      </DiBlatt>,
    )
    expect(px(screen.getByTestId('di-blatt'), 'width')).toBe(400)
    expect(px(screen.getByTestId('di-blatt'), 'height')).toBeCloseTo(266.67, 1)
    const inhalt = screen.getByTestId('di-blatt-inhalt')
    expect(px(inhalt, 'width')).toBeCloseTo(266.67, 1)
    expect(px(inhalt, 'height')).toBeCloseTo(400, 5)
    expect(inhalt.style.transform).toBe('translate(-50%, -50%) rotate(90deg)')
    expect(inhalt).toHaveAttribute('data-drehung', '90')
    // Gedreht wird nur der Container; react-pdf bekommt keine Drehung.
    expect(screen.getByTestId('pdf-seite')).not.toHaveAttribute('data-drehung')
  })

  it('streckt ein Bild auf die Blattgröße', () => {
    render(<DiBlatt {...grundwerte} pdf={false} url="/foto.jpg" drehung={0} />)
    const bild = screen.getByRole('img', { name: 'Original 2026-48817' })
    expect(bild).toHaveAttribute('src', '/foto.jpg')
    expect(bild).toHaveClass('size-full')
    expect(screen.queryByTestId('pdf-seite')).not.toBeInTheDocument()
  })
})

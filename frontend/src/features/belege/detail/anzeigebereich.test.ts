import { describe, expect, it } from 'vitest'
import { blattBreite, zoomBegrenzen } from './anzeigebereich'

describe('Anzeigebereich', () => {
  it('begrenzt den Zoom auf 50 bis 300 %', () => {
    expect(zoomBegrenzen(20)).toBe(50)
    expect(zoomBegrenzen(125)).toBe(125)
    expect(zoomBegrenzen(400)).toBe(300)
  })

  it('passt die Blattbreite in den Bereich ein (höchstens 820, mindestens 120 px) und zoomt sie', () => {
    expect(blattBreite(2000, 100)).toBe(820)
    expect(blattBreite(500, 100)).toBe(468)
    expect(blattBreite(500, 150)).toBe(702)
    expect(blattBreite(100, 100)).toBe(120)
  })
})

import { useEffect, type RefObject } from 'react'

/**
 * Macht den Inhalt einer Kachel zum erreichbaren Scrollbereich, sobald er höher ist als sein Platz: Tab-Stopp,
 * Rolle `group` mit der Überschrift der Kachel als Name und `data-scrollt` (für Stylesheet und Tests). Passt der
 * Inhalt, bleibt das Element unauffällig – kein zusätzlicher Tab-Stopp je Kachel.
 *
 * Die Attribute werden direkt am DOM gesetzt: Sie hängen an gemessenen Höhen, nicht an Daten, und sollen die Kachel
 * nicht neu rendern. Geprüft wird bei jeder Größenänderung und wenn Inhalt nachlädt (das ändert die Höhe des
 * Bereichs selbst nicht, deshalb zusätzlich der MutationObserver).
 */
export function useScrollbereich(ref: RefObject<HTMLElement | null>, titelId: string) {
  useEffect(() => {
    const bereich = ref.current
    if (!bereich || typeof ResizeObserver === 'undefined') return
    const pruefen = () => {
      const scrollt = bereich.scrollHeight > bereich.clientHeight + 1
      if (scrollt === bereich.hasAttribute('data-scrollt')) return
      bereich.toggleAttribute('data-scrollt', scrollt)
      if (scrollt) {
        bereich.tabIndex = 0
        bereich.setAttribute('role', 'group')
        bereich.setAttribute('aria-labelledby', titelId)
      } else {
        bereich.removeAttribute('tabindex')
        bereich.removeAttribute('role')
        bereich.removeAttribute('aria-labelledby')
      }
    }
    const groesse = new ResizeObserver(pruefen)
    groesse.observe(bereich)
    const dom = new MutationObserver(pruefen)
    dom.observe(bereich, { childList: true, subtree: true, characterData: true })
    pruefen()
    return () => {
      groesse.disconnect()
      dom.disconnect()
    }
  }, [ref, titelId])
}

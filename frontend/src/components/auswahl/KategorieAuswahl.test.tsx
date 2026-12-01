import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { db } from '@/mocks/db'
import { kategorien } from '@/mocks/fixtures/tags'
import { KategorieAuswahl } from './KategorieAuswahl'
import { renderAuswahl } from './testHilfe'

function oeffnen(wert: string | null = null, neuAnlegenErlaubt = false) {
  const onAendern = vi.fn()
  const ergebnis = renderAuswahl(
    <KategorieAuswahl
      wert={wert}
      onAendern={onAendern}
      neuAnlegenErlaubt={neuAnlegenErlaubt}
      ausloeser={<button type="button">Kategorie</button>}
    />,
  )
  return { ...ergebnis, onAendern }
}

async function suchen(nutzer: ReturnType<typeof oeffnen>['nutzer'], text: string) {
  await nutzer.click(screen.getByRole('button', { name: 'Kategorie' }))
  await screen.findAllByRole('option')
  await nutzer.type(screen.getByRole('combobox'), text)
}

describe('KategorieAuswahl', () => {
  it('wählt eine Kategorie und schließt', async () => {
    const { nutzer, onAendern } = oeffnen()
    await nutzer.click(screen.getByRole('button', { name: 'Kategorie' }))
    await nutzer.click(await screen.findByRole('option', { name: kategorien[1].name }))
    expect(onAendern).toHaveBeenCalledWith(kategorien[1].id)
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
  })

  it('markiert die gewählte Kategorie; erneutes Wählen leert', async () => {
    const { nutzer, onAendern } = oeffnen(kategorien[0].id)
    await nutzer.click(screen.getByRole('button', { name: 'Kategorie' }))
    const option = await screen.findByRole('option', { name: /gewählt/ })
    expect(option).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Leer lassen = Default des Korrespondenten')).toBeInTheDocument()
    await nutzer.click(option)
    expect(onAendern).toHaveBeenCalledWith(null)
  })

  it('filtert über die Suche und wählt per Tastatur', async () => {
    const { nutzer, onAendern } = oeffnen()
    await nutzer.click(screen.getByRole('button', { name: 'Kategorie' }))
    await screen.findAllByRole('option')
    await nutzer.type(screen.getByRole('combobox', { name: 'Kategorie suchen' }), 'fahr')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await nutzer.keyboard('{ArrowDown}{Enter}')
    expect(onAendern).toHaveBeenCalledWith(kategorien.find((k) => k.name === 'Fahrzeug')!.id)
  })

  it('zeigt Unterkategorien unter der Hauptkategorie und findet sie über deren Namen', async () => {
    const fahrzeug = kategorien.find((k) => k.name === 'Fahrzeug')!
    db.kategorien = db.kategorien.map((k) => (k.name === 'Hardware' ? { ...k, elternId: fahrzeug.id } : k))
    const { nutzer } = oeffnen()
    await nutzer.click(screen.getByRole('button', { name: 'Kategorie' }))
    const namen = (await screen.findAllByRole('option')).map((o) => o.textContent)
    expect(namen.indexOf('Hardware')).toBe(namen.indexOf('Fahrzeug') + 1)
    await nutzer.type(screen.getByRole('combobox', { name: 'Kategorie suchen' }), 'fahr')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Fahrzeug', 'Hardware'])
  })

  describe('neu anlegen', () => {
    it('legt die eingetippte Kategorie an, wählt sie und schließt', async () => {
      const { nutzer, onAendern } = oeffnen(null, true)
      await suchen(nutzer, '  Bewirtung ')
      await nutzer.click(screen.getByRole('option', { name: '„Bewirtung“ als neue Kategorie anlegen' }))

      await waitFor(() => expect(onAendern).toHaveBeenCalledTimes(1))
      const neu = db.kategorien.find((k) => k.name === 'Bewirtung')
      expect(neu).toBeDefined()
      expect(neu!.elternId ?? null).toBeNull()
      expect(onAendern).toHaveBeenCalledWith(neu!.id)
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    })

    it('Enter ohne Markierung legt den Namen an', async () => {
      const { nutzer, onAendern } = oeffnen(null, true)
      await suchen(nutzer, 'Porto{Enter}')
      await waitFor(() => expect(onAendern).toHaveBeenCalledWith(db.kategorien.find((k) => k.name === 'Porto')!.id))
    })

    it('bietet bei schon vorhandenem Namen (auch anders geschrieben) kein Anlegen an', async () => {
      const { nutzer, onAendern } = oeffnen(null, true)
      const anzahl = db.kategorien.length
      await suchen(nutzer, kategorien[1].name.toLocaleUpperCase('de'))
      expect(screen.queryByRole('option', { name: /als neue Kategorie anlegen/ })).not.toBeInTheDocument()
      await nutzer.keyboard('{Enter}')
      expect(db.kategorien).toHaveLength(anzahl)
      expect(onAendern).not.toHaveBeenCalled()
    })

    it('bietet bei leerer Eingabe kein Anlegen an', async () => {
      const { nutzer } = oeffnen(null, true)
      await suchen(nutzer, '   ')
      expect(screen.queryByRole('option', { name: /als neue Kategorie anlegen/ })).not.toBeInTheDocument()
    })

    it('ohne neuAnlegenErlaubt gibt es keine Anlage-Option', async () => {
      const { nutzer, onAendern } = oeffnen()
      await suchen(nutzer, 'Bewirtung{Enter}')
      expect(screen.queryByRole('option')).not.toBeInTheDocument()
      expect(onAendern).not.toHaveBeenCalled()
    })
  })
})

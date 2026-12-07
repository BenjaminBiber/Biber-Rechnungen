import { expect, test } from '@playwright/test'
import { ADMIN_SITZUNG } from '../hilfen/system'

test.use({ storageState: ADMIN_SITZUNG })

type Layout = { x: number; y: number; b: number; h: number }
type GespeichertesDashboard = {
  id: string
  istMobil: boolean
  version: number
  kacheln: { titel: string; layout: Layout }[]
}

/** Jede Vorlage des Katalogs: Das echte Backend muss alle annehmen (der Mock der Frontend-Tests prüft Kacheln nicht). */
const vorlagen = [
  'Kennzahl',
  'Verlauf pro Monat',
  'Verlauf als Linie',
  'Verteilung',
  'Rangliste',
  'Tabelle',
  'Zu prüfen',
  'Offen und überfällig',
  'Skonto',
  'Ablage und Sicherung',
  'Preisänderungen',
  'Vorsteuer',
  'Document Intelligence',
]

/** Das Desktop- bzw. Handy-Dashboard, wie es der Server gerade hat. */
async function gespeichert(request: import('@playwright/test').APIRequestContext, istMobil = false) {
  const alle = (await (await request.get('/api/dashboards')).json()) as GespeichertesDashboard[]
  expect(alle.map((d) => d.istMobil)).toEqual([false, true])
  return alle.find((d) => d.istMobil === istMobil)!
}

test('Editor: alle Vorlagen ins Desktop-Dashboard, speichern, neu laden, Handy umsortieren, zurücksetzen', async ({
  page,
}) => {
  const desktopVorher = await gespeichert(page.request)
  const handyVorher = await gespeichert(page.request, true)
  const anzahl = desktopVorher.kacheln.length

  try {
    await page.goto('/')
    await page.getByRole('button', { name: 'Dashboard anpassen' }).click()
    const umschalter = page.getByRole('group', { name: 'Dashboard' })
    await expect(umschalter.getByRole('button', { name: 'Desktop' })).toHaveAttribute('aria-pressed', 'true')

    // Zwei Knöpfe „Kachel hinzufügen“: in der Leiste oben und als Fläche am Ende des Rasters.
    const hinzufuegen = page.getByRole('button', { name: 'Kachel hinzufügen' }).first()
    // Jede neue Kachel öffnet ihre Einstellungen in einem modalen Dialog.
    const dialog = page.getByRole('dialog', { name: 'Kachel bearbeiten' })
    for (const [nr, vorlage] of vorlagen.entries()) {
      await hinzufuegen.click()
      const katalog = page.getByRole('dialog', { name: 'Kachel hinzufügen' })
      await katalog.getByRole('button', { name: new RegExp(`^${vorlage}`) }).click()
      await expect(katalog).toBeHidden()
      await expect(dialog.getByLabel('Titel')).toBeFocused()
      // Der Dialog der letzten Kachel bleibt offen: Titel ändern, breiter machen.
      if (nr < vorlagen.length - 1) {
        await dialog.getByRole('button', { name: 'Fertig' }).click()
        await expect(dialog).toBeHidden()
      }
    }
    await expect(page.locator('.raster-bearbeiten [data-kachel]')).toHaveCount(anzahl + vorlagen.length)

    // „Document Intelligence“ ist eine Fertigkachel: ohne Reiter, Position und Größe stehen direkt unter dem Titel.
    await dialog.getByLabel('Titel').fill('Texterkennung')
    await dialog.getByRole('button', { name: 'Breiter' }).click()
    await expect(page.locator('main p[aria-live="polite"]')).toContainText('Breite')
    await dialog.getByRole('button', { name: 'Fertig' }).click()
    await expect(dialog).toBeHidden()
    // Mit ungespeicherten Änderungen sperrt der Umschalter.
    await expect(umschalter.getByRole('button', { name: 'Handy' })).toBeDisabled()

    await page.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(page.getByText('Dashboard gespeichert')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Dashboard anpassen' })).toBeVisible()

    const desktop = await gespeichert(page.request)
    expect(desktop.kacheln).toHaveLength(anzahl + vorlagen.length)
    expect(desktop.kacheln.map((k) => k.titel)).toContain('Texterkennung')

    // Nach dem Neuladen: dieselben Kacheln an denselben Plätzen.
    await page.reload()
    await expect(page.locator('[data-kachel]')).toHaveCount(anzahl + vorlagen.length)
    await expect(page.getByRole('heading', { name: 'Texterkennung' })).toBeVisible()
    expect((await gespeichert(page.request)).kacheln).toEqual(desktop.kacheln)
    // Keine Kachel im Fehlerzustand: Jede Auswertung der Vorlagen rechnet auch im echten Backend.
    await expect(page.getByText('konnte nicht geladen werden')).toHaveCount(0)

    // Handy-Dashboard: im Handy die erste Kachel per Tastatur einen Platz nach unten, speichern.
    await page.getByRole('button', { name: 'Dashboard anpassen' }).click()
    await umschalter.getByRole('button', { name: 'Handy' }).click()
    const handy = page.getByRole('figure', { name: 'Handy' })
    const erste = handy.getByRole('button', { name: /^Kachel .+ bearbeiten$/ }).first()
    const titel = (await erste.getAttribute('aria-label'))!
    await erste.focus()
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('main p[aria-live="polite"]')).toHaveText(`Platz 2 von ${handyVorher.kacheln.length}`)
    await page.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(page.getByText('Dashboard gespeichert')).toBeVisible()
    const handyNachher = await gespeichert(page.request, true)
    expect(handyNachher.version).toBe(handyVorher.version + 1)
    expect(
      [...handyNachher.kacheln]
        .sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x)
        .map((k) => `Kachel ${k.titel} bearbeiten`)[1],
    ).toBe(titel)
  } finally {
    // Aufräumen über die API: beide Dashboards wieder auf ihre Kacheln von vorher.
    for (const [istMobil, vorher] of [
      [false, desktopVorher],
      [true, handyVorher],
    ] as const) {
      const jetzt = await gespeichert(page.request, istMobil)
      const antwort = await page.request.put(`/api/dashboards/${jetzt.id}`, {
        data: { version: jetzt.version, kacheln: vorher.kacheln },
      })
      expect(antwort.status()).toBe(200)
    }
  }
})

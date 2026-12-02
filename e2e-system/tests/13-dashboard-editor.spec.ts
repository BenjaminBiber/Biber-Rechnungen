import { expect, test } from '@playwright/test'
import { ADMIN_SITZUNG } from '../hilfen/system'

test.use({ storageState: ADMIN_SITZUNG })

type Layout = { x: number; y: number; b: number; h: number }
type GespeichertesDashboard = { id: string; name: string; kacheln: { titel: string; layout: Layout }[] }

const NAME = 'Editor-Probe'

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

async function gespeichert(request: import('@playwright/test').APIRequestContext) {
  const alle = (await (await request.get('/api/dashboards')).json()) as GespeichertesDashboard[]
  return alle.find((d) => d.name === NAME)
}

test('Editor: Dashboard anlegen, alle Vorlagen hinzufügen, verschieben, speichern, neu laden, löschen', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Neues Dashboard' }).click()
  const anlegen = page.getByRole('dialog', { name: 'Neues Dashboard' })
  await anlegen.getByLabel('Name').fill(NAME)
  await anlegen.getByRole('button', { name: 'Anlegen und bearbeiten' }).click()

  // Das neue Dashboard ist gewählt und gleich im Bearbeitungsmodus.
  const hinzufuegen = page.getByRole('button', { name: 'Kachel hinzufügen' })
  await expect(hinzufuegen).toBeVisible()
  for (const vorlage of vorlagen) {
    await hinzufuegen.click()
    const katalog = page.getByRole('dialog', { name: 'Kachel hinzufügen' })
    await katalog.getByRole('button', { name: new RegExp(`^${vorlage}`) }).click()
    await expect(katalog).toBeHidden()
  }
  await expect(page.locator('[data-kachel]')).toHaveCount(vorlagen.length)

  // Die zuletzt hinzugefügte Kachel ist gewählt: Titel ändern, breiter machen.
  const panel = page.getByRole('dialog', { name: 'Kachel bearbeiten' })
  await panel.getByLabel('Titel').fill('Texterkennung')
  await panel.getByRole('button', { name: 'Breiter' }).click()
  await expect(page.locator('main p[aria-live="polite"]')).toContainText('Breite')

  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.getByText('Dashboard gespeichert')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Bearbeiten' })).toBeVisible()

  const vorher = await gespeichert(page.request)
  expect(vorher?.kacheln).toHaveLength(vorlagen.length)
  expect(vorher!.kacheln.map((k) => k.titel)).toContain('Texterkennung')

  // Nach dem Neuladen: derselbe Reiter, dieselben Kacheln an denselben Plätzen.
  await page.reload()
  await expect(page.getByRole('tab', { name: NAME })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('[data-kachel]')).toHaveCount(vorlagen.length)
  await expect(page.getByRole('heading', { name: 'Texterkennung' })).toBeVisible()
  expect((await gespeichert(page.request))?.kacheln).toEqual(vorher!.kacheln)
  // Keine Kachel im Fehlerzustand: Jede Auswertung der Vorlagen rechnet auch im echten Backend.
  await expect(page.getByText('konnte nicht geladen werden')).toHaveCount(0)

  // Aufräumen über die Oberfläche: löschen, der Reiter verschwindet.
  await page.getByRole('button', { name: 'Bearbeiten' }).click()
  await page.getByRole('button', { name: 'Dashboard löschen' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Dashboard löschen' }).click()
  await expect(page.getByRole('tab', { name: NAME })).toHaveCount(0)
  expect(await gespeichert(page.request)).toBeUndefined()
})

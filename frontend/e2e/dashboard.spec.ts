import { expect, type Page, test } from '@playwright/test'

const karten = [
  'Gesamtkosten pro Monat',
  'Top-Korrespondenten',
  'Offen und überfällig',
  'Skonto',
  'Ablage und Sicherung',
  'Preisänderungen',
  'Vorsteuer',
  'Document Intelligence',
]

async function scrolltNichtHorizontal(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBeLessThanOrEqual(0)
}

test.describe('Dashboard', () => {
  test.skip(({ isMobile }) => isMobile, 'mobil: e2e/mobil.spec.ts')

  test('lädt „Überblick“ mit allen Kacheln', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Überblick' })).toHaveAttribute('aria-selected', 'true')
    for (const titel of ['Kosten', 'Kosten im Jahr', 'Offen', 'Überfällig', 'Inbox', 'Zu prüfen']) {
      await expect(page.getByRole('link', { name: new RegExp(`^${titel}:\\s?\\d`) })).toBeVisible()
    }
    for (const titel of karten) {
      await expect(page.getByRole('heading', { level: 2, name: titel, exact: true })).toBeVisible()
    }
    await expect(page.getByRole('heading', { level: 2, name: /^Zu prüfen \d/ })).toBeVisible()
  })

  test('Reiter wechseln, Neuladen behält den Reiter, unbekannter Wert fällt zurück', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await page.getByRole('tab', { name: /^Mobil/ }).click()
    await expect(page).toHaveURL(/dashboard=/)
    await page.reload()
    await expect(page.getByRole('tab', { name: /^Mobil/ })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('heading', { level: 2, name: 'Skonto' })).toHaveCount(0)

    await page.goto('/?jahr=2026&dashboard=unbekannt')
    await expect(page.getByRole('tab', { name: 'Überblick' })).toHaveAttribute('aria-selected', 'true')
  })

  test('Klick auf „Zu prüfen“ führt zur gefilterten Belegliste', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await page.getByRole('link', { name: /^Zu prüfen:\s?\d/ }).click()
    await expect(page).toHaveURL(/\/belege\?ansicht=ZuPruefen$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Zu prüfen' })).toBeVisible()
  })

  test('Klick auf einen Balken öffnet die Belegliste des Monats', async ({ page }) => {
    await page.goto('/?jahr=2026')
    const kachel = page.locator('section', { has: page.getByRole('heading', { name: 'Gesamtkosten pro Monat' }) })
    const balken = kachel.locator('.recharts-bar-rectangle path').last()
    await expect(balken).toBeVisible()
    await balken.click()
    await expect(page).toHaveURL(/\/belege\?von=2026-\d\d-01&bis=2026-\d\d-\d\d/)
  })

  test('hat bei 1440 px keine horizontale Bildlaufleiste', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await expect(page.getByRole('heading', { level: 2, name: 'Preisänderungen' })).toBeVisible()
    await scrolltNichtHorizontal(page)
  })
})

import { expect, test } from '@playwright/test'
import { ADMIN_SITZUNG } from '../hilfen/system'

test.use({ storageState: ADMIN_SITZUNG })

type Kennzahl = { anzahl: number; betrag?: number | null }
type FestesDashboard = { offen: Kennzahl; ueberfaellig: Kennzahl; inbox: Kennzahl; zuPruefen: Kennzahl; kostenJahr: Kennzahl }

const euro = (betrag: number) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(betrag).replace(/\s/g, '\\s')

test('„Überblick“ zeigt dieselben Zahlen wie das feste Dashboard; Reiter bleibt nach Neuladen', async ({ page }) => {
  const jahr = new Date().getFullYear()
  const fest = (await (
    await page.request.get('/api/dashboard', { params: { zeitraum: 'Jahr', jahr } })
  ).json()) as FestesDashboard

  await page.goto(`/?jahr=${jahr}&zeitraum=Jahr`)
  await expect(page.getByRole('tab', { name: 'Überblick' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('link', { name: new RegExp(`^Inbox:\\s?${fest.inbox.anzahl}$`) })).toBeVisible()
  await expect(page.getByRole('link', { name: new RegExp(`^Zu prüfen:\\s?${fest.zuPruefen.anzahl}$`) })).toBeVisible()
  await expect(page.getByRole('link', { name: new RegExp(`^Offen:\\s?${euro(fest.offen.betrag ?? 0)}`) })).toBeVisible()
  await expect(
    page.getByRole('link', { name: new RegExp(`^Überfällig:\\s?${euro(fest.ueberfaellig.betrag ?? 0)}`) }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: new RegExp(`^Kosten im Jahr:\\s?${euro(fest.kostenJahr.betrag ?? 0)}`) }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Document Intelligence' })).toBeVisible()

  await page.getByRole('tab', { name: /^Mobil/ }).click()
  await expect(page).toHaveURL(/dashboard=/)
  await page.reload()
  await expect(page.getByRole('tab', { name: /^Mobil/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('heading', { level: 2, name: 'Gesamtkosten pro Monat' })).toBeVisible()
})

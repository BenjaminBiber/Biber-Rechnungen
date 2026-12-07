import { expect, test } from '@playwright/test'
import {
  ADMIN_SITZUNG,
  aufVorgaengeWarten,
  belegLesen,
  einfachesPdf,
  einstellungenSetzen,
  hochladen,
  testdatei,
  vorgaenge,
} from '../hilfen/system'
import { eingangAblegen, eingangDateien } from '../hilfen/werkzeug'

test.use({ storageState: ADMIN_SITZUNG })

test('Datei in den Eingangsordner → Beleg entsteht, Eingang ist danach leer', async ({ page }) => {
  await einstellungenSetzen(page.request, 'ordner', { pollingSekunden: 5, stabilSekunden: 1 })
  const bekannte = new Set((await vorgaenge(page.request)).map((v) => v.id))

  eingangAblegen('scanner-ordner.pdf', await einfachesPdf('Ordner-Import E2E'))

  const [vorgang] = await aufVorgaengeWarten(page.request, (v) => !bekannte.has(v.id) && v.quelle === 'Ordner', 1)
  expect(vorgang.status).toBe('Fertig')
  expect(vorgang.dateiname).toBe('scanner-ordner.pdf')
  expect((await belegLesen(page.request, vorgang.belegId!)).id).toBe(vorgang.belegId)
  expect(eingangDateien()).toEqual([])
})

test('foto.heic hochladen → abgelehnt mit Meldung und Benachrichtigung in der Glocke', async ({ page }) => {
  // Im Dialog „Hochladen“ wird das Format schon im Browser abgelehnt …
  await page.goto('/hochladen')
  await page.getByLabel('Dateien auswählen').setInputFiles({ name: 'foto.heic', mimeType: 'image/heic', buffer: testdatei('foto.heic') })
  await expect(page.getByText('Format nicht unterstützt. Erlaubt sind PDF, XML, PNG, JPG und TIFF.')).toBeVisible()

  // … am Upload-Endpunkt (wie bei Clients ohne diese Prüfung) entsteht ein abgelehnter Vorgang mit Benachrichtigung.
  const [vorgang] = await hochladen(page.request, { name: 'foto.heic', inhalt: testdatei('foto.heic') })
  expect(vorgang.status).toBe('Abgelehnt')

  await page.goto('/')
  await page.getByRole('button', { name: /^Benachrichtigungen, \d+ ungelesen$/ }).click()
  const glocke = page.getByRole('dialog', { name: 'Benachrichtigungen' })
  await expect(glocke.getByText('Import abgelehnt').first()).toBeVisible()
  await expect(glocke.getByText(/foto\.heic/).first()).toBeVisible()
})

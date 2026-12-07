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
    for (const titel of ['Kosten', 'Kosten im Jahr', 'Offen', 'Überfällig', 'Inbox', 'Zu prüfen']) {
      await expect(page.getByRole('link', { name: new RegExp(`^${titel}:\\s?\\d`) })).toBeVisible()
    }
    for (const titel of karten) {
      await expect(page.getByRole('heading', { level: 2, name: titel, exact: true })).toBeVisible()
    }
    // Die Liste „Zu prüfen“ (die Kennzahl gleichen Namens ist ein Link, keine Überschrift).
    await expect(page.getByRole('heading', { level: 2, name: 'Zu prüfen', exact: true })).toBeVisible()
  })

  test('Handy-Dashboard nur im Bearbeiten über den Umschalter Desktop | Handy', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await expect(page.getByRole('link', { name: /^Kosten im Jahr:/ })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Dashboard' })).toHaveCount(0)

    await page.getByRole('button', { name: 'Dashboard anpassen' }).click()
    const umschalter = page.getByRole('group', { name: 'Dashboard' })
    await expect(umschalter.getByRole('button', { name: 'Desktop' })).toHaveAttribute('aria-pressed', 'true')
    await umschalter.getByRole('button', { name: 'Handy' }).click()
    const handy = page.getByRole('figure', { name: 'Handy' })
    await expect(handy).toBeVisible()
    await expect(handy.getByRole('button', { name: /^Kachel .+ bearbeiten$/ })).toHaveCount(6)
    await expect(page.getByRole('heading', { level: 2, name: 'Skonto' })).toHaveCount(0)
  })

  test('Klick auf „Zu prüfen“ führt zur gefilterten Belegliste', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await page.getByRole('link', { name: /^Zu prüfen:\s?\d/ }).click()
    await expect(page).toHaveURL(/\/belege\?ansicht=ZuPruefen$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Zu prüfen' })).toBeVisible()
  })

  test('Klick auf einen Balken öffnet die Belegliste genau dieses Monats', async ({ page }) => {
    await page.goto('/?jahr=2026')
    const kachel = page.locator('section', { has: page.getByRole('heading', { name: 'Gesamtkosten pro Monat' }) })
    // Der Balken über der Beschriftung „Nov“: dieselbe x-Position, ein Stück oberhalb der Achse.
    const beschriftung = kachel.locator('.recharts-xAxis-tick-labels text', { hasText: /^Nov$/ })
    await expect(beschriftung).toBeVisible()
    const kasten = (await beschriftung.boundingBox())!
    await page.mouse.click(kasten.x + kasten.width / 2, kasten.y - 30)
    await expect(page).toHaveURL(/\/belege\?von=2026-11-01&bis=2026-11-30&richtung=Eingang$/)
  })

  test('Klick auf die Achsenbeschriftung navigiert nicht', async ({ page }) => {
    await page.goto('/?jahr=2026')
    const kachel = page.locator('section', { has: page.getByRole('heading', { name: 'Gesamtkosten pro Monat' }) })
    // Erst warten, bis die Balken stehen; sonst könnte ein späterer Klick zufällig „nichts“ tun.
    await expect(kachel.locator('.recharts-bar-rectangle path').first()).toBeVisible()
    await kachel.locator('.recharts-xAxis-tick-labels text', { hasText: /^Jan$/ }).click()
    await kachel.locator('.recharts-xAxis-tick-labels text', { hasText: /^Mär$/ }).click()
    await page.waitForTimeout(300)
    await expect(page).toHaveURL(/\/\?jahr=2026$/)
    // Das Diagramm ist aria-hidden; recharts darf darin keinen Tab-Stopp anlegen (accessibilityLayer aus).
    await expect(kachel.locator('[aria-hidden="true"] [tabindex="0"]')).toHaveCount(0)
  })

  test('hat bei 1440 px keine horizontale Bildlaufleiste', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await expect(page.getByRole('heading', { level: 2, name: 'Preisänderungen' })).toBeVisible()
    await scrolltNichtHorizontal(page)
  })

  test('12er-Raster: jede Kachel hat genau die gespeicherte Höhe, im „Überblick“ scrollt bei 1440 px nichts', async ({
    page,
  }) => {
    await page.goto('/?jahr=2026')
    await expect(page.getByRole('heading', { level: 2, name: 'Preisänderungen' })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    // Höhe aus dem gespeicherten Layout: h Zeilen zu 56 px und h − 1 Abstände zu 16 px.
    await expect
      .poll(() =>
        page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('[data-raster] [data-kachel]'))
            .map((k) => {
              const h = Number(k.style.getPropertyValue('--raster-zeile').split('span ')[1])
              return { titel: k.querySelector('h2')?.textContent, soll: h * 56 + (h - 1) * 16, ist: k.offsetHeight }
            })
            .filter((k) => k.soll !== k.ist),
        ),
      )
      .toEqual([])
    await expect(page.locator('[data-raster] [data-kachel]')).toHaveCount(15)
    await expect(page.locator('[data-kachel-inhalt][data-scrollt]')).toHaveCount(0)
  })

  test('zu hoher Inhalt scrollt in der Kachel, die Überschrift bleibt stehen; per Tastatur erreichbar', async ({
    page,
  }) => {
    // Im Standard-Layout passt alles; deshalb bekommt „Offen und überfällig“ hier künstlich mehr Zeilen.
    await page.goto('/?jahr=2026')
    const kachel = page.locator('[data-kachel]', {
      has: page.getByRole('heading', { level: 2, name: 'Offen und überfällig' }),
    })
    await expect(kachel.getByRole('link').nth(1)).toBeVisible()
    await kachel.locator('[data-kachel-inhalt]').evaluate((inhalt) => {
      const zeilen = Array.from(inhalt.children)
      for (let i = 0; i < 3; i++) for (const zeile of zeilen) inhalt.append(zeile.cloneNode(true))
    })
    const bereich = kachel.getByRole('group', { name: 'Offen und überfällig' })
    await expect(bereich).toHaveAttribute('tabindex', '0')
    expect(await kachel.evaluate((k) => (k as HTMLElement).offsetHeight)).toBe(5 * 56 + 4 * 16)

    // Lage der Überschrift in der Kachel (die Seite selbst darf beim Fokussieren scrollen).
    const ueberschrift = () =>
      kachel.evaluate((k) => k.querySelector('h2')!.getBoundingClientRect().y - k.getBoundingClientRect().y)
    const vorher = await ueberschrift()
    await bereich.focus()
    await page.keyboard.press('End')
    await expect.poll(() => bereich.evaluate((b) => b.scrollTop)).toBeGreaterThan(0)
    expect(await ueberschrift()).toBe(vorher)
    await scrolltNichtHorizontal(page)
  })

  test('kompaktes Raster (1024 px): Kacheln wachsen mit dem Inhalt, nichts scrollt', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 })
    await page.goto('/?jahr=2026')
    await expect(page.getByRole('heading', { level: 2, name: 'Preisänderungen' })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    // Die sechs Kennzahlen sind Links ohne Inhaltsbereich; die übrigen neun Kacheln haben einen.
    await expect(page.locator('[data-kachel]')).toHaveCount(15)
    await expect(page.locator('[data-kachel-inhalt]')).toHaveCount(9)
    await expect(page.locator('[data-kachel-inhalt][data-scrollt]')).toHaveCount(0)
  })

  // Kleine Laptops mit offener Seitenleiste: Beträge, Kacheltitel samt Zusatz und die Rangliste dürfen nicht gekürzt sein.
  for (const breite of [1024, 1190, 1200, 1280, 1366, 1440]) {
    test(`„Überblick“ bei ${breite} px: nichts abgeschnitten, kein horizontaler Überlauf`, async ({ page }) => {
      await page.setViewportSize({ width: breite, height: 900 })
      await page.goto('/?jahr=2026')
      for (const titel of ['Kosten', 'Kosten im Jahr', 'Offen', 'Überfällig']) {
        await expect(page.getByRole('link', { name: new RegExp(`^${titel}:\\s?\\d`) })).toBeVisible()
      }
      const top = page.locator('section', { has: page.getByRole('heading', { name: 'Top-Korrespondenten' }) })
      await expect(top.getByRole('link').first()).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await expect
        .poll(() =>
          page.evaluate(() => {
            const main = document.querySelector('main')!
            const alle = (wurzel: Element, auswahl: string) => Array.from(wurzel.querySelectorAll<HTMLElement>(auswahl))
            const top = Array.from(main.querySelectorAll('section')).filter(
              (s) => s.querySelector('h2')?.textContent === 'Top-Korrespondenten',
            )
            const pruefen = [
              ...alle(main, 'section'),
              ...alle(main, '[data-zahl]'),
              ...alle(main, 'section h2'),
              ...alle(main, 'section h2 + span'),
              ...top.flatMap((s) => alle(s, 'li span')),
            ]
            return pruefen.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent)
          }),
        )
        .toEqual([])
      expect(await page.locator('[data-zahl]').count()).toBe(6)
      // Größter vorgesehener Betrag: Die Schriftgröße hängt nur an der Kachelbreite, also reicht es, den Text zu tauschen.
      const gekuerzt = await page.evaluate(
        () =>
          Array.from(document.querySelectorAll<HTMLElement>('main [data-zahl]')).filter((e) => {
            e.textContent = '999.999,99 €'
            return e.scrollWidth > e.clientWidth
          }).length,
      )
      expect(gekuerzt).toBe(0)
      await scrolltNichtHorizontal(page)
    })
  }
})

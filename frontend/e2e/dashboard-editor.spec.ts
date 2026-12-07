import { expect, type Locator, type Page, test } from '@playwright/test'
import type { DashboardDefinition, DashboardSpeichern } from '../src/api/typen'

/** Wartet auf das `PUT /api/dashboards/{id}` und liefert seinen Körper. */
function speichernAnfrage(page: Page) {
  return page
    .waitForRequest((r) => r.method() === 'PUT' && /^\/api\/dashboards\/[^/]+$/.test(new URL(r.url()).pathname))
    .then((r) => r.postDataJSON() as DashboardSpeichern)
}

const kachelIm = (page: Page, titel: string) =>
  page.locator('[data-kachel]', { has: page.getByRole('button', { name: `Kachel ${titel} bearbeiten` }) })

async function kasten(element: Locator) {
  const box = await element.boundingBox()
  expect(box).not.toBeNull()
  return box!
}

/** Wartet, bis sich die Lage eines Elements nicht mehr ändert (Übergänge von Dialog und Raster). */
async function stillstand(element: Locator) {
  let zuletzt = ''
  await expect
    .poll(async () => {
      const jetzt = JSON.stringify(await element.boundingBox())
      const ruhig = jetzt === zuletzt
      zuletzt = jetzt
      return ruhig
    })
    .toBe(true)
}

/** Zieht mit der Maus in kleinen Schritten, damit `react-draggable` die Bewegung als Ziehen erkennt. */
async function ziehen(page: Page, von: { x: number; y: number }, nach: { x: number; y: number }) {
  await page.mouse.move(von.x, von.y)
  await page.mouse.down()
  await page.mouse.move(von.x + 5, von.y + 5, { steps: 2 })
  await page.mouse.move(nach.x, nach.y, { steps: 12 })
  await page.mouse.up()
}

const ansage = (page: Page) => page.locator('main p[aria-live="polite"]')

/** Höhe einer Rasterzeile samt Abstand (56 px + 16 px). */
const ZEILE = 72

test.describe('Dashboard-Editor', () => {
  test.skip(
    ({ isMobile }) => isMobile,
    'Der Editor ist nur am Desktop da; mobil gibt es keinen Knopf „Dashboard anpassen“',
  )

  test('mit der Maus: Kachel hinzufügen, einstellen, ziehen, Größe ändern, speichern', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await page.getByRole('button', { name: 'Dashboard anpassen' }).click()
    await page.getByRole('button', { name: 'Kachel hinzufügen' }).first().click()
    await page
      .getByRole('dialog', { name: 'Kachel hinzufügen' })
      .getByRole('button', { name: /^Rangliste/ })
      .click()

    const dialog = page.getByRole('dialog', { name: 'Kachel bearbeiten' })
    await expect(dialog.getByLabel('Titel')).toBeFocused()
    await dialog.getByLabel('Titel').fill('Größte Lieferanten')
    await dialog.getByLabel('Limit').fill('3')

    // Der Dialog zeigt die Kachel selbst neben den Einstellungen – er verdeckt also nie, was man gerade einstellt.
    const vorschau = dialog.locator('[data-vorschau]')
    await expect(vorschau.locator('ol li')).toHaveCount(3)
    const rahmen = await kasten(dialog.getByRole('complementary', { name: 'Vorschau' }))
    const bild = await kasten(vorschau)
    expect(bild.x).toBeGreaterThanOrEqual(rahmen.x)
    expect(bild.y).toBeGreaterThanOrEqual(rahmen.y)
    expect(bild.x + bild.width).toBeLessThanOrEqual(rahmen.x + rahmen.width + 0.5)
    expect(bild.y + bild.height).toBeLessThanOrEqual(rahmen.y + rahmen.height + 0.5)
    // Der Dialog passt ganz ins Fenster; die Seite scrollt nicht waagerecht.
    const fenster = page.viewportSize()!
    const flaeche = await kasten(dialog)
    expect(flaeche.x).toBeGreaterThanOrEqual(0)
    expect(flaeche.y).toBeGreaterThanOrEqual(0)
    expect(flaeche.x + flaeche.width).toBeLessThanOrEqual(fenster.width)
    expect(flaeche.y + flaeche.height).toBeLessThanOrEqual(fenster.height)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
      .toBeLessThanOrEqual(0)
    await dialog.getByRole('button', { name: 'Fertig' }).click()
    await expect(dialog).toBeHidden()

    const kachel = kachelIm(page, 'Größte Lieferanten')
    await expect(kachel.locator('ol li')).toHaveCount(3)
    // Größe ändert man rechts, unten und an der Ecke dazwischen – keine Griffe rund um die Kachel, keine Lasche oben.
    await expect(kachel.locator('.react-resizable-handle')).toHaveCount(3)
    await expect(kachel.locator('[data-griff]')).toHaveCount(1)

    // Die ganze Kachel ist der Griff: ziehen auf den Platz von „Ablage und Sicherung“ (vier Spalten rechts, vier
    // Zeilen darüber); erst wenn die Kachel im Bild ist und das Raster nach dem Schließen des Dialogs wieder still
    // steht. Allein in ihrer Zeile nach rechts gezogen, rückte die Kachel beim Loslassen wieder an den linken Rand.
    await kachel.scrollIntoViewIfNeeded()
    await stillstand(kachel)
    const vorher = await kasten(kachel)
    const spalte = (await kasten(page.locator('.raster-bearbeiten'))).width / 12
    const griff = await kasten(kachel.locator('[data-griff]'))
    await ziehen(
      page,
      { x: griff.x + griff.width / 2, y: griff.y + griff.height / 2 },
      { x: griff.x + griff.width / 2 + spalte * 4.3, y: griff.y + griff.height / 2 - ZEILE * 4 },
    )
    // Die Zeile prüft der gespeicherte Stand unten: die Seite wird kürzer und scrollt, die Lage im Fenster sagt nichts.
    await expect.poll(async () => (await kasten(kachel)).x).toBeGreaterThan(vorher.x + spalte * 3)
    // Der Klick, mit dem der Zug endet, öffnet die Einstellungen nicht.
    await expect(dialog).toBeHidden()

    // Größe an der Ecke unten rechts: zwei Spalten breiter.
    await kachel.scrollIntoViewIfNeeded()
    await stillstand(kachel)
    const breite = (await kasten(kachel)).width
    const ecke = await kasten(kachel.locator('.react-resizable-handle-se'))
    await ziehen(
      page,
      { x: ecke.x + ecke.width / 2, y: ecke.y + ecke.height / 2 },
      { x: ecke.x + ecke.width / 2 + spalte * 2.2, y: ecke.y + ecke.height / 2 },
    )
    await expect.poll(async () => (await kasten(kachel)).width).toBeGreaterThan(breite + spalte)

    const anfrage = speichernAnfrage(page)
    await page.getByRole('button', { name: 'Speichern' }).click()
    const koerper = await anfrage
    const gespeichert = koerper.kacheln.find((k) => k.titel === 'Größte Lieferanten')
    expect(gespeichert).toMatchObject({ auswertung: { gruppierung: 'Korrespondent', anzeige: 'Rangliste', limit: 3 } })
    // Die Kachel steht jetzt dort, wo „Ablage und Sicherung“ stand, neben „Preisänderungen“; „Ablage“ ist ausgewichen.
    const nachbarin = koerper.kacheln.find((k) => k.titel === 'Preisänderungen')!.layout
    expect(gespeichert!.layout).toMatchObject({ x: nachbarin.x + nachbarin.b, y: nachbarin.y })
    expect(koerper.kacheln.find((k) => k.titel === 'Ablage und Sicherung')!.layout.y).toBeGreaterThan(nachbarin.y)
    expect(gespeichert!.layout.b).toBeGreaterThanOrEqual(6)
    await expect(page.getByText('Dashboard gespeichert')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Dashboard anpassen' })).toBeVisible()

    // Kein `page.reload()`: die Mock-Datenbank lebt nur im Speicher der Seite; deshalb weg und zurück per Seitenleiste.
    const ansicht = page.locator('[data-kachel]', {
      has: page.getByRole('heading', { level: 2, name: 'Größte Lieferanten' }),
    })
    await expect(ansicht.locator('ol li')).toHaveCount(3)
    const position = await kasten(ansicht)
    const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' })
    await navigation.getByRole('link', { name: /^Belege/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Alle Belege' })).toBeVisible()
    await navigation.getByRole('link', { name: /^Dashboard$/ }).click()
    await expect(ansicht.locator('ol li')).toHaveCount(3)
    expect(await kasten(ansicht)).toEqual(position)
  })

  test('Kachel im Bearbeitungsmodus: Stift und Menü erst beim Überfahren; Klick öffnet, Menü dupliziert und löscht', async ({
    page,
  }) => {
    await page.goto('/?jahr=2026')
    await page.getByRole('button', { name: 'Dashboard anpassen' }).click()
    const kachel = kachelIm(page, 'Kosten')
    const menue = kachel.getByRole('button', { name: 'Aktionen für Kachel Kosten' })
    // Die Kacheln sehen aus wie im lesenden Dashboard: kein Raster dahinter, Stift und Menü erst beim Überfahren.
    await expect(menue).toHaveCSS('opacity', '0')
    await expect(kachel.locator('.kachel-stift')).toHaveCSS('opacity', '0')
    await kachel.hover()
    await expect(menue).toHaveCSS('opacity', '1')
    await expect(kachel.locator('.kachel-stift')).toHaveCSS('opacity', '1')

    // Ein Klick auf die Kachel öffnet die Einstellungen; solange bleibt sie hervorgehoben.
    await kachel.click()
    const dialog = page.getByRole('dialog', { name: 'Kachel bearbeiten' })
    await expect(dialog.getByLabel('Titel')).toHaveValue('Kosten')
    // Hinter dem modalen Dialog ist die Seite für Rollen-Abfragen verborgen, daher über das Attribut.
    await expect(
      page.locator('[data-kachel][data-gewaehlt] > button[aria-label="Kachel Kosten bearbeiten"]'),
    ).toHaveCount(1)
    // Drei Reiter statt einer langen Spalte; unter den Feldern stehen keine Hinweistexte.
    await expect(dialog.getByRole('tab')).toHaveText(['Inhalt', 'Filter', 'Position und Größe'])
    await expect(dialog.getByText('Nur ohne Zeitachse')).toHaveClass(/sr-only/)
    await dialog.getByRole('tab', { name: 'Position und Größe' }).click()
    await expect(dialog.getByLabel('Breite', { exact: true })).toHaveValue('2')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('button', { name: 'Speichern' })).toBeDisabled()

    // Menü oben rechts an der Kachel: duplizieren öffnet die Kopie, löschen entfernt sie wieder.
    await kachel.hover()
    await menue.click()
    await page.getByRole('menuitem', { name: 'Duplizieren' }).click()
    await expect(dialog.getByLabel('Titel')).toHaveValue('Kosten (Kopie)')
    await expect(dialog.getByLabel('Titel')).toBeFocused()
    await dialog.getByRole('button', { name: 'Fertig' }).click()
    await expect(dialog).toBeHidden()
    const kopie = kachelIm(page, 'Kosten (Kopie)')
    await expect(kopie).toHaveCount(1)
    await kopie.scrollIntoViewIfNeeded()
    await kopie.hover()
    await kopie.getByRole('button', { name: 'Aktionen für Kachel Kosten (Kopie)' }).click()
    await page.getByRole('menuitem', { name: 'Löschen' }).click()
    await expect(kopie).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Kachel hinzufügen' }).first()).toBeFocused()
  })

  test('Handy-Dashboard mit der Maus: ziehen an der Kachel oder am Griff verschiebt sie, ein Klick öffnet sie', async ({
    page,
  }) => {
    await page.goto('/?jahr=2026')
    await page.getByRole('button', { name: 'Dashboard anpassen' }).click()
    await page.getByRole('group', { name: 'Dashboard' }).getByRole('button', { name: 'Handy' }).click()
    const handy = page.getByRole('figure', { name: 'Handy' })
    const kacheln = handy.getByRole('button', { name: /^Kachel .+ bearbeiten$/ })
    await expect(kacheln).toHaveCount(6)
    const titel = () => kacheln.evaluateAll((knoepfe) => knoepfe.map((k) => k.getAttribute('aria-label')))
    const vorher = await titel()
    const dialog = page.getByRole('dialog', { name: 'Kachel bearbeiten' })
    const mitte = (k: { x: number; y: number; width: number; height: number }, anteil = 0.5) => ({
      x: k.x + k.width / 2,
      y: k.y + k.height * anteil,
    })

    // Die ganze Kachel ist der Griff, wie im Raster: die erste bis unter die Mitte der dritten ziehen.
    await stillstand(kacheln.nth(2))
    const start = mitte(await kasten(kacheln.nth(0)))
    const ziel = mitte(await kasten(kacheln.nth(2)), 0.8)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x, start.y + 8, { steps: 2 })
    await page.mouse.move(ziel.x, ziel.y, { steps: 10 })
    // Unterwegs schwebt die Kachel, ein Platzhalter zeigt ihr Ziel, und die übersprungenen Kacheln rücken auf.
    await expect(handy.locator('[data-kachel][data-gezogen]')).toHaveCount(1)
    await expect(handy.locator('[data-einfuegen]')).toHaveCount(1)
    await expect
      .poll(() => handy.locator('[data-kachel]').evaluateAll((k) => k.filter((e) => e.style.transform).length))
      .toBe(3)
    await page.mouse.up()
    await expect(ansage(page)).toHaveText('Platz 3 von 6')
    expect(await titel()).toEqual([vorher[1], vorher[2], vorher[0], ...vorher.slice(3)])
    await expect(handy.locator('[data-einfuegen]')).toHaveCount(0)
    await expect(handy.locator('[data-kachel][style*="transform"]')).toHaveCount(0)
    // Der Klick, mit dem der Zug endet, öffnet die Einstellungen nicht.
    await expect(dialog).toBeHidden()

    // Am runden Griff auf der Ecke oben rechts (er erscheint beim Überfahren) geht es genauso: zurück nach oben.
    await handy.locator('[data-kachel]').nth(2).hover()
    const griff = handy.locator('[data-kachel]').nth(2).locator('[data-griff]')
    await expect(griff).toHaveCSS('opacity', '1')
    const amGriff = mitte(await kasten(griff))
    const oben = mitte(await kasten(kacheln.nth(0)), 0.2)
    await page.mouse.move(amGriff.x, amGriff.y)
    await page.mouse.down()
    await page.mouse.move(amGriff.x, amGriff.y - 8, { steps: 2 })
    await page.mouse.move(oben.x, oben.y, { steps: 10 })
    await page.mouse.up()
    await expect(ansage(page)).toHaveText('Platz 1 von 6')
    expect(await titel()).toEqual(vorher)
    await expect(dialog).toBeHidden()

    // Ein Klick ohne Ziehen öffnet die Einstellungen; am alten Platz loslassen ändert nichts.
    await kacheln.nth(0).click()
    await expect(dialog.getByLabel('Titel')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(page.getByText('2 ungespeicherte Änderungen')).toBeVisible()
    const stelle = mitte(await kasten(kacheln.nth(1)))
    await page.mouse.move(stelle.x, stelle.y)
    await page.mouse.down()
    await page.mouse.move(stelle.x, stelle.y + 12, { steps: 3 })
    await page.mouse.up()
    expect(await titel()).toEqual(vorher)
    await expect(page.getByText('2 ungespeicherte Änderungen')).toBeVisible()
    await expect(dialog).toBeHidden()
  })

  test('nur mit der Tastatur: hinzufügen, verschieben, Größe ändern, speichern', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await page.getByRole('button', { name: 'Dashboard anpassen' }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Kachel hinzufügen' }).first().focus()
    await page.keyboard.press('Enter')
    await page
      .getByRole('dialog', { name: 'Kachel hinzufügen' })
      .getByRole('button', { name: /^Kennzahl/ })
      .focus()
    await page.keyboard.press('Enter')

    const titel = page.getByRole('dialog', { name: 'Kachel bearbeiten' }).getByLabel('Titel')
    await expect(titel).toBeFocused()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type('Per Tastatur')
    await page.keyboard.press('Escape')

    const knopf = page.getByRole('button', { name: 'Kachel Per Tastatur bearbeiten' })
    await expect(knopf).toBeFocused()
    // Allein in der letzten Zeile: nach oben tauscht die Kachel mit „Preisänderungen“ darüber.
    await page.keyboard.press('ArrowUp')
    await expect(ansage(page)).toHaveText(/^Spalte 1, Zeile 14, Breite 2, Höhe 2$/)
    await expect(knopf).toBeFocused()
    await page.keyboard.press('Shift+ArrowRight')
    await expect(ansage(page)).toHaveText(/^Spalte 1, Zeile 14, Breite 3, Höhe 2$/)
    await expect(knopf).toBeFocused()

    const anfrage = speichernAnfrage(page)
    await page.getByRole('button', { name: 'Speichern' }).focus()
    await page.keyboard.press('Enter')
    const gespeichert = (await anfrage).kacheln.find((k) => k.titel === 'Per Tastatur')
    expect(gespeichert?.layout).toMatchObject({ x: 0, y: 13, b: 3, h: 2 })
    await expect(page.getByText('Dashboard gespeichert')).toBeVisible()
  })

  test('409: eine zweite Sitzung speichert dazwischen, „Neu laden“ holt ihren Stand', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await page.getByRole('button', { name: 'Dashboard anpassen' }).click()
    await page.getByRole('button', { name: 'Kachel Kosten bearbeiten' }).focus()
    await page.keyboard.press('Shift+ArrowDown')
    await expect(page.getByRole('button', { name: 'Speichern' })).toBeEnabled()

    // Die zweite Sitzung entfernt mit der aktuellen Version „Document Intelligence“ (derselbe Mock, eigener Aufruf).
    const status = await page.evaluate(async () => {
      const liste = (await (await fetch('/api/dashboards')).json()) as DashboardDefinition[]
      const desktop = liste.find((d) => !d.istMobil)!
      const koerper: DashboardSpeichern = {
        version: desktop.version,
        kacheln: desktop.kacheln.filter((k) => k.titel !== 'Document Intelligence'),
      }
      const antwort = await fetch(`/api/dashboards/${desktop.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(koerper),
      })
      return antwort.status
    })
    expect(status).toBe(200)
    await expect(page.getByRole('button', { name: 'Kachel Document Intelligence bearbeiten' })).toHaveCount(1)

    await page.getByRole('button', { name: 'Speichern' }).click()
    const toast = page.getByRole('alert').filter({ hasText: 'Inzwischen von jemand anderem geändert.' })
    await expect(toast).toBeVisible()
    await toast.getByRole('button', { name: 'Neu laden' }).click()
    await expect(page.getByRole('button', { name: 'Kachel Document Intelligence bearbeiten' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Speichern' })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Verwerfen' })).toBeVisible()
  })

  test('Verlassen mit ungespeicherten Änderungen fragt nach', async ({ page }) => {
    await page.goto('/?jahr=2026')
    await page.getByRole('button', { name: 'Dashboard anpassen' }).click()
    await page.getByRole('button', { name: 'Kachel Kosten bearbeiten' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('button', { name: 'Speichern' })).toBeEnabled()

    const belege = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: /^Belege/ })
    await belege.click()
    const frage = page.getByRole('alertdialog', { name: 'Ungespeicherte Änderungen verwerfen?' })
    await frage.getByRole('button', { name: 'Weiter bearbeiten' }).click()
    await expect(frage).toBeHidden()
    await expect(page).toHaveURL(/\/\?jahr=2026$/)
    await expect(page.getByRole('button', { name: 'Speichern' })).toBeEnabled()

    await belege.click()
    await frage.getByRole('button', { name: 'Verwerfen und verlassen' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Alle Belege' })).toBeVisible()
  })
})

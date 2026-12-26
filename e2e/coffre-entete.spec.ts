import { mkdirSync, readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { mockCoffre, photoPaths, ev, LYON } from './support/coffre-mocks'

// En-tête vivant, chips de jours et « Souvenir aléatoire » : vraie pile (serveur 5174), API simulées.
test.use({ baseURL: 'http://localhost:5174' })
test.beforeEach(async ({ page, isMobile }) => { if (isMobile) await page.setViewportSize({ width: 390, height: 844 }) })
const SHOTS = 'docs/captures'
mkdirSync(SHOTS, { recursive: true })

const CLIP = '2026/10/11/clip.webm'
const MULTI = [...photoPaths('2026-10-10', 24), ...photoPaths('2026-10-11', 27), CLIP]

async function openEvent(page: Page, mediaPaths = MULTI, events = [LYON]) {
	const errors: string[] = []
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
	page.on('pageerror', (e) => errors.push(String(e)))
	await mockCoffre(page, { auth: 'real', events, mediaPaths })
	const clip = 'data:video/webm;base64,' + readFileSync('e2e/support/fixtures/clip.webm').toString('base64')
	await page.route(/sign-download.*clip/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: clip }) }))
	await page.goto(`/coffre?v=events&e=${events[0].id}`)
	await expect(page.locator('.cell')).toHaveCount(mediaPaths.length)
	return errors
}
const mobile = () => test.info().project.name === 'iphone-14-pro'
const chips = (page: Page) => page.locator('.daychips .chip')
const top = (page: Page, day: string) => page.evaluate((d) =>
	document.querySelector(`section[data-day="${d}"]`)!.getBoundingClientRect().top - document.querySelector('.daychips')!.getBoundingClientRect().bottom, day)

test('en-tête vivant : carrousel, méta, pause', async ({ page }) => {
	const errors = await openEvent(page)
	const hero = page.locator('.hero-photos')
	await expect(hero).toHaveAttribute('data-count', '5')
	expect(await hero.locator('img').count()).toBeLessThanOrEqual(3) // jamais tout préchargé
	await expect(page.locator('.counts')).toContainText('51 photos · 1 vidéo')
	await expect(page.locator('.counts')).toContainText('2 s') // durée lue dans le fichier
	await expect(page.locator('.badge')).toHaveText('sur 2 jours')
	await page.waitForTimeout(800)
	await page.screenshot({ path: `${SHOTS}/entete-vivant-${mobile() ? 'mobile' : 'desktop'}.png` })
	await expect(hero).toHaveAttribute('data-index', '1', { timeout: 8000 })
	await page.getByRole('button', { name: /Figer la couverture/ }).click()
	await page.waitForTimeout(7000)
	await expect(hero).toHaveAttribute('data-index', '1')
	expect(errors).toEqual([])
})

test('mouvement réduit : une seule photo fixe', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	await openEvent(page)
	await expect(page.locator('.hero-photos img')).toHaveCount(1)
	await expect(page.locator('.dots')).toHaveCount(0)
})

test('chips : le clic sur le jour 2 fait défiler jusqu’à sa section', async ({ page }) => {
	const errors = await openEvent(page)
	await expect(chips(page)).toHaveCount(2)
	await expect(chips(page).first()).toContainText('10 oct (24)')
	await expect(chips(page).first()).toHaveAttribute('aria-current', 'true')
	await expect(page.locator('.day').nth(1)).toContainText('dimanche 11 octobre 2026')
	await chips(page).nth(1).click()
	await expect(chips(page).nth(1)).toHaveAttribute('aria-current', 'true')
	await expect.poll(async () => Math.abs(await top(page, '2026-10-11'))).toBeLessThan(3)
	await page.waitForTimeout(500)
	if (mobile()) await page.screenshot({ path: `${SHOTS}/chips-jours-mobile.png` })
	await chips(page).first().focus()
	await page.keyboard.press('Enter')
	await expect(chips(page).first()).toHaveAttribute('aria-current', 'true')
	await expect.poll(async () => Math.abs(await top(page, '2026-10-10'))).toBeLessThan(3)
	expect(errors).toEqual([])
})

test('« Souvenir aléatoire » ouvre la visionneuse dans l’évènement', async ({ page }) => {
	const errors = await openEvent(page)
	await page.getByRole('button', { name: /Souvenir aléatoire/ }).click()
	const viewer = page.locator('.viewer-backdrop')
	await expect(viewer.locator('.event-title')).toHaveText('Week-end à Lyon')
	await expect(viewer.locator('.index-indicator')).toHaveText(/^\d+ \/ 52$/)
	await page.keyboard.press('Escape')
	await expect(viewer).toHaveCount(0)
	await expect(page).toHaveURL(/v=events&e=2/)
	expect(errors).toEqual([])
})

test('évènement d’un jour : pas de chips ni de badge', async ({ page }) => {
	const one = ev(7, 'Pique-nique', 'ពិកនិក', '2026-12-26', '2026-12-26')
	const errors = await openEvent(page, photoPaths('2026-12-26', 3), [one])
	await expect(page.locator('.daychips')).toHaveCount(0)
	await expect(page.locator('.badge')).toHaveCount(0)
	await expect(page.locator('.hero-txt')).toContainText('26 décembre 2026 · samedi')
	expect(errors).toEqual([])
})

test('liste : « Au hasard » ouvre un évènement', async ({ page }) => {
	await mockCoffre(page, { auth: 'real', events: [LYON] })
	await page.goto('/coffre?v=events')
	await page.getByRole('button', { name: /^Plus/ }).click()
	await page.getByRole('button', { name: /Au hasard/ }).click()
	await expect(page.locator('.hero-txt')).toBeVisible()
})

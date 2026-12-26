import { mkdirSync, readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { mockCoffre, photoPaths, LYON } from './support/coffre-mocks'

// Diaporama « souvenir » et lecture continue dans un évènement : vraie pile (serveur 5174), API simulées.
test.use({ baseURL: 'http://localhost:5174' })
test.beforeEach(async ({ page, isMobile }) => { if (isMobile) await page.setViewportSize({ width: 390, height: 844 }) })
const SHOTS = 'docs/captures'
mkdirSync(SHOTS, { recursive: true })

const PATHS = [...photoPaths('2026-10-10', 2), ...photoPaths('2026-10-11', 2)]

async function openEvent(page: Page, mediaPaths = PATHS) {
	const errors: string[] = []
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
	page.on('pageerror', (e) => errors.push(String(e)))
	const mocks = await mockCoffre(page, { auth: 'real', events: [LYON], mediaPaths })
	await page.goto('/coffre?v=events&e=2')
	await expect(page.locator('.cell')).toHaveCount(mediaPaths.length)
	return { errors, ...mocks }
}
const show = (page: Page) => page.locator('.slideshow')
const counter = (page: Page) => page.locator('.slideshow .counter')
const start = (page: Page) => page.getByRole('button', { name: /^Diaporama/ }).click()
const mobile = () => test.info().project.name === 'iphone-14-pro'
const shot = (name: string) => `${SHOTS}/${name}-${mobile() ? 'mobile' : 'desktop'}.png`

test('diaporama : avance seule, pause, suivant/précédent, fin, revivre, sortie', async ({ page }) => {
	test.setTimeout(60_000)
	const { errors } = await openEvent(page)
	await start(page)
	await expect(counter(page)).toHaveText('1 / 4')
	await expect(show(page).locator('.caption .title')).toHaveText('Week-end à Lyon')
	await expect(show(page).locator('.layer img.media')).toBeVisible()
	await page.waitForTimeout(1200) // fin du fondu
	await page.screenshot({ path: shot('diaporama') })
	await expect(counter(page)).toHaveText('2 / 4', { timeout: 6000 }) // avance automatique

	await page.keyboard.press(' ')
	await expect(show(page)).toHaveAttribute('data-paused', 'true')
	await page.waitForTimeout(4500)
	await expect(counter(page)).toHaveText('2 / 4')
	await page.keyboard.press(' ')

	await page.keyboard.press('ArrowRight')
	await expect(counter(page)).toHaveText('3 / 4')
	await page.keyboard.press('ArrowLeft')
	await expect(counter(page)).toHaveText('2 / 4')

	for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
	await expect(page.getByText('Fin du souvenir')).toBeVisible()
	await page.getByRole('button', { name: /Revivre/ }).click()
	await expect(counter(page)).toHaveText('1 / 4')

	await page.keyboard.press('Escape')
	await expect(show(page)).toHaveCount(0)
	await expect(page).toHaveURL(/v=events&e=2/)
	expect(errors).toEqual([])
})

test('diaporama : musique à la demande, focus piégé, ✕ et « retour » reviennent à l’évènement', async ({ page }) => {
	const { errors } = await openEvent(page)
	await start(page)
	const music = page.getByRole('button', { name: /Musique douce/ })
	await expect(music).toHaveAttribute('aria-pressed', 'false')
	await music.click()
	await expect(music).toHaveAttribute('aria-pressed', 'true')
	for (let i = 0; i < 8; i++) {
		await page.keyboard.press('Tab')
		expect(await page.evaluate(() => !!document.activeElement?.closest('.slideshow'))).toBe(true)
	}
	await page.getByRole('button', { name: /Quitter le diaporama/ }).click()
	await expect(show(page)).toHaveCount(0)
	await start(page)
	await expect(show(page)).toBeVisible()
	await page.goBack()
	await expect(show(page)).toHaveCount(0)
	await expect(page.locator('.hero-txt')).toBeVisible()
	expect(errors).toEqual([])
})

test('diaporama tactile : glisser change, double-tap met en pause, tap simple non', async ({ page }) => {
	test.skip(!mobile(), 'tactile')
	await openEvent(page)
	await start(page)
	await expect(counter(page)).toHaveText('1 / 4')
	const cdp = await page.context().newCDPSession(page)
	const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
		cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: 420 }] })
	const swipe = async (from: number, to: number) => { await touch('touchStart', from); await touch('touchMove', (from + to) / 2); await touch('touchMove', to); await touch('touchEnd') }
	await swipe(300, 80)
	await expect(counter(page)).toHaveText('2 / 4')
	await swipe(80, 300)
	await expect(counter(page)).toHaveText('1 / 4')
	await page.touchscreen.tap(196, 420)
	await page.waitForTimeout(500)
	await expect(show(page)).toHaveAttribute('data-paused', 'false')
	await page.touchscreen.tap(196, 420)
	await page.touchscreen.tap(196, 420)
	await expect(show(page)).toHaveAttribute('data-paused', 'true')
})

test('lecture continue : suivant passe au jour suivant sans quitter l’évènement, retour à l’évènement', async ({ page }) => {
	const { errors } = await openEvent(page)
	await page.locator('.cell').nth(1).locator('> *').first().click()
	const viewer = page.locator('.viewer-backdrop')
	await expect(viewer.locator('.event-title')).toHaveText('Week-end à Lyon')
	await expect(viewer.locator('.index-indicator')).toHaveText('2 / 4')
	// voisines préchargées
	await expect.poll(() => viewer.locator('.media-slide img').count()).toBeGreaterThanOrEqual(3)
	await page.keyboard.press('ArrowRight') // dernier du 10 → premier du 11
	await expect(viewer.locator('.index-indicator')).toHaveText('3 / 4')
	await page.waitForTimeout(1200) // fin du fondu
	await page.screenshot({ path: shot('lecture-evenement') })
	await page.getByRole('button', { name: /Retour à l’évènement/ }).click()
	await expect(viewer).toHaveCount(0)
	await expect(page.locator('.hero-txt')).toBeVisible()
	await page.locator('.cell').first().locator('> *').first().click()
	await expect(viewer).toBeVisible()
	await page.goBack()
	await expect(viewer).toHaveCount(0)
	await expect(page).toHaveURL(/v=events&e=2/)
	await expect(page.locator('.hero-txt')).toBeVisible()
	expect(errors).toEqual([])
})

test('réagir au-delà du 12e jour garde les réactions déjà posées', async ({ page }) => {
	const days = Array.from({ length: 14 }, (_, i) => `2026/10/${String(i + 1).padStart(2, '0')}/p00.jpg`)
	const posted: any[] = []
	await openEvent(page, days)
	await page.route(/\/api\/coffre\/reactions/, (r) => {
		if (r.request().method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ 'autre.jpg': ['❤️'] }) })
		posted.push(r.request().postData())
		return r.fulfill({ contentType: 'application/json', body: '{}' })
	})
	await page.locator('.cell').last().locator('> *').first().click()
	await page.locator('.reaction-btn').first().click()
	await expect.poll(() => posted.length).toBe(1)
	expect(posted[0]).toContain('autre.jpg')
})

test('diaporama : vidéo après les photos, muette, durée réelle puis fin', async ({ page }) => {
	const { errors } = await openEvent(page, ['2026/10/10/clip.webm', '2026/10/11/p00.jpg'])
	const clip = 'data:video/webm;base64,' + readFileSync('e2e/support/fixtures/clip.webm').toString('base64')
	await page.route(/sign-download.*clip/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: clip }) }))
	await start(page)
	await expect(show(page).locator('.layer:last-of-type img.media')).toBeVisible() // photo d'abord
	await page.keyboard.press('ArrowRight')
	const video = show(page).locator('video')
	await expect(video).toBeVisible()
	expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true)
	const t0 = Date.now()
	await expect(page.getByText('Fin du souvenir')).toBeVisible({ timeout: 7000 })
	expect(Date.now() - t0).toBeGreaterThan(2300) // 2 s de vidéo + 0,8 s
	await page.waitForTimeout(1200) // fin du fondu
	await page.screenshot({ path: shot('diaporama-fin') })
	expect(errors).toEqual([])
})

test('captures : bouton dans l’évènement et diaporama en paysage', async ({ page }) => {
	await openEvent(page)
	await page.screenshot({ path: shot('evenement-bouton') })
	if (mobile()) await page.setViewportSize({ width: 844, height: 390 })
	await start(page)
	await expect(show(page).locator('.layer img.media')).toBeVisible()
	await page.waitForTimeout(700)
	await page.screenshot({ path: shot('diaporama-paysage') })
})

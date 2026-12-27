import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { mockCoffre, photoPaths, LYON } from './support/coffre-mocks'

// Lot 6 : transitions, préchargement, zoom, raccourcis, double-tap ❤️. Vraie pile (serveur 5174), API simulées.
test.use({ baseURL: 'http://localhost:5174' })
test.beforeEach(async ({ page, isMobile }) => { if (isMobile) await page.setViewportSize({ width: 390, height: 844 }) })
const SHOTS = 'docs/captures'
mkdirSync(SHOTS, { recursive: true })
const PATHS = [...photoPaths('2026-10-10', 4), ...photoPaths('2026-10-11', 4)]
const PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#fbc"/><circle cx="420" cy="360" r="220" fill="#fff"/><path d="M0 900 L450 480 L900 900Z" fill="#8a6a7a"/><path d="M500 900 L900 520 L1200 900Z" fill="#678"/></svg>'
const mobile = () => test.info().project.name === 'iphone-14-pro'

async function openEvent(page: Page) {
	const errors: string[] = []
	const signed: string[] = []
	const fetched: string[] = []
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
	page.on('pageerror', (e) => errors.push(String(e)))
	await page.addInitScript(() => {
		const w = window as unknown as { vt: number }
		w.vt = 0
		const real = document.startViewTransition?.bind(document)
		if (real) document.startViewTransition = ((cb: () => Promise<void>) => { w.vt++; return real(cb) }) as typeof document.startViewTransition
	})
	await mockCoffre(page, { auth: 'real', events: [LYON], mediaPaths: PATHS })
	// Une URL signée distincte par fichier, pour compter ce qui est redemandé.
	await page.route('**/api/coffre/sign-download*', (r) => {
		const path = new URL(r.request().url()).searchParams.get('path') ?? JSON.parse(r.request().postData() ?? '{}').path
		signed.push(path)
		return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: `https://s3.test/full/${path}` }) })
	})
	await page.route('https://s3.test/full/**', (r) => { fetched.push(new URL(r.request().url()).pathname); return r.fulfill({ contentType: 'image/svg+xml', body: PHOTO }) })
	await page.goto('/coffre?v=events&e=2')
	await expect(page.locator('.cell')).toHaveCount(PATHS.length)
	return { errors, signed, fetched }
}
const viewer = (page: Page) => page.locator('.viewer-backdrop')
const current = (page: Page) => viewer(page).locator('img[data-current]')
const index = (page: Page) => viewer(page).locator('.index-indicator')
const zoomLevel = async (page: Page) => Number(await current(page).getAttribute('data-zoom'))
async function openPhoto(page: Page, n = 0) {
	await page.locator('.cell').nth(n).locator('.tile').click()
	await expect(current(page)).toHaveAttribute('src', /s3\.test\/full/)
	// Pendant la transition (0,24 s) l'image est dans la couche d'animation : on attend qu'elle soit au doigt.
	await expect(page.locator('html[data-vt]')).toHaveCount(0)
}
const bigHeart = (page: Page) => viewer(page).locator('.heart')
const heartButton = (page: Page) => viewer(page).locator('.reaction-btn').first()

/** Doigts simulés (Chromium) : chaque image est la liste des points posés. */
async function fingers(page: Page, frames: { x: number; y: number }[][]) {
	const cdp = await page.context().newCDPSession(page)
	const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', p: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map((t, id) => ({ ...t, id })) })
	await send('touchStart', frames[0])
	for (const f of frames.slice(1)) await send('touchMove', f)
	await send('touchEnd', [])
	await cdp.detach()
}

test('ouverture avec transition, voisines préchargées, retour en arrière sans réseau', async ({ page }) => {
	const { errors, signed, fetched } = await openEvent(page)
	const before = await page.evaluate(() => (window as unknown as { vt: number }).vt)
	await openPhoto(page)
	// Après la transition, aucun second fondu : la visionneuse est opaque tout de suite.
	expect(await viewer(page).evaluate((v) => [getComputedStyle(v).opacity, v.getAnimations().length])).toEqual(['1', 0])
	expect(await page.evaluate(() => (window as unknown as { vt: number }).vt)).toBeGreaterThan(before)
	await expect.poll(() => fetched.length).toBe(2) // courante + suivante
	await page.keyboard.press('ArrowRight')
	await page.keyboard.press('ArrowRight')
	await expect(index(page)).toHaveText('3 / 8')
	await expect.poll(() => fetched.length).toBe(4)
	const asked = signed.length
	await page.keyboard.press('ArrowLeft')
	await page.keyboard.press('ArrowLeft')
	await expect(index(page)).toHaveText('1 / 8')
	await expect(current(page)).toHaveAttribute('src', /s3\.test\/full/)
	await page.waitForTimeout(400)
	expect(fetched.length).toBe(4)
	expect(signed.length).toBe(asked)
	await page.keyboard.press('Escape')
	await expect(viewer(page)).toHaveCount(0)
	await expect(page).toHaveURL(/v=events&e=2/)
	// Le focus revient sur la vignette ouverte.
	await page.locator('.cell').nth(1).locator('.tile').focus()
	await page.keyboard.press('Enter')
	await expect(viewer(page)).toBeVisible()
	for (let i = 0; i < 9; i++) {
		await page.keyboard.press('Tab')
		expect(await page.evaluate(() => !!document.activeElement?.closest('.viewer-backdrop'))).toBe(true)
	}
	await page.keyboard.press('Escape')
	await expect(viewer(page)).toHaveCount(0)
	await expect(page.locator('.cell').nth(1).locator('.tile')).toBeFocused()
	expect(errors).toEqual([])
})

test('zoom à la molette, au clavier, glisser pour déplacer, 1:1', async ({ page }) => {
	test.skip(mobile(), 'souris')
	const { errors } = await openEvent(page)
	await openPhoto(page)
	const box = (await viewer(page).boundingBox())!
	await page.mouse.move(box.width / 2 + 100, box.height / 2)
	await page.mouse.wheel(0, -400)
	await expect.poll(() => zoomLevel(page)).toBeGreaterThan(1.5)
	for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -800)
	await expect.poll(() => zoomLevel(page)).toBe(4)
	const before = await current(page).getAttribute('style')
	await page.mouse.down()
	await page.mouse.move(box.width / 2 - 80, box.height / 2 + 60, { steps: 5 })
	await page.mouse.up()
	expect(await current(page).getAttribute('style')).not.toBe(before)
	await expect(index(page)).toHaveText('1 / 8') // zoomé : on déplace, on ne change pas de photo
	await viewer(page).getByRole('button', { name: /Taille d’origine/ }).click()
	await expect.poll(() => zoomLevel(page)).toBe(1)
	await page.keyboard.press('+')
	await expect.poll(() => zoomLevel(page)).toBe(1.5)
	await page.keyboard.press('ArrowRight')
	await expect(index(page)).toHaveText('2 / 8')
	expect(await zoomLevel(page)).toBe(1)
	expect(errors).toEqual([])
})

test('tactile : pincer, déplacer, double-tap revient à 1×, glisser change de photo', async ({ page }) => {
	test.skip(!mobile(), 'tactile')
	const { errors } = await openEvent(page)
	await openPhoto(page)
	const at = (x1: number, x2: number) => [{ x: x1, y: 420 }, { x: x2, y: 420 }]
	await fingers(page, [at(160, 230), at(130, 260), at(100, 290)])
	await expect.poll(() => zoomLevel(page)).toBeGreaterThan(2)
	const before = await current(page).getAttribute('style')
	await fingers(page, [[{ x: 200, y: 420 }], [{ x: 150, y: 400 }], [{ x: 110, y: 390 }]])
	await expect.poll(() => current(page).getAttribute('style')).not.toBe(before)
	await expect(index(page)).toHaveText('1 / 8')
	expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1) // la page, elle, ne zoome pas
	await page.waitForTimeout(400)
	await page.screenshot({ path: `${SHOTS}/zoom-mobile.png` })
	await page.touchscreen.tap(195, 420)
	await page.touchscreen.tap(195, 420)
	await expect.poll(() => zoomLevel(page)).toBe(1)
	await expect(bigHeart(page)).toHaveCount(0) // zoomé, le double-tap ne réagit pas
	await fingers(page, [[{ x: 320, y: 420 }], [{ x: 200, y: 420 }], [{ x: 60, y: 420 }]])
	await expect(index(page)).toHaveText('2 / 8')
	expect(errors).toEqual([])
})

test('double-tap / double-clic : cœur et état immédiats, confirmés ; annulés si l’envoi échoue', async ({ page }) => {
	const { errors } = await openEvent(page)
	const posted: string[] = []
	let release = () => {}
	let status = 200
	await page.route(/\/api\/coffre\/reactions/, async (r) => {
		if (r.request().method() === 'GET') return r.fulfill({ contentType: 'application/json', body: '{}' })
		posted.push(r.request().postData()!)
		await new Promise<void>((ok) => (release = ok))
		return r.fulfill({ status, contentType: 'application/json', body: '{}' })
	})
	await openPhoto(page)
	const twice = async () => {
		const x = mobile() ? 195 : 640
		if (mobile()) { await page.touchscreen.tap(x, 420); await page.touchscreen.tap(x, 420) }
		else await page.mouse.dblclick(x, 360)
	}
	await twice()
	await expect(bigHeart(page)).toBeVisible()
	await page.waitForTimeout(220) // le cœur en plein élan
	await page.screenshot({ path: `${SHOTS}/reaction-double-tap.png` })
	await expect(heartButton(page)).toHaveAttribute('aria-pressed', 'true') // avant la réponse du serveur
	await expect.poll(() => posted.length).toBe(1)
	expect(posted[0]).toContain('❤️')
	release()
	await expect(viewer(page).locator('.top-bar')).toBeVisible() // un double-tap ne masque pas les barres

	status = 500
	await twice() // retire le cœur, mais le serveur refuse
	await expect(heartButton(page)).toHaveAttribute('aria-pressed', 'false')
	await expect.poll(() => posted.length).toBe(2)
	release()
	await expect(heartButton(page)).toHaveAttribute('aria-pressed', 'true')
	await expect(viewer(page).locator('.toast')).toContainText('Non enregistré')
	expect(errors.filter((e) => !e.includes('500'))).toEqual([])
})

test('un tap simple masque puis réaffiche les barres', async ({ page }) => {
	await openEvent(page)
	await openPhoto(page)
	const tapOnce = () => (mobile() ? page.touchscreen.tap(195, 420) : page.mouse.click(640, 360))
	await tapOnce()
	await expect(viewer(page).locator('.top-bar')).toHaveCount(0)
	await tapOnce()
	await expect(viewer(page).locator('.top-bar')).toBeVisible()
})

test('raccourcis : ? aide, F plein écran, C lien, R réaction, D télécharger, / recherche, P diaporama', async ({ page }) => {
	test.skip(mobile(), 'clavier')
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
	const { errors } = await openEvent(page)
	await page.route(/\/api\/coffre\/reactions/, (r) => r.fulfill({ contentType: 'application/json', body: '{}' }))
	await openPhoto(page)

	await page.keyboard.press('?')
	const help = page.getByRole('dialog', { name: /Raccourcis clavier/ })
	await expect(help).toContainText('Plein écran')
	await page.screenshot({ path: `${SHOTS}/raccourcis-aide.png` })
	await page.keyboard.press('Escape')
	await expect(help).toHaveCount(0)
	await expect(viewer(page)).toBeVisible() // Échap ferme d'abord l'aide

	await page.keyboard.press('f')
	await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
	await page.waitForTimeout(300)
	await page.screenshot({ path: `${SHOTS}/plein-ecran-desktop.png` })
	await page.keyboard.press('f')
	await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)

	await page.keyboard.press('c')
	await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('p00.jpg')
	await page.keyboard.press('r')
	await expect(heartButton(page)).toHaveAttribute('aria-pressed', 'true')
	const download = page.waitForEvent('download')
	await page.keyboard.press('d')
	expect((await download).suggestedFilename()).toBe('p00.jpg')
	await page.keyboard.press('Control+d') // raccourci du navigateur : rien

	await page.keyboard.press('Escape')
	await expect(viewer(page)).toHaveCount(0)
	await page.keyboard.press('p')
	await expect(page.locator('.slideshow')).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(page.locator('.slideshow')).toHaveCount(0)
	await page.keyboard.press('/')
	const field = page.locator('.search-panel input')
	await expect(field).toBeFocused()
	await field.press('p')
	await expect(page.locator('.slideshow')).toHaveCount(0)
	await expect(field).toHaveValue('p')
	expect(errors).toEqual([])
})

test('moins d’animations : aucune transition de vue, tout reste fonctionnel', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' })
	const { errors } = await openEvent(page)
	await openPhoto(page)
	await page.keyboard.press('Escape')
	await expect(viewer(page)).toHaveCount(0)
	expect(await page.evaluate(() => (window as unknown as { vt: number }).vt)).toBe(0)
	expect(errors).toEqual([])
})

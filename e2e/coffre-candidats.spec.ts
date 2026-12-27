import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { mockCoffre, photoPaths, ev } from './support/coffre-mocks'

// Médias du même jour pas encore dans l'évènement (item 836) : vraie pile (serveur 5174), API simulées avec état.
test.use({ baseURL: 'http://localhost:5174' })
test.beforeEach(async ({ page, isMobile }) => { if (isMobile) await page.setViewportSize({ width: 390, height: 844 }) })
const SHOTS = 'docs/captures'
mkdirSync(SHOTS, { recursive: true })
const shot = () => `${SHOTS}/suggestion-rattachement-${test.info().project.name === 'iphone-14-pro' ? 'mobile' : 'desktop'}.png`

const NOEL = ev(5, 'Noël en famille', 'បុណ្យណូអែល', '2026-12-26', '2026-12-27', { count: 2, emoji: '🎄', color: 'mint' })
const INSIDE = photoPaths('2026-12-25', 2)
const DAY1 = photoPaths('2026-12-26', 12)
const DAY2 = ['a', 'b', 'c'].map((n) => `2026/12/27/${n}.mp4`)

function payload(paths: string[]) {
	const days = ['2026-12-26', '2026-12-27'].map((day) => {
		const p = paths.filter((x) => x.startsWith(day.replaceAll('-', '/')))
		const videos = p.filter((x) => x.endsWith('.mp4')).length
		return { day, photos: p.length - videos, videos, paths: p }
	}).filter((d) => d.paths.length)
	return { total: paths.length, photos: days.reduce((n, d) => n + d.photos, 0), videos: days.reduce((n, d) => n + d.videos, 0), paths, days }
}

async function open(page: Page, opts: { fail?: boolean } = {}) {
	const errors: string[] = []
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
	page.on('pageerror', (e) => errors.push(String(e)))
	await mockCoffre(page, { auth: 'real', events: [NOEL] })
	const state = { inside: [...INSIDE], free: [...DAY1, ...DAY2], posts: [] as { paths: string[]; mode: string }[] }
	await page.route(/\/api\/coffre\/events\/5\/suggestions/, (r) => r.fulfill({ json: payload(state.free) }))
	await page.route(/\/api\/coffre\/events\/5\/media/, (r) => {
		if (r.request().method() === 'GET') return r.fulfill({ json: { paths: [...state.inside].sort() } })
		const body = r.request().postDataJSON()
		state.posts.push(body)
		if (opts.fail) return r.fulfill({ status: 503, json: {} })
		state.inside.push(...body.paths)
		state.free = state.free.filter((p) => !body.paths.includes(p))
		return r.fulfill({ json: { success: true, added: body.paths.length, skipped: [] } })
	})
	await page.goto('/coffre?v=events&e=5')
	return { errors, state }
}

const card = (page: Page) => page.getByRole('region', { name: /ne sont pas encore dans cet évènement/ })

test('carte → Voir → Ajouter : grille à jour, toast, plus de candidats', async ({ page }) => {
	const { errors, state } = await open(page)
	const c = card(page)
	await expect(c).toContainText('26 déc : 12 photos · 27 déc : 3 vidéos')
	await expect(c.locator('[lang="km"]').first()).toBeVisible()
	await expect(c.locator('.thumb')).toHaveCount(5)
	await expect(c).toContainText('+ 10 autres')
	expect((await c.boundingBox())!.height).toBeLessThan(320)
	for (const b of await c.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
	await c.evaluate((el) => el.scrollIntoView({ block: 'center' }))
	await page.screenshot({ path: shot() })

	await c.getByRole('button', { name: /^Voir/ }).click()
	await expect(c.locator('.thumb')).toHaveCount(15)
	await c.getByRole('button', { name: /^Réduire/ }).click()

	await expect(page.locator('.cell')).toHaveCount(2)
	await c.getByRole('button', { name: /^Ajouter les 15 médias/ }).click()
	await expect(page.getByText('15 médias ajoutés')).toBeVisible()
	await expect(page.locator('.cell')).toHaveCount(17)
	await expect(c).toHaveCount(0)
	expect(state.posts).toEqual([{ paths: [...DAY1, ...DAY2], mode: 'keep' }])
	expect(errors).toEqual([])
})

test('Ignorer : masque, reste masqué au rechargement, revient avec un nouveau média', async ({ page }) => {
	const { errors, state } = await open(page)
	await card(page).getByRole('button', { name: /^Ignorer/ }).click()
	await expect(card(page)).toHaveCount(0)
	const reload = async () => {
		const got = page.waitForResponse(/\/events\/5\/suggestions/)
		await page.reload()
		await got
		await expect(page.locator('.cell')).toHaveCount(2)
	}
	await reload()
	await expect(card(page)).toHaveCount(0)
	state.free.push('2026/12/27/nouveau.jpg')
	await reload()
	await expect(card(page)).toBeVisible()
	expect(state.posts).toEqual([])
	expect(errors).toEqual([])
})

test('échec de l\'ajout : toast, carte et grille inchangées', async ({ page }) => {
	const { state } = await open(page, { fail: true })
	await card(page).getByRole('button', { name: /^Ajouter les 15/ }).click()
	await expect(page.getByText('Une erreur est survenue')).toBeVisible()
	await expect(card(page).getByRole('button', { name: /^Ajouter les 15/ })).toBeEnabled()
	await expect(page.locator('.cell')).toHaveCount(2)
	expect(state.posts).toHaveLength(1)
})

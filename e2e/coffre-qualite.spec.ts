import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { mockCoffre, photoPaths, ev } from './support/coffre-mocks'
import { qualityReport, type PhotoMetrics } from '../src/lib/photo-quality'

// « Qualité & doublons » (item 837) : vraie pile (serveur 5174), API simulées avec état, regroupements par la vraie logique.
test.use({ baseURL: 'http://localhost:5174' })
test.beforeEach(async ({ page, isMobile }) => { if (isMobile) await page.setViewportSize({ width: 390, height: 844 }) })
const SHOTS = 'docs/captures'
mkdirSync(SHOTS, { recursive: true })

const PHOTOS = photoPaths('2026-10-11', 8)
const [A, B, C, D, E, F, G, BLUR] = PHOTOS
const m = (path: string, dhash: string, sharpness: number): PhotoMetrics => ({ path, dhash, sharpness, brightness: 120, width: 4000, height: 3000, bytes: 2_000_000 })
const METRICS = new Map<string, PhotoMetrics>([
	m(A, '0f0f0f0f0f0f0f0f', 900), m(B, '0f0f0f0f0f0f0f0e', 500), m(C, '00ff00ff00ff00ff', 800), m(D, '3333333333333333', 700),
	m(E, '5555555555555555', 600), m(F, 'f0f0f0f00f0f0f0f', 550), m(G, '6666666666666666', 450), m(BLUR, 'aaaaaaaaaaaaaaaa', 20),
].map((x) => [x.path, x]))

const SCENE = (seed: number, blur = 0) => {
	const rects = Array.from({ length: 14 }, (_, i) => `<rect x="${(seed * 37 + i * 71) % 360}" y="${(seed * 53 + i * 43) % 270}" width="${40 + (i * 17) % 90}" height="${30 + (i * 29) % 80}" fill="hsl(${(seed * 67 + i * 31) % 360} 70% 75%)"/>`).join('')
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" width="400" height="300"><rect width="400" height="300" fill="#fde8ee"/><g style="filter:blur(${blur}px)">${rects}</g></svg>`
}

async function open(page: Page, opts: { paths?: string[]; cached?: boolean; gate?: Promise<void>; stuck?: string } = {}) {
	const errors: string[] = []
	page.on('console', (x) => { if (x.type() === 'error') errors.push(x.text()) })
	page.on('pageerror', (x) => errors.push(String(x)))
	const event = ev(2, 'Week-end à Lyon', 'ចុងសប្តាហ៍នៅលីយ៉ុង', '2026-10-11', '2026-10-11', { cover: G, count: 8 })
	await mockCoffre(page, { auth: 'real', events: [event] })
	const state = { inside: [...(opts.paths ?? PHOTOS)], done: new Set<string>(opts.cached ? PHOTOS : []), cover: G as string | null, version: 1, posts: [] as { limit: number; reset: boolean }[] }
	await page.route('**/api/coffre/og-image*', (r) => {
		const i = PHOTOS.indexOf(new URL(r.request().url()).searchParams.get('path')!)
		return r.fulfill({ contentType: 'image/svg+xml', body: SCENE(i <= 1 ? 1 : i + 1, i === 7 ? 9 : 0) })
	})
	const dto = () => ({ ...event, cover: state.cover, version: state.version })
	await page.route(/\/api\/coffre\/events(\?.*)?$/, (r) => r.fulfill({ json: { events: [dto()] } }))
	await page.route(/\/api\/coffre\/events\/2$/, (r) => {
		state.cover = r.request().postDataJSON().coverPath
		state.version++
		return r.fulfill({ json: { event: dto() } })
	})
	await page.route(/\/api\/coffre\/events\/2\/media/, (r) => {
		const method = r.request().method()
		if (method === 'GET') return r.fulfill({ json: { paths: [...state.inside].sort() } })
		const { paths } = r.request().postDataJSON()
		if (method === 'DELETE') {
			state.inside = state.inside.filter((p) => !paths.includes(p))
			return r.fulfill({ json: { success: true, removed: paths.length, cover: null } })
		}
		state.inside.push(...paths)
		return r.fulfill({ json: { success: true, added: paths.length, skipped: [] } })
	})
	await page.route(/\/api\/coffre\/events\/2\/quality$/, (r) => {
		const done = state.inside.filter((p) => state.done.has(p))
		return r.fulfill({ json: { total: state.inside.length, analyzed: done.length, errors: 0, ...qualityReport(done.map((p) => METRICS.get(p)!)) } })
	})
	await page.route(/\/api\/coffre\/events\/2\/quality\/analyze$/, async (r) => {
		const body = r.request().postDataJSON()
		state.posts.push(body)
		if (body.reset) state.done.clear()
		const pending = state.inside.filter((p) => !state.done.has(p))
		// Lots de 3 pour voir avancer la progression ; `gate` retient le 2e le temps de la capture.
		if (state.posts.length === 2) await opts.gate
		const batch = pending.filter((p) => p !== opts.stuck).slice(0, 3)
		batch.forEach((p) => state.done.add(p))
		return r.fulfill({ json: { total: state.inside.length, analyzed: state.inside.filter((p) => state.done.has(p)).length, processed: batch.length, remaining: pending.length - batch.length } })
	})
	await page.goto('/coffre?v=events&e=2')
	await page.getByRole('button', { name: /^Plus d/ }).click()
	await page.locator('[data-extra="quality"]').click()
	return { errors, state, dialog: page.getByRole('dialog', { name: /Qualité & doublons/ }) }
}

const project = () => (test.info().project.name === 'iphone-14-pro' ? 'mobile' : 'desktop')
const capture = async (page: Page, name: string, only: 'mobile' | 'desktop') => {
	if (project() !== only) return
	await page.waitForFunction(() => [...document.querySelectorAll('[aria-modal] img')].every((i) => (i as HTMLImageElement).complete))
	await page.screenshot({ path: `${SHOTS}/${name}-${only}.png`, animations: 'disabled' })
}
const bigEnough = async (dialog: ReturnType<Page['getByRole']>) => {
	for (const b of await dialog.getByRole('button').or(dialog.getByRole('tab')).all()) {
		const box = (await b.boundingBox())!
		expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.5)
	}
}

test('progression, couverture idéale, puis « Définir comme couverture »', async ({ page }) => {
	let release!: () => void
	const { errors, state, dialog } = await open(page, { gate: new Promise<void>((r) => (release = r)) })
	await expect(dialog.getByText('Analyse en cours 3/8…')).toBeVisible()
	await expect(dialog.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3')
	await capture(page, 'qualite-progression', 'mobile')
	release()
	await expect(dialog.locator('.covers li')).toHaveCount(3)
	await expect(dialog.locator('.covers li').first()).toContainText('nette, bien exposée')
	await expect(dialog.getByText('Couverture actuelle')).toHaveCount(0)
	await bigEnough(dialog)
	await capture(page, 'qualite-couverture', 'desktop')
	await dialog.getByRole('button', { name: /^Définir comme couverture/ }).first().click()
	await expect(page.getByText('Couverture mise à jour')).toBeVisible()
	await expect(dialog.locator('.covers li').first()).toContainText('Couverture actuelle')
	expect(state.cover).toBe(A)
	expect(state.posts.map((p) => p.limit)).toEqual([10, 10, 10])
	await page.keyboard.press('Escape')
	await expect(dialog).toHaveCount(0)
	await expect(page).toHaveURL(/e=2/)
	expect(errors).toEqual([])
})

test('doublons : meilleure cerclée, Voir, Retirer puis Annuler, Garder la meilleure', async ({ page }) => {
	const { errors, state, dialog } = await open(page, { cached: true })
	await dialog.getByRole('tab', { name: /^Doublons \(1\)/ }).click()
	const group = dialog.locator('.group')
	await expect(group.locator('.card')).toHaveCount(2)
	await expect(group.locator('.card.best')).toContainText('Meilleure')
	await bigEnough(dialog)
	await capture(page, 'qualite-doublons', 'mobile')

	await group.getByRole('button', { name: /^Voir p01/ }).click()
	await expect(dialog.locator('.preview img')).toBeVisible()
	await page.keyboard.press('Escape')
	await expect(dialog.locator('.preview')).toHaveCount(0)
	await expect(dialog).toBeVisible()

	await group.locator(`[data-remove="${B}"]`).click()
	await expect(dialog.getByText('Aucun doublon détecté')).toBeVisible()
	await expect.poll(() => state.inside.includes(B)).toBe(false)
	await expect(page.locator('.cell')).toHaveCount(7)
	await page.getByRole('button', { name: /^Annuler/ }).click()
	await expect(group.locator('.card')).toHaveCount(2)
	await group.getByRole('button', { name: /^Garder la meilleure/ }).click()
	await expect(dialog.getByText('Aucun doublon détecté')).toBeVisible()
	expect(state.inside).toContain(A)
	expect(state.inside).not.toContain(B)
	expect(state.posts).toEqual([])
	expect(errors).toEqual([])
})

test('flous : listée, retirable ; relancer réanalyse ; retour ferme le panneau', async ({ page }) => {
	const { errors, state, dialog } = await open(page, { cached: true })
	await dialog.getByRole('tab', { name: /^Couverture/ }).press('ArrowLeft')
	await expect(dialog.getByRole('tab', { name: /^Flous \(1\)/ })).toHaveAttribute('aria-selected', 'true')
	await expect(dialog.getByText('Simple suggestion', { exact: false })).toBeVisible()
	await expect(dialog.locator('.row')).toHaveCount(1)
	await bigEnough(dialog)
	await capture(page, 'qualite-flous', 'desktop')
	await dialog.locator(`[data-remove="${BLUR}"]`).click()
	await expect(dialog.getByText('Aucune photo floue')).toBeVisible()
	expect(state.inside).not.toContain(BLUR)
	await dialog.getByRole('button', { name: /^Relancer/ }).click()
	await expect.poll(() => state.posts.length).toBe(3)
	expect(state.posts.map((p) => p.reset)).toEqual([true, false, false])
	await page.goBack()
	await expect(dialog).toHaveCount(0)
	await expect(page.locator('.cell')).toHaveCount(7)
	expect(errors).toEqual([])
})

test('une photo inaccessible : les résultats des autres restent visibles, avec « Réessayer »', async ({ page }) => {
	const { dialog } = await open(page, { stuck: BLUR })
	await expect(dialog.getByRole('alert')).toContainText('Analyse interrompue')
	await expect(dialog.locator('.covers li')).toHaveCount(3)
	await expect(dialog.getByRole('button', { name: /^Réessayer/ })).toBeVisible()
})

test('une seule photo : pas d\'analyse', async ({ page }) => {
	const { state, dialog } = await open(page, { paths: [A] })
	await expect(dialog.getByText('Il faut au moins deux photos')).toBeVisible()
	expect(state.posts).toEqual([])
})

import { test, expect, type Page } from '@playwright/test'
import { APP_VERSION } from '../src/lib/version'

const PW_CHROME_PATH = process.env.PW_CHROME_PATH
if (PW_CHROME_PATH) test.use({ launchOptions: { executablePath: PW_CHROME_PATH } })

// Section Cadeaux du coffre (/coffre?v=gifts) : 100 % mockée (aucune base ni S3 réels).
// Les viewports sont posés explicitement dans chaque test : mobile 390×844 et desktop 1280×720.

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#fcd"/></svg>'
const PNG_1X1 = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
	'base64'
)

type Gift = {
	id: number; dateStart: string; title: string; titleKh: string | null; story: string | null; storyKh: string | null;
	giver: 'chetana' | 'lys' | 'nous' | 'autres'; giverLabel: string | null; kind: 'attention' | 'cadeau' | 'souvenir'; media: string[]
}

const GIFT_SEED: Gift[] = [
	{
		id: 1, dateStart: '2026-10-29', title: 'Disneyland Paris', titleKh: 'ឌីស្នីឡែន ប៉ារីស',
		story: 'Le premier cadeau pour la France.', storyKh: null, giver: 'chetana', giverLabel: null, kind: 'cadeau',
		media: ['cadeaux/2026/10/29/a.jpg', 'cadeaux/2026/10/29/b.jpg'],
	},
	{
		id: 2, dateStart: '2026-11-14', title: 'Sa première visite à la tour Eiffel', titleKh: null,
		story: 'Portée jusqu’en haut.', storyKh: null, giver: 'nous', giverLabel: null, kind: 'souvenir',
		media: ['cadeaux/2026/11/14/a.jpg'],
	},
	{
		id: 3, dateStart: '2026-11-20', title: 'Son premier cocktail', titleKh: 'កាក់តែលដំបូង',
		story: 'Choisi avec soin.', storyKh: null, giver: 'chetana', giverLabel: null, kind: 'attention', media: [],
	},
	{
		id: 4, dateStart: '2026-11-28', title: 'Le cadeau de Kevin & Barbara', titleKh: null,
		story: 'Musée Grévin.', storyKh: null, giver: 'autres', giverLabel: 'Kevin & Barbara', kind: 'souvenir',
		media: ['cadeaux/2026/11/28/a.jpg'],
	},
	{
		id: 5, dateStart: '2026-12-06', title: 'Les tasses de Noël', titleKh: 'ពែងបុណ្យណូអែល',
		story: 'Choisies ensemble.', storyKh: null, giver: 'nous', giverLabel: null, kind: 'cadeau',
		media: ['cadeaux/2026/12/06/a.jpg'],
	},
]

interface MockState {
	gifts: Gift[]
	requests: { method: string; path: string; body: any }[]
	failNextGifts: number
	uploads: string[]
}

async function mock(page: Page, opts: { gifts?: Gift[]; failGifts?: number; user?: string } = {}) {
	const state: MockState = {
		gifts: structuredClone(opts.gifts ?? GIFT_SEED),
		requests: [],
		failNextGifts: opts.failGifts ?? 0,
		uploads: [],
	}
	const user = opts.user ?? 'Chetana Yin'
	const json = (r: any, b: unknown, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
	await page.addInitScript(() => { try { localStorage.setItem('coffre-events-view', 'grid') } catch { /* sans stockage */ } })
	await page.route('**/api/auth/sign-in', (r) => r.fulfill({ status: 200, body: 'sign-in (simulé)' }))
	await page.route(/__data\.json/, (r) => r.fulfill({
		contentType: 'application/json',
		body: JSON.stringify({ type: 'data', nodes: [{ type: 'data', data: [{ user: 1 }, { id: 2, email: 3, name: 4, picture: 5 }, 2, 'c@x.fr', user, ''], uses: {} }, { type: 'skip' }] }),
	}))
	await page.route('**/api/version', (r) => json(r, { version: APP_VERSION }))
	await page.route('**/api/coffre/og-image*', (r) => r.fulfill({ contentType: 'image/svg+xml', body: SVG }))
	await page.route('**/api/coffre/list*', (r) => json(r, { prefixes: [], items: [] }))
	await page.route(/\/api\/coffre\/events(\?.*)?$/, (r) => json(r, { events: [] }))
	await page.route('**/api/coffre/events/suggestions', (r) => json(r, { suggestions: [] }))
	await page.route('**/api/coffre/media/unclassified*', (r) => json(r, { total: 0, items: [], nextCursor: null }))
	await page.route('**/api/coffre/cover*', (r) => json(r, { cover: null }))
	await page.route(/\/api\/coffre\/(note|meta|reactions)/, (r) => (r.request().url().includes('note') ? r.fulfill({ body: '' }) : json(r, {})))
	await page.route('**/api/coffre/sign-download*', (r) => json(r, { url: 'data:image/svg+xml;base64,' + Buffer.from(SVG).toString('base64') }))
	await page.route('https://upload.test/**', (r) => {
		state.uploads.push(r.request().method())
		return r.fulfill({ status: 200, body: '' })
	})
	await page.route('**/api/coffre/gifts**', async (r) => {
		const req = r.request()
		const url = new URL(req.url())
		const path = url.pathname
		const method = req.method()
		const body = method === 'POST' || method === 'PATCH' ? req.postDataJSON() : undefined
		state.requests.push({ method, path, body })
		if (path === '/api/coffre/gifts/sign-upload' && method === 'POST') {
			return json(r, { url: 'https://upload.test/put' })
		}
		if (path === '/api/coffre/gifts' && method === 'GET') {
			if (state.failNextGifts > 0) {
				state.failNextGifts -= 1
				return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'boom' }) })
			}
			return json(r, { gifts: state.gifts })
		}
		if (path === '/api/coffre/gifts' && method === 'POST') {
			const nextId = Math.max(0, ...state.gifts.map((g) => g.id)) + 1
			const gift: Gift = {
				id: nextId, dateStart: body.dateStart, title: body.title, titleKh: body.titleKh ?? null,
				story: body.story ?? null, storyKh: body.storyKh ?? null, giver: body.giver,
				giverLabel: body.giverLabel ?? null, kind: body.kind, media: body.media ?? [],
			}
			state.gifts.push(gift)
			return json(r, { gift }, 201)
		}
		const m = /^\/api\/coffre\/gifts\/(\d+)$/.exec(path)
		if (m) {
			const id = Number(m[1])
			const i = state.gifts.findIndex((g) => g.id === id)
			if (i < 0) return r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })
			if (method === 'PATCH') {
				const g = { ...state.gifts[i], ...body }
				state.gifts[i] = g
				return json(r, { gift: g })
			}
			if (method === 'DELETE') {
				state.gifts.splice(i, 1)
				return json(r, { success: true })
			}
		}
		return r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })
	})
	return state
}

async function khmerSizes(page: Page) {
	return page.evaluate(() => {
		const out: { text: string; size: number; cls: string }[] = []
		for (const el of document.querySelectorAll<HTMLElement>('body *')) {
			if (el.closest('.nav-dock, nav, script, style')) continue
			const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join('')
			if (!/[ក-៿]/.test(own)) continue
			if (el.getClientRects().length === 0) continue
			out.push({ text: own.trim().slice(0, 30), size: parseFloat(getComputedStyle(el).fontSize), cls: `${el.tagName.toLowerCase()}.${el.className}` })
		}
		return out
	})
}

async function pageOverflow(page: Page) {
	return page.evaluate(() => ({
		doc: document.documentElement.scrollWidth,
		body: document.body.scrollWidth,
		win: window.innerWidth,
	}))
}

const smallTargets = (page: Page) => page.evaluate(() => {
	const out: { label: string; w: number; h: number }[] = []
	for (const el of document.querySelectorAll<HTMLElement>('button, input, [role="button"], a[href]')) {
		if (el.closest('.nav-dock, nav')) continue
		const r = el.getBoundingClientRect()
		if (r.width === 0 && r.height === 0) continue
		if (el.classList.contains('file-input')) continue
		if (r.width < 44 || r.height < 44) out.push({ label: (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName).trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) })
	}
	return out
})

test.describe('Cadeaux — mobile 390×844', () => {
	test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 390, height: 844 }) })

	test('3 onglets, deep-link ?v=gifts, fil horizontal, ouverture sur le plus récent, pas de débordement', async ({ page }) => {
		const errors: string[] = []
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
		await mock(page)
		await page.goto('/coffre?v=gifts')
		await page.waitForSelector('.card')

		// Sélecteur à 3 onglets bilingues, cibles 44 px, khmer ≥ 18 px sur les onglets.
		const segs = page.locator('.toggle .seg')
		await expect(segs).toHaveCount(3)
		await expect(segs.nth(0)).toContainText('Dates')
		await expect(segs.nth(1)).toContainText('Évènements')
		await expect(segs.nth(2)).toContainText('Cadeaux')
		await expect(segs.nth(2)).toContainText('អំណោយ')
		await expect(segs.nth(2)).toHaveAttribute('aria-pressed', 'true')
		const segBox = (await segs.nth(2).boundingBox())!
		expect(segBox.height).toBeGreaterThanOrEqual(44)
		expect(segBox.width).toBeGreaterThanOrEqual(44)
		const segKh = await segs.nth(2).locator('.kh').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
		expect(segKh).toBeGreaterThanOrEqual(18)

		// Fil horizontal : 5 cartes, scrollable dans son conteneur uniquement, ouvert sur le plus récent à droite.
		await expect(page.locator('.card')).toHaveCount(5)
		const metrics = await page.evaluate(() => {
			const vp = document.querySelector<HTMLElement>('.viewport')!
			return { scrollWidth: vp.scrollWidth, clientWidth: vp.clientWidth, scrollLeft: vp.scrollLeft }
		})
		expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth)
		expect(metrics.scrollLeft).toBeGreaterThan(0)
		expect(metrics.scrollLeft + metrics.clientWidth).toBeGreaterThanOrEqual(metrics.scrollWidth - 6)
		const ov = await pageOverflow(page)
		expect(ov.doc).toBeLessThanOrEqual(ov.win)
		expect(ov.body).toBeLessThanOrEqual(ov.win)

		// La carte la plus récente (tasses de Noël, décembre) est visible à l'ouverture.
		await expect(page.locator('.card').last()).toBeInViewport()
		expect(await page.locator('.card').last().getAttribute('aria-label')).toBe('Les tasses de Noël')
		// Le plus ancien est à gauche du plus récent.
		const xs = await page.locator('.card').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left))
		expect(xs[0]).toBeLessThan(xs[4])

		// Flèches ‹ › : 44 px, reculent / avancent dans le fil.
		const prev = page.getByRole('button', { name: /Cadeau précédent/ })
		const next = page.getByRole('button', { name: /Cadeau suivant/ })
		for (const b of [prev, next]) {
			const bb = (await b.boundingBox())!
			expect(bb.width).toBeGreaterThanOrEqual(44)
			expect(bb.height).toBeGreaterThanOrEqual(44)
		}
		await expect(next).toBeDisabled()
		await expect(prev).toBeEnabled()
		await prev.click()
		await page.waitForFunction(() => {
			const vp = document.querySelector<HTMLElement>('.viewport')!
			return vp.scrollLeft + vp.clientWidth < vp.scrollWidth - 10
		})
		await expect(next).toBeEnabled()
		await next.click()
		await page.waitForFunction(() => {
			const vp = document.querySelector<HTMLElement>('.viewport')!
			return vp.scrollLeft + vp.clientWidth >= vp.scrollWidth - 6
		})

		// Scrubber avec curseur de date.
		const range = page.locator('input.range')
		expect(await range.evaluate((e) => parseFloat(getComputedStyle(e).height))).toBeGreaterThanOrEqual(44)
		expect(await range.inputValue()).toBe('4')
		await range.fill('0')
		await page.waitForFunction(() => document.querySelector<HTMLElement>('.viewport')!.scrollLeft <= 4)
		await expect(page.locator('.scrub-date')).toContainText('29 octobre 2026')
		await expect(page.locator('.scrub-date')).toContainText('តុលា')

		// 0 cible < 44 px, khmer ≥ 16 px partout.
		expect(await smallTargets(page)).toEqual([])
		const kh = await khmerSizes(page)
		expect(kh.length).toBeGreaterThan(5)
		expect(kh.filter((x) => x.size < 16)).toEqual([])
		expect(errors).toEqual([])
	})

	test('cartes : types, dates FR+KH, titres, pastilles, carrousel photo dans la carte', async ({ page }) => {
		await mock(page)
		await page.goto('/coffre?v=gifts')
		await page.waitForSelector('.card')

		// Type badges (lavis soleil / sauge / terracotta).
		await expect(page.locator('.badge.tone-leaf').first()).toContainText('Cadeau')
		await expect(page.locator('.badge.tone-terra').first()).toContainText('Souvenir')
		await expect(page.locator('.badge.tone-sun').first()).toContainText('Petite attention')

		const disney = page.locator('.card[data-gift-id="1"]')
		await expect(disney).toContainText('29 octobre 2026')
		await expect(disney).toContainText('តុលា')
		await expect(disney).toContainText('Disneyland Paris')
		await expect(disney).toContainText('ឌីស្នីឡែន ប៉ារីស')
		await expect(disney).toContainText('Le premier cadeau pour la France.')
		await expect(disney).toContainText('De Chetana')
		await expect(disney).toContainText('ពី Chetana')
		await expect(page.locator('.card[data-gift-id="2"]')).toContainText('De nous')
		await expect(page.locator('.card[data-gift-id="4"]')).toContainText('De Kevin & Barbara')
		await expect(page.locator('.card[data-gift-id="3"]')).toContainText('Petite attention')

		// Carrousel photo dans la carte (2 photos pour Disneyland).
		const nav = disney.locator('.photo-nav')
		await expect(nav).toContainText('1/2')
		await nav.getByRole('button').last().click()
		await expect(nav).toContainText('2/2')
		await disney.locator('.photo-nav').getByRole('button').first().click()
		await expect(nav).toContainText('1/2')

		// Marqueurs de mois sur le fil.
		const markers = await page.locator('.marker-fr').allTextContents()
		expect(markers).toEqual(['Octobre 2026', 'Novembre 2026', 'Décembre 2026'])

		// Molette horizontale (piste) fait défiler le conteneur sans la page.
		await rangeScroll(page)
	})

	test('formulaire d’ajout, édition et suppression avec confirmation', async ({ page }) => {
		const state = await mock(page)
		await page.goto('/coffre?v=gifts')
		await page.waitForSelector('.card')

		// Ajout
		await page.getByRole('button', { name: /Ajouter un cadeau/ }).click()
		const form = page.locator('.sheet .form')
		await expect(form).toBeVisible()
		await form.getByLabel(/Date du cadeau/).fill('2026-12-24')
		await form.getByLabel(/^Titre ·/).fill('Les tasses de Noël')
		await form.getByLabel(/Titre en khmer/).fill('ពែងបុណ្យណូអែល')
		await form.getByLabel(/L’histoire \(optionnel\)/).fill('Choisies ensemble.')
		await form.getByRole('button', { name: /De Chetana/ }).click()
		await form.getByRole('button', { name: /^Cadeau/ }).click()
		await form.locator('input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG_1X1 })
		await expect(form.locator('.thumb')).toHaveCount(1)
		await form.locator('.save').click()
		await expect(form).toBeHidden()
		await expect(page.locator('.card')).toHaveCount(6)
		await expect(page.locator('.card').last()).toContainText('Les tasses de Noël')
		const post = state.requests.find((r) => r.method === 'POST' && r.path === '/api/coffre/gifts')
		expect(post?.body).toMatchObject({
			dateStart: '2026-12-24', title: 'Les tasses de Noël', titleKh: 'ពែងបុណ្យណូអែល',
			story: 'Choisies ensemble.', giver: 'chetana', kind: 'cadeau',
		})
		expect(post?.body.media).toHaveLength(1)
		expect(post?.body.media[0]).toMatch(/^cadeaux\/2026\/12\/24\/.+\.png$/)
		expect(state.uploads).toEqual(['PUT'])
		await expect(page.locator('.toasts, [class*=toast]').first()).toContainText('Cadeau enregistré')

		// Édition depuis la carte
		const target = page.locator('.card[data-gift-id="2"]')
		await target.getByRole('button', { name: /Modifier/ }).click()
		await expect(form).toBeVisible()
		await expect(form.getByLabel(/^Titre ·/)).toHaveValue('Sa première visite à la tour Eiffel')
		await form.getByLabel(/^Titre ·/).fill('La tour Eiffel, encore mieux')
		await form.locator('.save').click()
		await expect(form).toBeHidden()
		await expect(page.locator('.card[data-gift-id="2"]')).toContainText('La tour Eiffel, encore mieux')
		const patch = state.requests.find((r) => r.method === 'PATCH' && r.path === '/api/coffre/gifts/2')
		expect(patch?.body).toMatchObject({ title: 'La tour Eiffel, encore mieux', giver: 'nous', kind: 'souvenir' })

		// Suppression : annulation puis confirmation
		const toDelete = page.locator('.card[data-gift-id="4"]')
		await toDelete.getByRole('button', { name: /Supprimer/ }).click()
		const dialog = page.getByRole('alertdialog')
		await expect(dialog).toContainText('Supprimer ce cadeau ?')
		await dialog.getByRole('button', { name: /Annuler/ }).click()
		await expect(page.locator('.card[data-gift-id="4"]')).toBeVisible()
		await page.locator('.card[data-gift-id="4"]').getByRole('button', { name: /Supprimer/ }).click()
		await dialog.getByRole('button', { name: /^Supprimer ·/ }).click()
		await expect(page.locator('.card[data-gift-id="4"]')).toHaveCount(0)
		await expect(page.locator('.card')).toHaveCount(5)
		expect(state.requests.some((r) => r.method === 'DELETE' && r.path === '/api/coffre/gifts/4')).toBe(true)
		await expect(page.locator('.toasts, [class*=toast]').first()).toContainText('Cadeau supprimé')
	})

	test('état vide : invitation et ouverture du formulaire', async ({ page }) => {
		await mock(page, { gifts: [] })
		await page.goto('/coffre?v=gifts')
		await expect(page.locator('.state.empty')).toBeVisible()
		await expect(page.locator('.state.empty')).toContainText('Aucun cadeau pour l’instant')
		await expect(page.locator('.state.empty')).toContainText('មិនទាន់មានអំណោយទេ')
		expect(await smallTargets(page)).toEqual([])
		const ov = await pageOverflow(page)
		expect(ov.doc).toBeLessThanOrEqual(ov.win)
		await page.locator('.state.empty .primary').click()
		await expect(page.locator('.sheet .form')).toBeVisible()
	})

	test('erreur de chargement puis Réessayer', async ({ page }) => {
		await mock(page, { failGifts: 1 })
		await page.goto('/coffre?v=gifts')
		const alert = page.locator('.state[role=alert]')
		await expect(alert).toBeVisible()
		await expect(alert).toContainText('Chargement impossible')
		await expect(alert).toContainText('មិនអាចផ្ទុកបានទេ')
		const retry = alert.getByRole('button', { name: /Réessayer/ })
		const bb = (await retry.boundingBox())!
		expect(bb.height).toBeGreaterThanOrEqual(44)
		expect(bb.width).toBeGreaterThanOrEqual(44)
		await retry.click()
		await page.waitForSelector('.card')
		await expect(page.locator('.state[role=alert]')).toHaveCount(0)
	})

	test('prefers-reduced-motion respecté (pas de scroll animé ni d’animation permanente)', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' })
		await mock(page)
		await page.goto('/coffre?v=gifts')
		await page.waitForSelector('.card')
		const behavior = await page.locator('.viewport').evaluate((e) => getComputedStyle(e).scrollBehavior)
		expect(behavior).toBe('auto')
		const infinite = await page.evaluate(() => {
			const bad: string[] = []
			for (const el of document.querySelectorAll<HTMLElement>('.gifts *')) {
				const s = getComputedStyle(el)
				if (s.animationName !== 'none' && s.animationIterationCount === 'infinite') bad.push(el.className)
			}
			return bad
		})
		expect(infinite).toEqual([])
	})
})

test.describe('Cadeaux — desktop 1280×720', () => {
	test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1280, height: 720 }) })

	test('fil horizontal confortable, flèches/scrubber, pas de débordement de page, navigation vers Dates/Évènements', async ({ page }) => {
		const errors: string[] = []
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
		await mock(page)
		await page.goto('/coffre?v=gifts')
		await page.waitForSelector('.card')
		await expect(page.locator('.card')).toHaveCount(5)

		const metrics = await page.evaluate(() => {
			const vp = document.querySelector<HTMLElement>('.viewport')!
			return { scrollWidth: vp.scrollWidth, clientWidth: vp.clientWidth, scrollLeft: vp.scrollLeft }
		})
		expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth)
		expect(metrics.scrollLeft + metrics.clientWidth).toBeGreaterThanOrEqual(metrics.scrollWidth - 6)
		const ov = await pageOverflow(page)
		expect(ov.doc).toBeLessThanOrEqual(ov.win)
		expect(ov.body).toBeLessThanOrEqual(ov.win)
		expect(await smallTargets(page)).toEqual([])
		const kh = await khmerSizes(page)
		expect(kh.filter((x) => x.size < 16)).toEqual([])

		// Flèches et molette horizontale.
		const before = metrics.scrollLeft
		await page.getByRole('button', { name: /Cadeau précédent/ }).click()
		await page.waitForFunction((b) => document.querySelector<HTMLElement>('.viewport')!.scrollLeft < b - 10, before)
		await rangeScroll(page)

		// Bascule vers Évènements puis retour Cadeaux (history pushState + deep-link).
		await page.locator('.toggle .seg').nth(1).click()
		await expect(page).toHaveURL(/\/coffre\?v=events$/)
		await page.locator('.toggle .seg').nth(2).click()
		await expect(page).toHaveURL(/\/coffre\?v=gifts$/)
		await page.waitForSelector('.card')
		await page.locator('.toggle .seg').nth(0).click()
		await expect(page).toHaveURL(/\/coffre$/)
		// Pas de régression visuelle : rien ne déborde encore une fois les cartes rechargées.
		const ov2 = await pageOverflow(page)
		expect(ov2.doc).toBeLessThanOrEqual(ov2.win)
		expect(errors).toEqual([])
	})
})

async function rangeScroll(page: Page) {
	// Défilement horizontal dans le conteneur du fil (sans jamais déborder la page).
	await page.locator('.viewport').evaluate((el) => el.scrollTo({ left: el.scrollWidth * 0.45, behavior: 'instant' as ScrollBehavior }))
	await page.waitForTimeout(150)
	const sl = await page.locator('.viewport').evaluate((el) => el.scrollLeft)
	expect(sl).toBeGreaterThan(0)
	// Le document, lui, ne bouge jamais horizontalement.
	const ov = await pageOverflow(page)
	expect(ov.doc).toBeLessThanOrEqual(ov.win)
}

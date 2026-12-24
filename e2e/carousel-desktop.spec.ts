import { test, expect, type Page } from '@playwright/test'
import { ev, mockCoffre } from './support/coffre-mocks'

// Carrousel « Album » des évènements : desktop 1280×720 (barre de navigation haute) et mobile 390×844.
const PW_CHROME_PATH = process.env.PW_CHROME_PATH
if (PW_CHROME_PATH) test.use({ launchOptions: { executablePath: PW_CHROME_PATH } })
test.use({ baseURL: 'http://localhost:5174' })

const EVENTS = [
	ev(1, 'Disneyland Paris', 'ឌីស្នីឡែន ប៉ារីស', '2026-11-30', '2026-11-30', { upcoming: true, place: 'Paris', count: 0, cover: '2026/10/11/p00.jpg' }),
	ev(2, 'Week-end à Lyon', 'ចុងសប្តាហ៍នៅលីយ៉ុង', '2026-10-10', '2026-10-12', { place: 'Lyon', cover: '2026/10/11/p00.jpg', count: 14 }),
	ev(3, 'Noël à Paris', 'បុណ្យណូអែល', '2025-12-24', '2025-12-26', { place: 'Paris', cover: '2026/10/11/p01.jpg', count: 22 }),
]

async function openAlbum(page: Page) {
	await mockCoffre(page, { auth: 'real', view: 'album', events: EVENTS })
	await page.goto('/coffre?v=events')
	await page.waitForSelector('.slot[data-center]')
	await page.waitForTimeout(600)
}

const VIEWPORTS = [
	{ label: 'desktop-1280x720', width: 1280, height: 720, mobile: false },
	{ label: 'mobile-390x844', width: 390, height: 844, mobile: true },
] as const

for (const vp of VIEWPORTS) {
	test(`carrousel album ${vp.label} : scène lisible, pas de débordement, 0 erreur console`, async ({ browser }) => {
		const ctx = await browser.newContext({
			baseURL: 'http://localhost:5174',
			viewport: { width: vp.width, height: vp.height },
			deviceScaleFactor: vp.mobile ? 2 : 1,
			isMobile: vp.mobile,
			hasTouch: vp.mobile,
		})
		const page = await ctx.newPage()
		const errors: string[] = []
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
		page.on('pageerror', (e) => errors.push(e.message))
		await openAlbum(page)

		const m = await page.evaluate(() => {
			const stage = document.querySelector('.stage')!.getBoundingClientRect()
			const scrub = document.querySelector('.scrub')!.getBoundingClientRect()
			const dock = document.querySelector('.nav-dock')!.getBoundingClientRect()
			const card = document.querySelector('.slot[data-center] .album')!.getBoundingClientRect()
			return {
				stageH: stage.height,
				stageTop: stage.top,
				stageBottom: stage.bottom,
				scrubBottom: scrub.bottom,
				dockTop: dock.top,
				dockBottom: dock.bottom,
				cardW: card.width,
				cardH: card.height,
				docW: document.documentElement.scrollWidth,
				bodyW: document.body.scrollWidth,
				innerW: innerWidth,
				innerH: innerHeight,
			}
		})
		expect(m.stageH, `hauteur du stage (${Math.round(m.stageH)}px)`).toBeGreaterThan(200)
		expect(m.cardH).toBeGreaterThan(120)
		expect(m.cardW).toBeGreaterThan(120)
		expect(m.scrubBottom).toBeLessThanOrEqual(m.innerH + 0.5)
		expect(m.docW).toBeLessThanOrEqual(m.innerW)
		expect(m.bodyW).toBeLessThanOrEqual(m.innerW)
		if (vp.mobile) {
			expect(m.dockTop).toBeGreaterThan(m.innerH / 2)
			expect(m.scrubBottom).toBeLessThanOrEqual(m.dockTop - 8 + 0.5)
		} else {
			expect(m.dockTop).toBeLessThan(60)
			expect(m.stageTop).toBeGreaterThan(m.dockBottom)
		}
		expect(errors).toEqual([])
		await ctx.close()
	})
}

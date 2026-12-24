import { test, expect, type Page } from '@playwright/test'
import { mockCoffre } from './support/coffre-mocks'

// États d'erreur du chat (fetchMessages) et du coffre (listObjects) : un échec réseau/serveur
// ne doit pas ressembler à un fil vide ou un coffre vide ; il propose « Réessayer ».
const PW_CHROME_PATH = process.env.PW_CHROME_PATH
if (PW_CHROME_PATH) test.use({ launchOptions: { executablePath: PW_CHROME_PATH } })
import { APP_VERSION } from '../src/lib/version'
test.use({ baseURL: 'http://localhost:5174' })

const MESSAGES = [
	{
		id: 'm1', author: 'Lys', text: 'ចាស! ត្រូវហើយ',
		fr: "Oui ! C'est ça.", en: '', kh: 'ចាស! ត្រូវហើយ', lang: 'kh', ts: '2026-12-23T18:42:00+01:00',
	},
]

const realErrors = (page: Page) => {
	const errors: string[] = []
	page.on('console', (m) => {
		if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text())
	})
	page.on('pageerror', (e) => errors.push(e.message))
	return errors
}

const VIEWPORTS = [
	{ label: 'mobile-390x844', width: 390, height: 844, mobile: true },
	{ label: 'desktop-1280x720', width: 1280, height: 720, mobile: false },
] as const

for (const vp of VIEWPORTS) {
	test.describe(`états d'erreur — ${vp.label}`, () => {
		test.use({
			baseURL: 'http://localhost:5174',
			viewport: { width: vp.width, height: vp.height },
			deviceScaleFactor: vp.mobile ? 2 : 1,
			isMobile: vp.mobile,
			hasTouch: vp.mobile,
		})

		test('chat : échec de chargement -> état erreur + Réessayer, pas de fil vide', async ({ page }) => {
			const errors = realErrors(page)
			let calls = 0
			let fail = true
			await page.route('**/api/**', (route) => {
				const p = new URL(route.request().url()).pathname
				const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
				if (p === '/api/chat/messages') {
					calls += 1
					return fail ? json({ error: 'boom' }, 500) : json(MESSAGES)
				}
				if (p === '/api/version') return json({ version: APP_VERSION })
				if (p === '/api/chat/reactions') return json({})
				if (p === '/api/chat/lessons') return json([])
				if (p === '/api/flashcards/progress') return json({ xp: 0 })
				return json({})
			})
			await page.goto('/chat')
			const state = page.locator('.empty.error-state')
			await expect(state).toBeVisible()
			await expect(state).toHaveAttribute('role', 'alert')
			await expect(state.locator('.empty-icon svg')).toHaveCount(1)
			await expect(page.locator('.empty-sub')).toHaveCount(0) // jamais le message « Pas encore de messages »
			const retry = state.locator('.retry-btn')
			await expect(retry).toBeVisible()
			expect(await retry.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vp.width)

			const before = calls
			fail = false
			await retry.click()
			await expect(page.locator('.bubble')).toHaveCount(1)
			await expect(state).toHaveCount(0)
			expect(calls).toBe(before + 1)
			expect(errors).toEqual([])
		})

		test('coffre : échec de listObjects -> état erreur + Réessayer, pas « Aucune photo »', async ({ page }) => {
			const errors = realErrors(page)
			await mockCoffre(page, { auth: 'real', view: null, events: [] })
			let rootCalls = 0
			let fail = true
			await page.route('**/api/coffre/list*', (route) => {
				const prefix = new URL(route.request().url()).searchParams.get('prefix') ?? ''
				const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
				if (prefix === '') {
					rootCalls += 1
					if (fail) return json({ error: 'boom' }, 500)
					return json({ prefixes: ['2026/'], items: [] })
				}
				if (prefix === '2026/') return json({ prefixes: ['2026/10/'], items: [] })
				return json({ prefixes: [], items: [] })
			})
			await page.goto('/coffre')
			const errorBox = page.locator('.list .error[role="alert"]')
			await expect(errorBox).toBeVisible()
			await expect(errorBox).toContainText('Erreur de chargement')
			await expect(page.locator('.list .empty')).toHaveCount(0)
			const retry = errorBox.locator('button')
			expect(await retry.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
			const before = rootCalls
			fail = false
			await retry.click()
			await expect(page.locator('.list .card')).toHaveCount(1)
			await expect(errorBox).toHaveCount(0)
			expect(rootCalls).toBe(before + 1)
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vp.width)
			expect(errors).toEqual([])
		})
	})
}

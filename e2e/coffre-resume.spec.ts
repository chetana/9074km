import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { mockCoffre, LYON } from './support/coffre-mocks'

// Résumé « en un coup d'œil » d'un évènement : vraie pile (serveur 5174), API simulées.
test.use({ baseURL: 'http://localhost:5174' })
test.beforeEach(async ({ page, isMobile }) => { if (isMobile) await page.setViewportSize({ width: 390, height: 844 }) })
const SHOTS = 'docs/captures'
mkdirSync(SHOTS, { recursive: true })
const shot = () => `${SHOTS}/resume-evenement-${test.info().project.name === 'iphone-14-pro' ? 'mobile' : 'desktop'}.png`

const TEMPLATE = { fr: 'Du samedi 10 octobre 2026 au lundi 12 octobre 2026, « Week-end à Lyon » à Lyon : 10 photos et 1 vidéo sur 3 jours.', kh: 'ចាប់ពីថ្ងៃសៅរ៍ 10 តុលា 2026 ដល់ថ្ងៃច័ន្ទ 12 តុលា 2026 «ចុងសប្តាហ៍នៅលីយ៉ុង» នៅ Lyon ៖ រូបភាព 10 និងវីដេអូ 1 ក្នុងរយៈពេល 3 ថ្ងៃ។', source: 'template' }
const AI = { fr: 'Trois jours à Lyon, du 10 au 12 octobre 2026. Il en reste 10 photos et 1 vidéo, prises le matin et l’après-midi.', kh: 'បីថ្ងៃនៅលីយ៉ុង ពីថ្ងៃទី 10 ដល់ទី 12 ខែតុលា ឆ្នាំ 2026។ មានរូបភាព 10 និងវីដេអូ 1 ថតពេលព្រឹក និងរសៀល។', source: 'ai' }
const AGAIN = { ...AI, fr: 'Un week-end à Lyon sur 3 jours. On y retrouve 10 photos et 1 vidéo.' }

async function openEvent(page: Page) {
	const errors: string[] = []
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
	page.on('pageerror', (e) => errors.push(String(e)))
	await mockCoffre(page, { auth: 'real', events: [LYON] })
	const calls: string[] = []
	let release!: () => void
	const gate = new Promise<void>((r) => { release = r })
	let releaseAi!: () => void
	const aiGate = new Promise<void>((r) => { releaseAi = r })
	await page.route(/\/api\/coffre\/events\/\d+\/summary/, async (route) => {
		const u = new URL(route.request().url())
		calls.push(`${route.request().method()} ${u.pathname.split('/summary')[1]}${u.search}`)
		if (route.request().method() === 'POST') {
			await gate
			return route.fulfill({ json: { summary: AGAIN, pending: false, limited: false } })
		}
		if (u.search !== '?wait=1') return route.fulfill({ json: { summary: TEMPLATE, pending: true } })
		await aiGate
		return route.fulfill({ json: { summary: AI, pending: false } })
	})
	await page.goto('/coffre?v=events&e=2')
	return { errors, calls, release, releaseAi }
}

test('carte résumé : repli immédiat, texte IA, puis régénération', async ({ page }) => {
	const { errors, calls, release, releaseAi } = await openEvent(page)
	const card = page.getByRole('region', { name: /En un coup d’œil/ })
	await expect(card).toBeVisible()
	await expect(card).toContainText(TEMPLATE.fr)
	releaseAi()
	await expect(card).toContainText(AI.fr)
	await expect(card.locator('[lang="km"]').filter({ hasText: AI.kh })).toBeVisible()
	await expect(card.getByText('résumé automatique simplifié')).toHaveCount(0)
	// La grille reste atteignable sans que la carte prenne l'écran.
	expect((await card.boundingBox())!.height).toBeLessThan(330)
	await card.evaluate((el) => el.scrollIntoView({ block: 'center' }))
	await page.screenshot({ path: shot() })

	const regen = card.getByRole('button', { name: /Régénérer/ })
	expect((await regen.boundingBox())!.height).toBeGreaterThanOrEqual(44)
	await regen.click()
	await expect(regen).toBeDisabled()
	await expect(card).toHaveAttribute('aria-busy', 'true')
	release()
	await expect(card).toContainText(AGAIN.fr)
	await expect(regen).toBeEnabled()
	expect(calls).toEqual(['GET ', 'GET ?wait=1', 'POST /regenerate'])
	expect(errors).toEqual([])
})

test('repli définitif : mention discrète', async ({ page }) => {
	await mockCoffre(page, { auth: 'real', events: [LYON] })
	await page.goto('/coffre?v=events&e=2')
	const card = page.getByRole('region', { name: /En un coup d’œil/ })
	await expect(card).toContainText('résumé automatique simplifié')
})

import { test, expect, type Page } from '@playwright/test';
import { mockCoffre, ALL_EVENTS, NOEL, photoPaths } from './support/coffre-mocks';
import { parseQuery, eventMatches, filterMedia } from '../src/lib/coffre-search';

test.use({ baseURL: 'http://localhost:5174' });

const PHOTOS = photoPaths('2026-12-25', 4);
const VIDEO = '2026/12/25/veillee.mp4';

async function setup(page: Page) {
	const errors: string[] = [];
	page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
	page.on('pageerror', (e) => errors.push(e.message));
	await mockCoffre(page, { auth: 'real', events: ALL_EVENTS, mediaPaths: [...PHOTOS, VIDEO] });
	const calls: string[] = [];
	// L'endpoint est testé côté serveur ; ici on rejoue la même logique pure sur les fixtures.
	await page.route('**/api/coffre/search*', (route) => {
		const u = new URL(route.request().url());
		calls.push(u.searchParams.get('q')!);
		const terms = parseQuery(u.searchParams.get('q')!);
		const events = ALL_EVENTS.filter((e) => eventMatches(e, terms));
		const byDate = terms.some((t) => t.day !== undefined || t.month !== undefined);
		const media = byDate ? filterMedia([...PHOTOS, VIDEO], u.searchParams.get('kind') as 'all', u.searchParams.get('sort') as 'desc') : [];
		return route.fulfill({
			json: {
				events,
				eventsTotal: events.length,
				media: media.map((path) => ({ path, day: '2026-12-25', kind: path.endsWith('.mp4') ? 'video' : 'image' })),
				mediaTotal: media.length
			}
		});
	});
	return { errors, calls };
}

const shot = (page: Page, project: string, desktop: string | null, mobile: string | null) => {
	const name = project === 'iphone-14-pro' ? mobile : desktop;
	return name ? page.screenshot({ path: `docs/captures/${name}.png` }) : null;
};
const openButton = (page: Page) => page.getByRole('button', { name: /^Rechercher dans le coffre/ });
const field = (page: Page) => page.getByRole('textbox', { name: /^Rechercher dans le coffre/ });

test('recherche d’un évènement : aide, résultat surligné, ouverture et retour', async ({ page }, info) => {
	const { errors, calls } = await setup(page);
	await page.goto('/coffre?v=events');
	await openButton(page).click();
	await expect(page.getByText('Cherche un évènement, un lieu, une date, un fichier…')).toBeVisible();
	await field(page).pressSequentially('noel', { delay: 40 });
	const card = page.locator('.search-panel .card').filter({ hasText: 'Noël à Paris' });
	await expect(card).toBeVisible();
	await expect(card.locator('mark')).toHaveText('Noël');
	expect(calls).toEqual(['noel']); // debounce : une seule requête
	await shot(page, info.project.name, 'recherche-desktop', 'recherche-mobile');
	await card.click();
	await expect(page).toHaveURL(new RegExp(`e=${NOEL.id}`));
	await expect(page.locator('.search-panel')).toHaveCount(0);
	await page.goBack();
	await expect(field(page)).toHaveValue('noel');
	await page.keyboard.press('Escape');
	await expect(page.locator('.search-panel')).toHaveCount(0);
	await expect(page).toHaveURL(/v=events$/);
	expect(errors).toEqual([]);
});

test('« / » ouvre la recherche ; recherche par date, visionneuse et état vide', async ({ page }) => {
	const { errors } = await setup(page);
	await page.goto('/coffre');
	await expect(openButton(page)).toBeVisible();
	// À la première visite l’app se recharge une fois : une touche tapée pendant ce temps est perdue.
	await expect(async () => {
		await page.keyboard.press('/');
		await expect(field(page)).toBeFocused({ timeout: 1000 });
	}).toPass();
	await field(page).fill('25/12/2026');
	await expect(page.locator('.search-panel .cell')).toHaveCount(5);
	await expect(page.locator('.search-panel .day')).not.toContainText('2026 2026');
	// Rien de la vue couverte ne doit passer par-dessus (bouton « + » d’envoi).
	expect(await page.evaluate(() => { const b = document.querySelector('.fab')!.getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('.search-panel'); })).toBe(true);
	await page.locator('.search-panel .cell').first().locator('[role="button"], button').first().click();
	await expect(page.locator('.viewer, [role="dialog"]').first()).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.locator('.search-panel')).toBeVisible(); // Échap ferme d'abord la visionneuse
	await field(page).fill('zzzz');
	await expect(page.getByText('Aucun résultat pour « zzzz »')).toBeVisible();
	await page.getByRole('button', { name: /^Effacer la recherche/ }).click();
	await expect(page.getByText('Cherche un évènement, un lieu, une date, un fichier…')).toBeVisible();
	expect(errors).toEqual([]);
});

test('filtres dans un évènement : Photos / Vidéos, tri et sélection', async ({ page }, info) => {
	const { errors } = await setup(page);
	await page.goto(`/coffre?v=events&e=${NOEL.id}`);
	const type = page.getByRole('group', { name: /^Type de média/ });
	const tiles = page.locator('.grid > .cell:not(.ghost)');
	await expect(tiles).toHaveCount(5);
	await type.getByRole('button', { name: /^Vidéos 1/ }).click();
	await expect(tiles).toHaveCount(1);
	await type.getByRole('button', { name: /^Photos 4/ }).click();
	await expect(tiles).toHaveCount(4);
	await shot(page, info.project.name, null, 'filtres-evenement-mobile');
	const sort = page.getByRole('group', { name: /^Trier/ });
	await sort.getByRole('button', { name: /^Plus récent/ }).click();
	await expect(sort.getByRole('button', { name: /^Plus récent/ })).toHaveAttribute('aria-pressed', 'true');
	await expect(tiles).toHaveCount(4);
	for (const button of await page.locator('.filters button').all()) {
		expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	}
	expect(errors).toEqual([]);
});

import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Item 555 — « Notre maison à Montévrain » (/horloge) : 4 phases du ciel (horloge simulée),
// fenêtre allumée la nuit, avatars + clignements désynchronisés, statique en reduced-motion,
// « Ensemble depuis » + dates à fêter persistés en localStorage, navigation par le dock.
// Captures : EVIDENCE_DIR=evidence npx playwright test e2e/maison-555.spec.ts
const EVIDENCE = process.env.EVIDENCE_DIR;

async function shot(page: Page, name: string) {
	if (!EVIDENCE) return;
	mkdirSync(EVIDENCE, { recursive: true });
	await page.screenshot({ path: join(EVIDENCE, `555-apres-${name}.png`), animations: 'disabled' });
}

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('console', (msg) => {
		if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
	});
	page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
	return errors;
}

async function mockApis(page: Page) {
	await page.route(/\/api\/(chat|apprendre|flashcards|push)\//, (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === '/api/chat/messages') return route.fulfill({ contentType: 'application/json', body: '[]' });
		if (path === '/api/chat/reactions') return route.fulfill({ contentType: 'application/json', body: '{}' });
		if (path === '/api/chat/lessons') return route.fulfill({ contentType: 'application/json', body: '[]' });
		if (path === '/api/apprendre/progress') {
			return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ completed: [], stars: {}, xp: 0 }) });
		}
		if (path === '/api/flashcards/progress') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ xp: 0 }) });
		return route.fulfill({ contentType: 'application/json', body: '{}' });
	});
}

async function expectNoHorizontalOverflow(page: Page) {
	const m = await page.evaluate(() => {
		const vw = window.innerWidth;
		const pageEl = document.querySelector('.page') as HTMLElement | null;
		const bad: string[] = [];
		for (const sel of ['.hero-card', '.clock', '.mini-card', '.feasts-card', '.nav-dock']) {
			const el = document.querySelector(sel) as HTMLElement | null;
			if (!el) continue;
			const r = el.getBoundingClientRect();
			if (r.width === 0 || r.height === 0) continue;
			if (r.right > vw + 1 || r.left < -1) bad.push(`${sel} [${Math.round(r.left)},${Math.round(r.right)}]`);
		}
		return {
			vw,
			docW: document.documentElement.scrollWidth,
			bodyW: document.body.scrollWidth,
			pageScrollW: pageEl?.scrollWidth ?? 0,
			pageClientW: pageEl?.clientWidth ?? 0,
			bad,
		};
	});
	expect(m.docW, 'document ne déborde pas horizontalement').toBeLessThanOrEqual(m.vw);
	expect(m.bodyW, 'body ne déborde pas horizontalement').toBeLessThanOrEqual(m.vw);
	expect(m.pageScrollW, 'la page ne déborde pas horizontalement').toBeLessThanOrEqual(m.pageClientW + 1);
	expect(m.bad, `éléments hors viewport : ${m.bad.join(' | ')}`).toEqual([]);
}

async function expectKhmerReadable(page: Page, selector: string) {
	const info = await page.locator(selector).first().evaluate((el) => {
		const s = getComputedStyle(el);
		return {
			fontSize: parseFloat(s.fontSize),
			lineHeightRatio: parseFloat(s.lineHeight) / parseFloat(s.fontSize),
			fontStyle: s.fontStyle,
		};
	});
	expect(info.fontSize).toBeGreaterThanOrEqual(13);
	expect(info.lineHeightRatio).toBeGreaterThanOrEqual(1.55);
	expect(['italic', 'oblique']).not.toContain(info.fontStyle);
}

const PHASES = [
	{ phase: 'dawn', slug: 'aube', iso: '2026-12-23T07:00:00+01:00', time: '07:00:00', fr: 'Aube', kh: 'ព្រលឹម', lit: false, stars: 'zero', ppTime: '13:00', ppStatus: 'Jour' },
	{ phase: 'day', slug: 'jour', iso: '2026-12-23T13:00:00+01:00', time: '13:00:00', fr: 'Plein jour', kh: 'ពេលថ្ងៃ', lit: false, stars: 'zero', ppTime: '19:00', ppStatus: 'Nuit' },
	{ phase: 'dusk', slug: 'crepuscule', iso: '2026-12-23T18:30:00+01:00', time: '18:30:00', fr: 'Crépuscule', kh: 'ព្រលប់', lit: true, stars: 'some', ppTime: '00:30', ppStatus: 'Nuit' },
	{ phase: 'night', slug: 'nuit', iso: '2026-12-23T23:00:00+01:00', time: '23:00:00', fr: 'Nuit étoilée', kh: 'យប់មានផ្កាយ', lit: true, stars: 'full', ppTime: '05:00', ppStatus: 'Nuit' },
] as const;

const VIEWPORTS = [
	{ label: 'mobile-390x844', width: 390, height: 844, mobile: true },
	{ label: 'desktop-1280x720', width: 1280, height: 720, mobile: false },
] as const;

const PW_CHROME_PATH = process.env.PW_CHROME_PATH;
if (PW_CHROME_PATH) test.use({ launchOptions: { executablePath: PW_CHROME_PATH } });

for (const vp of VIEWPORTS) {
	test.describe(`item 555 — ${vp.label}`, () => {
		test.use({
			baseURL: 'http://localhost:5174',
			viewport: { width: vp.width, height: vp.height },
			deviceScaleFactor: vp.mobile ? 2 : 1,
			isMobile: vp.mobile,
			hasTouch: vp.mobile,
		});

		for (const p of PHASES) {
			test(`ciel ${p.phase} : scène, fenêtre, avatars, date FR/KH`, async ({ page }) => {
				const errors = trackErrors(page);
				await mockApis(page);
				await page.clock.setFixedTime(new Date(p.iso));
				await page.goto('/horloge');
				await expect(page.locator('.time')).toHaveText(p.time);
				await expect(page.locator('.hero-card')).toHaveAttribute('data-phase', p.phase);
				await expect(page.locator('.hero-card')).toHaveAttribute('data-lit', p.lit ? 'true' : 'false');
				await expect(page.locator('.phase-pill')).toContainText(p.fr);
				await expect(page.locator('.phase-pill')).toContainText(p.kh);
				await expect(page.locator('.scene')).toHaveClass(p.lit ? /is-lit/ : /^(?!.*is-lit).*$/);

				// Date du jour FR + khmer (fuseau Europe/Paris) — 23 décembre 2026 = mercredi.
				await expect(page.locator('.date-fr')).toHaveText('mercredi 23 décembre 2026');
				await expect(page.locator('.date-kh')).toHaveText('ពុធ 23 ធ្នូ 2026');
				await expect(page.locator('.date-kh')).toHaveAttribute('lang', 'km');

				// Fenêtre : allumée au crépuscule/nuit, éteinte le jour ; panneau et halo suivent.
				const paneFill = page.locator('.window-pane').first();
				const glow = page.locator('.window-glow').first();
				if (p.lit) {
					await expect(paneFill).toHaveCSS('fill', 'rgb(255, 223, 143)');
					await expect(glow).toHaveCSS('opacity', '0.95');
				} else {
					await expect(paneFill).toHaveCSS('fill', 'rgb(207, 231, 243)');
					await expect(glow).toHaveCSS('opacity', '0');
				}

				// Étoiles : opacité de scène selon l'heure (0 le jour, partielle au crépuscule, 1 la nuit).
				const starsOpacity = parseFloat(await page.locator('.stars').evaluate((el) => getComputedStyle(el).opacity));
				if (p.stars === 'zero') expect(starsOpacity).toBe(0);
				else if (p.stars === 'full') expect(starsOpacity).toBe(1);
				else expect(starsOpacity).toBeGreaterThan(0);

				// Avatars locaux : 2 base + 2 frames de clignement (WebP redimensionnés locaux).
				await expect(page.locator('image.avatar-img')).toHaveCount(2);
				await expect(page.locator('image.blink')).toHaveCount(2);
				const hrefs = await page.locator('image.avatar-img, image.blink').evaluateAll((els) =>
					els.map((el) => el.getAttribute('href')),
				);
				expect(hrefs.sort()).toEqual([
					'/maison/avatar-chetana-blink.webp',
					'/maison/avatar-chetana.webp',
					'/maison/avatar-lys-blink.webp',
					'/maison/avatar-lys.webp',
				]);

				// Clignements et respiration désynchronisés (périodes différentes).
				const anim = await page.evaluate(() => {
					const cs = (sel: string) => getComputedStyle(document.querySelector(sel)!);
					return {
						blinkChe: cs('.blink-che').animationName,
						blinkLys: cs('.blink-lys').animationName,
						blinkCheDur: cs('.blink-che').animationDuration,
						blinkLysDur: cs('.blink-lys').animationDuration,
						breatheChe: cs('.breathe-che').animationName,
						breatheLys: cs('.breathe-lys').animationName,
						breatheCheDur: cs('.breathe-che').animationDuration,
						breatheLysDur: cs('.breathe-lys').animationDuration,
					};
				});
				expect(anim.blinkChe).toMatch(/blink-che$/);
				expect(anim.blinkLys).toMatch(/blink-lys$/);
				expect(anim.blinkCheDur).not.toBe(anim.blinkLysDur);
				expect(anim.breatheChe).toMatch(/breathe$/);
				expect(anim.breatheLys).toMatch(/breathe$/);
				expect(anim.breatheCheDur).not.toBe(anim.breatheLysDur);

				// Phnom Penh : +6h en hiver (UTC+1 → UTC+7), état jour/nuit selon l'heure locale.
				await expect(page.locator('.pp-strip')).toContainText('Phnom Penh');
				await expect(page.locator('.pp-time')).toHaveText(p.ppTime);
				await expect(page.locator('.pp-status')).toContainText(p.ppStatus);

				// Khmer lisible (>= 13 px, interligne >= 1.55, pas d'italique).
				await expectKhmerReadable(page, '.date-kh');
				await expectKhmerReadable(page, '.hero-kh');
				await expectKhmerReadable(page, '.kh-sub');

				await expectNoHorizontalOverflow(page);
				await shot(page, `${vp.label}-${p.slug}`);
				expect(errors).toEqual([]);
			});
		}

		test('assets locaux servis (WebP redimensionnés) et aucune image distante', async ({ page }) => {
			await page.clock.setFixedTime(new Date('2026-12-23T13:00:00+01:00'));
			const external: string[] = [];
			page.on('request', (req) => {
				const u = new URL(req.url());
				if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') external.push(req.url());
			});
			await page.goto('/horloge');
			await expect(page.locator('.time')).toHaveText('13:00:00');
			for (const name of ['avatar-chetana.webp', 'avatar-chetana-blink.webp', 'avatar-lys.webp', 'avatar-lys-blink.webp']) {
				const res = await page.request.get(`http://localhost:5174/maison/${name}`);
				expect(res.status()).toBe(200);
				expect(res.headers()['content-type']).toContain('image/webp');
				const size = (await res.body()).length;
				expect(size).toBeGreaterThan(1000);
				expect(size).toBeLessThan(30_000);
			}
			// Chargement effectif des images dans le SVG (requêtes abouties, aucune distante).
			await expect.poll(() => page.evaluate(() =>
				Array.from(document.querySelectorAll('image')).every((img) => {
					const href = img.getAttribute('href') ?? '';
					return href.startsWith('/maison/') && href.endsWith('.webp');
				}),
			)).toBe(true);
			// Le font Google est chargé depuis app.html : on ne regarde que les requêtes hors HTML/fonts connus.
			const remoteImages = external.filter((u) => /\.(webp|png|jpe?g|gif|svg)(\?|$)/i.test(u));
			expect(remoteImages).toEqual([]);
		});

		test('réduit les animations en prefers-reduced-motion', async ({ page }) => {
			const errors = trackErrors(page);
			await mockApis(page);
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await page.clock.setFixedTime(new Date('2026-12-23T23:00:00+01:00'));
			await page.goto('/horloge');
			await expect(page.locator('.time')).toHaveText('23:00:00');

			const m = await page.evaluate(() => {
				const cs = (sel: string) => getComputedStyle(document.querySelector(sel)!);
				return {
					star: cs('.star').animationName,
					cloud: cs('.cloud-1').animationName,
					breathe: cs('.breathe-che').animationName,
					blinkChe: cs('.blink-che').animationName,
					blinkLys: cs('.blink-lys').animationName,
					blinkOpacity: cs('.blink-che').opacity,
					smoke: cs('.smoke').animationName,
					smokeOpacity: cs('.smoke').opacity,
					sceneTransition: cs('.scene').transitionDuration,
					starsOpacity: cs('.stars').opacity,
				};
			});
			expect(m.star).toBe('none');
			expect(m.cloud).toBe('none');
			expect(m.breathe).toBe('none');
			expect(m.blinkChe).toBe('none');
			expect(m.blinkLys).toBe('none');
			expect(m.blinkOpacity).toBe('0');
			expect(m.smoke).toBe('none');
			expect(m.smokeOpacity).toBe('0');
			expect(m.sceneTransition).toBe('0s');
			// Les étoiles restent visibles en version statique la nuit.
			expect(m.starsOpacity).toBe('1');
			await shot(page, `${vp.label}-reduced-motion`);
			expect(errors).toEqual([]);
		});

		test('deux compteurs (En France + Ensemble) : défauts, modification indépendante, persistance', async ({ page }) => {
			const errors = trackErrors(page);
			await mockApis(page);
			await page.clock.setFixedTime(new Date('2026-12-23T13:00:00+01:00'));
			await page.goto('/horloge');

			const arrival = page.locator('.arrival-card');
			const couple = page.locator('.couple-card');

			// Défauts au 23/12/2026 : En France depuis le 02/11/2026 (51 j), Ensemble depuis le 13/01/2026 (344 j).
			await expect(arrival).toContainText('En France depuis');
			await expect(arrival.locator('.since-days')).toHaveText('51');
			await expect(arrival.locator('.since-detail')).toHaveText('1 mois 21 jours');
			await expect(arrival.locator('.since-start')).toContainText('2 novembre 2026');
			await expect(couple).toContainText('Ensemble depuis');
			await expect(couple.locator('.since-days')).toHaveText('344');
			await expect(couple.locator('.since-detail')).toHaveText('11 mois 10 jours');
			await expect(couple.locator('.since-start')).toContainText('13 janvier 2026');
			await shot(page, `${vp.label}-compteurs`);

			// Modification du seul compteur « En France depuis ».
			await page.getByRole('button', { name: "Modifier la date d'arrivée en France" }).click();
			const arrivalInput = arrival.locator('input[type="date"]');
			await expect(arrivalInput).toBeVisible();
			await arrivalInput.fill('2026-12-01');
			await page.getByRole('button', { name: "Enregistrer la date d'arrivée en France" }).click();
			await expect(arrival.locator('.since-days')).toHaveText('22');
			await expect(arrival.locator('.since-detail')).toHaveText('22 jours');
			await expect(arrival.locator('.since-start')).toContainText('1 décembre 2026');
			// L'ancien compteur n'est pas mélangé.
			await expect(couple.locator('.since-days')).toHaveText('344');
			await expect(couple.locator('.since-start')).toContainText('13 janvier 2026');
			expect(await page.evaluate(() => localStorage.getItem('lys_maison_together_v1'))).toBe('2026-12-01');
			expect(await page.evaluate(() => localStorage.getItem('lys_maison_couple_v1'))).toBeNull();

			// Modification du seul ancien compteur « Ensemble depuis ».
			await page.getByRole('button', { name: 'Modifier la date de début de notre histoire' }).click();
			const coupleInput = couple.locator('input[type="date"]');
			await coupleInput.fill('2026-01-01');
			await page.getByRole('button', { name: 'Enregistrer la date de début de notre histoire' }).click();
			await expect(couple.locator('.since-days')).toHaveText('356');
			await expect(couple.locator('.since-detail')).toHaveText('11 mois 22 jours');
			await expect(couple.locator('.since-start')).toContainText('1 janvier 2026');
			await expect(arrival.locator('.since-days')).toHaveText('22');
			expect(await page.evaluate(() => localStorage.getItem('lys_maison_couple_v1'))).toBe('2026-01-01');
			await shot(page, `${vp.label}-compteurs-modifies`);

			// Persistance indépendante après rechargement.
			await page.clock.setFixedTime(new Date('2026-12-23T13:00:00+01:00'));
			await page.reload();
			await expect(page.locator('.arrival-card .since-days')).toHaveText('22');
			await expect(page.locator('.arrival-card .since-start')).toContainText('1 décembre 2026');
			await expect(page.locator('.couple-card .since-days')).toHaveText('356');
			await expect(page.locator('.couple-card .since-start')).toContainText('1 janvier 2026');

			// Annulation sur le compteur arrivée : ne touche ni l'un ni l'autre.
			await page.getByRole('button', { name: "Modifier la date d'arrivée en France" }).click();
			await page.locator('.arrival-card input[type="date"]').fill('2026-12-20');
			await page.getByRole('button', { name: "Annuler la date d'arrivée en France" }).click();
			await expect(page.locator('.arrival-card .since-days')).toHaveText('22');
			await expect(page.locator('.couple-card .since-days')).toHaveText('356');

			await expectNoHorizontalOverflow(page);
			expect(errors).toEqual([]);
		});

		test('Dates à fêter : défauts, ajout, modification, suppression, persistance', async ({ page }) => {
			const errors = trackErrors(page);
			await mockApis(page);
			await page.clock.setFixedTime(new Date('2026-12-23T13:00:00+01:00'));
			await page.goto('/horloge');

			const items = page.locator('.feast-item');
			await expect(items).toHaveCount(2);
			await expect(items.nth(0)).toContainText('Noël');
			await expect(items.nth(0)).toContainText('Dans 2 jours');
			await expect(items.nth(1)).toContainText('Nouvel An');
			await expect(items.nth(1)).toContainText('Dans 9 jours');

			// Ajout d'une date personnalisée.
			await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
			await page.locator('.feast-form input[type="text"]').fill('Anniversaire de Lys');
			await page.locator('.feast-form input[type="date"]').fill('2027-01-15');
			await page.locator('.feast-form button[type="submit"]').click();
			await expect(items).toHaveCount(3);
			await expect(page.locator('.feast-list')).toContainText('Anniversaire de Lys');
			await expect(page.locator('.feast-list')).toContainText('Dans 23 jours');
			const storedAdd = await page.evaluate(() => JSON.parse(localStorage.getItem('lys_maison_feasts_v1') ?? '[]'));
			expect(storedAdd).toHaveLength(3);
			expect(storedAdd[2]).toMatchObject({ label: 'Anniversaire de Lys', date: '2027-01-15' });

			// Persiste après rechargement.
			await page.clock.setFixedTime(new Date('2026-12-23T13:00:00+01:00'));
			await page.reload();
			await expect(page.locator('.feast-item')).toHaveCount(3);
			await expect(page.locator('.feast-list')).toContainText('Anniversaire de Lys');

			// Modification.
			await page.getByRole('button', { name: 'Modifier Anniversaire de Lys' }).click();
			await page.locator('.feast-form input[type="text"]').fill('Fête de Lys');
			await page.locator('.feast-form input[type="date"]').fill('2027-01-20');
			await page.locator('.feast-form button[type="submit"]').click();
			await expect(page.locator('.feast-list')).toContainText('Fête de Lys');
			await expect(page.locator('.feast-list')).toContainText('Dans 28 jours');

			// Suppression.
			await page.getByRole('button', { name: 'Supprimer Fête de Lys' }).click();
			await expect(page.locator('.feast-item')).toHaveCount(2);
			await expect(page.locator('.feast-list')).not.toContainText('Fête de Lys');
			const storedDel = await page.evaluate(() => JSON.parse(localStorage.getItem('lys_maison_feasts_v1') ?? '[]'));
			expect(storedDel).toHaveLength(2);

			// Rejet d'un libellé vide (message inline, pas d'ajout).
			await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
			await page.locator('.feast-form input[type="date"]').fill('2027-02-14');
			await page.locator('.feast-form button[type="submit"]').click();
			await expect(page.locator('.form-err')).toContainText('libellé');
			await expect(page.locator('.feast-item')).toHaveCount(2);
			await page.getByRole('button', { name: 'Annuler' }).click();

			await expectNoHorizontalOverflow(page);
			expect(errors).toEqual([]);
		});

		test('navigation aller-retour vers les autres onglets', async ({ page }) => {
			const errors = trackErrors(page);
			await mockApis(page);
			await page.goto('/horloge');
			await expect(page.locator('h1').first()).toHaveText('Notre maison à Montévrain');

			await page.locator('.dock-tab', { hasText: 'Jouer' }).click();
			await expect(page).toHaveURL(/\/scenarios$/);
			await expect(page.locator('.fn-title').first()).toBeVisible();

			await page.locator('.dock-tab', { hasText: 'Horloge' }).click();
			await expect(page).toHaveURL(/\/horloge$/);
			await expect(page.locator('h1').first()).toHaveText('Notre maison à Montévrain');
			expect(errors).toEqual([]);
		});
	});
}

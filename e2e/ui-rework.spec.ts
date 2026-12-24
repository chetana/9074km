import { test, expect, type Page } from '@playwright/test';
import { APP_VERSION } from '../src/lib/version';

// Direction « Jardin de lumière » — tranche verticale (accueil/chat + horloge + navigation).
// Vérifie les comportements touchés (chat/traduction/états, compteurs séparés, nav, cibles 44 px,
// contrastes mesurés, zéro débordement) et la non-régression des pages hors périmètre.

const PW_CHROME_PATH = process.env.PW_CHROME_PATH;
if (PW_CHROME_PATH) test.use({ launchOptions: { executablePath: PW_CHROME_PATH } });

const MESSAGES = [
	{
		id: 'm1', author: 'Lys', text: 'ថ្ងៃនេះអូនចង់ញ៉ាំបាយសាច់ជ្រូក 🍖 អាចទិញនៅផ្សារបានទេ?',
		fr: "Aujourd'hui, j'ai envie de manger du porc au riz 🍖 Tu peux en acheter au marché ?", en: '',
		kh: 'ថ្ងៃនេះអូនចង់ញ៉ាំបាយសាច់ជ្រូក 🍖 អាចទិញនៅផ្សារបានទេ?', lang: 'kh', ts: '2026-12-23T18:42:00+01:00',
	},
	{
		id: 'm2', author: 'Chet', text: 'Bien sûr ma chérie, je passe au marché en rentrant.',
		fr: 'Bien sûr ma chérie, je passe au marché en rentrant.', en: '',
		kh: 'ស្រលាញ់បង', lang: 'fr', ts: '2026-12-23T18:46:00+01:00',
	},
];

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
	page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
	return errors;
}

async function mockApis(page: Page, opts: { messages?: unknown[] } = {}) {
	await page.route('**/api/**', (route) => {
		const path = new URL(route.request().url()).pathname;
		const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
		if (path === '/api/version') return json({ version: APP_VERSION });
		if (path === '/api/chat/messages') return json(opts.messages ?? MESSAGES);
		if (path === '/api/chat/reactions') return json({});
		if (path === '/api/chat/lessons') return json([]);
		if (path === '/api/flashcards/progress') return json({ xp: 340 });
		if (path === '/api/apprendre/progress') return json({ completed: [], stars: {}, xp: 0 });
		if (path === '/api/coffre/list') return json({ prefixes: [], items: [] });
		if (path === '/api/coffre/events/suggestions') return json({ suggestions: [] });
		if (path === '/api/coffre/events') return json({ events: [] });
		if (path === '/api/coffre/media/unclassified') return json({ total: 0, items: [], nextCursor: null });
		if (path.startsWith('/api/coffre/')) return json({});
		return json({});
	});
}

const CONTRAST_FN = () => {
	const parse = (c: string) => {
		const m = c && c.match(/rgba?\(([^)]+)\)/);
		if (!m) return null;
		const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
		return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
	};
	const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
	const lum = (c: any) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
	const ratio = (a: any, b: any) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
	const bgOf = (el: Element) => {
		for (let e: Element | null = el; e; e = e.parentElement) {
			const s = getComputedStyle(e);
			const c = parse(s.backgroundColor);
			if (c && c.a >= 0.98) return c;
		}
		const b = parse(getComputedStyle(document.body).backgroundColor);
		return b && b.a >= 0.98 ? b : { r: 255, g: 255, b: 255, a: 1 };
	};
	const visible = (el: Element) => {
		const r = el.getBoundingClientRect();
		if (r.width < 2 || r.height < 2) return false;
		if (el.closest('[hidden], .sr-only, .skip, svg')) return false;
		for (let e: Element | null = el; e; e = e.parentElement) {
			const st = getComputedStyle(e);
			if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
		}
		return true;
	};
	const fails: Array<{ text: string; ratio: number; need: number; size: number }> = [];
	for (const el of Array.from(document.querySelectorAll('body *'))) {
		if (!visible(el)) continue;
		if (!Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim().length > 0)) continue;
		const s = getComputedStyle(el);
		const fg = parse(s.color);
		if (!fg) continue;
		const bg = bgOf(el);
		const size = parseFloat(s.fontSize);
		const weight = parseInt(s.fontWeight, 10) || 400;
		const large = size >= 24 || (size >= 18.66 && weight >= 700);
		const need = large ? 3 : 4.5;
		const r = ratio(fg, bg);
		if (r < need) fails.push({ text: el.textContent!.trim().replace(/\s+/g, ' ').slice(0, 40), ratio: Math.round(r * 100) / 100, need, size });
	}
	return fails;
};

async function expectNoOverflow(page: Page) {
	const m = await page.evaluate(() => ({ vw: window.innerWidth, dw: document.documentElement.scrollWidth, bw: document.body.scrollWidth }));
	expect(m.dw, 'document sans débordement horizontal').toBeLessThanOrEqual(m.vw);
	expect(m.bw, 'body sans débordement horizontal').toBeLessThanOrEqual(m.vw);
}

async function expectTargets44(page: Page, selector = 'button, a[href], input, textarea, select, [role="button"]') {
	const bad = await page.evaluate((sel) => {
		const out: Array<{ label: string; w: number; h: number }> = [];
		for (const el of Array.from(document.querySelectorAll(sel))) {
			const r = el.getBoundingClientRect();
			if (r.width < 1 || r.height < 1) continue;
			if (el.closest('[hidden], .skip')) continue;
			const s = getComputedStyle(el);
			if (s.display === 'none' || s.visibility === 'hidden') continue;
			if (r.width < 44 || r.height < 44) {
				out.push({ label: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 36), w: Math.round(r.width), h: Math.round(r.height) });
			}
		}
		return out;
	}, selector);
	expect(bad, `cibles < 44 px : ${JSON.stringify(bad)}`).toEqual([]);
}

const VIEWPORTS = [
	{ label: 'mobile-390x844', width: 390, height: 844, mobile: true },
	{ label: 'desktop-1280x720', width: 1280, height: 720, mobile: false },
] as const;

for (const vp of VIEWPORTS) {
	test.describe(`Jardin de lumière — ${vp.label}`, () => {
		test.use({
			baseURL: 'http://localhost:5174',
			viewport: { width: vp.width, height: vp.height },
			deviceScaleFactor: vp.mobile ? 2 : 1,
			isMobile: vp.mobile,
			hasTouch: vp.mobile,
		});

		test('chat : en-tête, bulles, traduction repliable, composer, cibles et contrastes', async ({ page }) => {
			const errors = trackErrors(page);
			await mockApis(page);
			await page.goto('/chat');
			await expect(page.locator('.bubble')).toHaveCount(2);
			await expect(page.locator('.bell-btn')).toHaveCount(0);
			await expect(page.locator('.sky')).toHaveCount(0);

			// En-tête : monogramme sans emoji, date + flèches 44 px, flashcards 44 px.
			await expect(page.locator('.avatar-placeholder')).toHaveText('C');
			await expect(page.locator('.date-label')).toBeVisible();
			await expectTargets44(page);

			// Traduction repliable (pousseur 44 px, aria-expanded).
			const toggle = page.locator('.i18n-toggle').first();
			await expect(toggle).toHaveAttribute('aria-expanded', 'false');
			await toggle.click();
			await expect(toggle).toHaveAttribute('aria-expanded', 'true');
			await expect(page.locator('.i18n-more .bubble-translation').first()).toContainText("Aujourd'hui");
			await expect(toggle).toHaveAttribute('aria-expanded', 'true');

			// Composer : pilule 28 px, boutons 44 px, envoi désactivé tant que vide.
			const radius = await page.locator('.composer-pill').evaluate((el) => parseFloat(getComputedStyle(el).borderRadius));
			expect(radius).toBeGreaterThanOrEqual(28);
			await expect(page.locator('.send-btn')).toBeDisabled();
			await page.locator('.composer-pill .input').fill('Bonjour');
			await expect(page.locator('.send-btn')).toBeEnabled();

			// Contrastes mesurés sur les textes visibles (AA : 4,5 / 3 pour grands textes).
			const contrastFails = await page.evaluate(CONTRAST_FN);
			expect(contrastFails, `contrastes : ${JSON.stringify(contrastFails.slice(0, 5))}`).toEqual([]);
			await expectNoOverflow(page);
			expect(errors).toEqual([]);
		});

		test('chat : état vide propre (carte + icône SVG, sans emoji)', async ({ page }) => {
			const errors = trackErrors(page);
			await mockApis(page, { messages: [] });
			await page.goto('/chat');
			await expect(page.locator('.empty')).toBeVisible();
			await expect(page.locator('.empty-icon svg')).toHaveCount(1);
			await expect(page.locator('.empty')).not.toContainText('💬');
			await expect(page.locator('.empty-sub')).toBeVisible();
			const contrastFails = await page.evaluate(CONTRAST_FN);
			expect(contrastFails).toEqual([]);
			await expectNoOverflow(page);
			expect(errors).toEqual([]);
		});

		test('horloge : jardin lumineux, compteurs séparés, dates, cibles et contrastes', async ({ page }) => {
			const errors = trackErrors(page);
			await mockApis(page);
			await page.clock.setFixedTime(new Date('2026-12-23T13:00:00+01:00'));
			await page.goto('/horloge');
			await expect(page.locator('h1').first()).toHaveText('Notre maison à Montévrain');
			await expect(page.locator('.time')).toHaveText('13:00:00');
			await expect(page.locator('.scene')).toBeVisible();
			await expect(page.locator('.stars')).toHaveCount(0);
			await expect(page.locator('.mini-grid .mini-card')).toHaveCount(2);
			await expect(page.locator('.ledger-panel .mini-grid')).toHaveCount(1);

			// Les deux compteurs restent modifiables séparément.
			const arrival = page.locator('.arrival-card');
			const couple = page.locator('.couple-card');
			await expect(arrival.locator('.since-days')).toHaveText('51');
			await expect(couple.locator('.since-days')).toHaveText('344');
			await page.getByRole('button', { name: "Modifier la date d'arrivée en France" }).click();
			await arrival.locator('input[type="date"]').fill('2026-12-01');
			await page.getByRole('button', { name: "Enregistrer la date d'arrivée en France" }).click();
			await expect(arrival.locator('.since-days')).toHaveText('22');
			await expect(couple.locator('.since-days')).toHaveText('344');
			await page.getByRole('button', { name: 'Modifier la date de début de notre histoire' }).click();
			await couple.locator('input[type="date"]').fill('2026-01-01');
			await page.getByRole('button', { name: 'Enregistrer la date de début de notre histoire' }).click();
			await expect(couple.locator('.since-days')).toHaveText('356');
			await expect(arrival.locator('.since-days')).toHaveText('22');

			// Dates à fêter : ajout puis suppression.
			await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
			await page.locator('.feast-form input[type="text"]').fill('Anniversaire de Lys');
			await page.locator('.feast-form input[type="date"]').fill('2027-01-15');
			await page.locator('.feast-form button[type="submit"]').click();
			await expect(page.locator('.feast-item')).toHaveCount(3);
			await page.getByRole('button', { name: 'Supprimer Anniversaire de Lys' }).click();
			await expect(page.locator('.feast-item')).toHaveCount(2);

			await expectTargets44(page);
			const contrastFails = await page.evaluate(CONTRAST_FN);
			expect(contrastFails, `contrastes : ${JSON.stringify(contrastFails.slice(0, 5))}`).toEqual([]);
			await expectNoOverflow(page);
			expect(errors).toEqual([]);
		});

		test('horloge la nuit reste claire (pas de ciel sombre)', async ({ page }) => {
			await mockApis(page);
			await page.clock.setFixedTime(new Date('2026-12-23T23:00:00+01:00'));
			await page.goto('/horloge');
			await expect(page.locator('.time')).toHaveText('23:00:00');
			const m = await page.evaluate(() => ({
				sceneBg: getComputedStyle(document.querySelector('.scene')!).backgroundImage,
				bodyBg: getComputedStyle(document.body).backgroundColor,
				sky: document.querySelectorAll('.sky').length,
				lit: document.querySelector('.scene')!.classList.contains('is-lit'),
			}));
			expect(m.sceneBg).toContain('rgb(227, 242, 236)');
			expect(m.bodyBg).toContain('rgb(244, 248, 239)');
			expect(m.sky).toBe(0);
			expect(m.lit).toBe(true);
		});

		test('navigation : pilule flottante mobile, barre haute desktop, 5 onglets, version', async ({ page }) => {
			const errors = trackErrors(page);
			await mockApis(page);
			await page.goto('/horloge');
			const dock = page.locator('.nav-dock');
			await expect(dock).toBeVisible();
			await expect(page.locator('.dock-tab')).toHaveCount(5);
			await expect(page.locator('.dock-tab.active')).toContainText('Horloge');
			await expectTargets44(page, '.dock-tab');

			const m = await page.evaluate(() => {
				const dock = document.querySelector('.nav-dock') as HTMLElement;
				const r = dock.getBoundingClientRect();
				const cs = getComputedStyle(dock);
				const tab = document.querySelector('.dock-tab') as HTMLElement;
				const label = document.querySelector('.dock-tab .dock-label') as HTMLElement;
				return {
					top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight,
					radius: parseFloat(cs.borderRadius),
					versionDisplay: getComputedStyle(document.querySelector('.dock-version')!).display,
					brandDisplay: getComputedStyle(document.querySelector('.dock-brand')!).display,
					labelSize: parseFloat(getComputedStyle(label).fontSize),
					tabH: Math.round(tab.getBoundingClientRect().height),
					z: cs.zIndex, pos: cs.position,
				};
			});
			expect(m.z).not.toBe('auto');
			expect(m.pos).not.toBe('static');
			if (vp.mobile) {
				expect(m.bottom).toBeGreaterThan(m.vh - 90);
				expect(m.radius).toBeGreaterThanOrEqual(26);
				expect(m.versionDisplay).toBe('none');
				expect(m.brandDisplay).toBe('none');
				expect(m.labelSize).toBeGreaterThanOrEqual(12.5);
				expect(m.tabH).toBeGreaterThanOrEqual(44);
			} else {
				expect(m.top).toBeLessThanOrEqual(40);
				expect(m.versionDisplay).not.toBe('none');
				expect(m.brandDisplay).not.toBe('none');
				await expect(page.locator('.dock-version')).toHaveText(/^v\d+\.\d+\.\d+$/);
				await expect(page.locator('.dock-brand')).toHaveText('Chet & Lys');
			}

			// Aller-retour Jouer → Horloge par la nav.
			await page.locator('.dock-tab', { hasText: 'Jouer' }).click();
			await expect(page).toHaveURL(/\/scenarios$/);
			await page.locator('.dock-tab', { hasText: 'Horloge' }).click();
			await expect(page).toHaveURL(/\/horloge$/);
			expect(errors).toEqual([]);
		});

		test('non-régression des pages hors périmètre', async ({ page }) => {
			for (const route of ['/scenarios', '/histoires', '/coffre', '/apprendre']) {
				const errors: string[] = [];
				const onErr = (msg: import('@playwright/test').ConsoleMessage) => { if (msg.type() === 'error') errors.push(msg.text()); };
				page.on('console', onErr);
				await mockApis(page);
				await page.goto(route);
				await expect(page.locator('.nav-dock')).toBeVisible();
				await expect(page.locator('.dock-tab')).toHaveCount(5);
				await expect(page.locator('.sky')).toHaveCount(0);
				await expectNoOverflow(page);
				expect(errors, `erreurs console sur ${route}`).toEqual([]);
				page.off('console', onErr);
			}
		});
	});
}

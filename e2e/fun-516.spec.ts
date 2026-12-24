import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Item 516 — vérification réelle (Chrome, pile SvelteKit avec bypass d'auth DEV-ONLY sur 5174) :
// 5 scénarios (bonne réponse, réponses douces, bilan, rejouer), 2 histoires (embranchements, fins,
// glossaire khmer au clic, reprise locale), nav dock + chat aller-retour, 390×844 et 1280×720.
// Captures : EVIDENCE_DIR=evidence npx playwright test e2e/fun-516.spec.ts
const EVIDENCE = process.env.EVIDENCE_DIR;

async function shot(page: Page, name: string) {
	if (!EVIDENCE) return;
	mkdirSync(EVIDENCE, { recursive: true });
	await page.screenshot({ path: join(EVIDENCE, `${name}.png`), animations: 'disabled' });
}

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('console', (msg) => {
		if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
	});
	page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
	return errors;
}

async function mockChatApis(page: Page) {
	await page.route(/\/api\/(chat|apprendre|flashcards|push)\//, (route) => {
		const url = new URL(route.request().url());
		const path = url.pathname;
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
		const root = document.querySelector('.fn-root') as HTMLElement | null;
		const bad: string[] = [];
		const els = document.querySelectorAll<HTMLElement>('.fn-root *, .nav-dock *');
		for (const el of els) {
			// Les formes internes d'un SVG peuvent dépasser le viewBox (crop preserveAspectRatio) :
			// seul le cadre <svg> lui-même compte pour le débordement.
			if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
			const r = el.getBoundingClientRect();
			if (r.width === 0 || r.height === 0) continue;
			if (r.right > vw + 1 || r.left < -1) {
				const cls = typeof el.className === 'string' ? el.className : '';
				bad.push(`${el.tagName}.${cls.slice(0, 36)} [${Math.round(r.left)},${Math.round(r.right)}]`);
			}
		}
		return {
			vw,
			docW: document.documentElement.scrollWidth,
			bodyW: document.body.scrollWidth,
			rootScrollW: root?.scrollWidth ?? 0,
			rootClientW: root?.clientWidth ?? 0,
			bad: bad.slice(0, 6),
		};
	});
	expect(m.docW, 'document ne déborde pas horizontalement').toBeLessThanOrEqual(m.vw);
	expect(m.bodyW, 'body ne déborde pas horizontalement').toBeLessThanOrEqual(m.vw);
	expect(m.rootScrollW, 'zone de page sans scroll horizontal').toBeLessThanOrEqual(m.rootClientW + 1);
	expect(m.bad, `éléments hors viewport : ${m.bad.join(' | ')}`).toEqual([]);
}

async function expectKhmerReadable(page: Page, selector: string) {
	const info = await page.locator(selector).first().evaluate((el) => {
		const s = getComputedStyle(el);
		return {
			text: el.textContent ?? '',
			fontSize: parseFloat(s.fontSize),
			lineHeightRatio: parseFloat(s.lineHeight) / parseFloat(s.fontSize),
			fontStyle: s.fontStyle,
		};
	});
	expect(info.text).toMatch(/[\u1780-\u17FF]/);
	expect(info.fontSize).toBeGreaterThanOrEqual(13);
	expect(info.lineHeightRatio).toBeGreaterThanOrEqual(1.55);
	expect(['italic', 'oblique']).not.toContain(info.fontStyle);
}

const SCENARIO_PLAN = [
	{ title: 'À la boulangerie', picks: [0, 0, 0, 0, 0], score: '5 / 5', stars: 3 },
	{ title: 'À la pharmacie', picks: [2, 2, 2, 2, 2], score: '0 / 5', stars: 1 },
	{ title: 'Chez le médecin', picks: [1, 1, 1, 1, 1], score: '2,5 / 5', stars: 2 },
	{ title: 'Avec le voisin', picks: [2, 0, 0, 0, 0], score: '4 / 5', stars: 3 },
	{ title: 'Prendre le RER', picks: [0, 0, 0, 0, 0], score: '5 / 5', stars: 3 },
] as const;

async function runScenarios(page: Page, label: string, errors: string[]) {
	await page.goto('/scenarios');
	await expect(page.locator('.fn-title')).toContainText('La vraie vie en France');
	await expect(page.locator('.sc-card')).toHaveCount(5);
	await expectNoHorizontalOverflow(page);
	await shot(page, `${label}-scenarios-liste`);

	for (let sIdx = 0; sIdx < SCENARIO_PLAN.length; sIdx++) {
		const plan = SCENARIO_PLAN[sIdx];
		await page.locator('.sc-card', { hasText: plan.title }).click();
		await expect(page.locator('.play-title')).toHaveText(plan.title);
		const stepCount = plan.picks.length;

		for (let i = 0; i < stepCount; i++) {
			const pick = plan.picks[i];
			await expect(page.locator('.step-count')).toContainText(`${i + 1} / ${stepCount}`);
			const choices = page.locator('.choice');
			await expect(choices).toHaveCount(3);
			await choices.nth(pick).click();
			const expectedFb = pick === 0 ? 'fb-ideal' : pick === 1 ? 'fb-ok' : 'fb-off';
			await expect(page.locator(`.feedback.${expectedFb}`)).toBeVisible();
			await expect(page.locator('.feedback-title')).not.toBeEmpty();
			// Les 3 choix sont verrouillés après réponse, et les distracteurs restent lisibles (pas de rouge).
			await expect(choices.nth(0)).toBeDisabled();
			await expect(choices.nth(2)).toBeDisabled();
			if (sIdx === 2 && i === 0) await shot(page, `${label}-scenarios-jouer`);
			const nextLabel = i < stepCount - 1 ? 'Continuer' : 'Voir mon bilan';
			await expect(page.locator('.btn-primary')).toContainText(nextLabel);
			await page.locator('.btn-primary').click();
		}

		await expect(page.locator('.done-head')).toBeVisible();
		await expect(page.locator('.res-score')).toContainText(plan.score);
		expect(await page.locator('.res-stars svg[fill="#F2A54A"]').count(), `étoiles ${plan.title}`).toBe(plan.stars);
		const exprCount = await page.locator('.expr-item').count();
		expect(exprCount).toBeGreaterThanOrEqual(4);
		expect(exprCount).toBeLessThanOrEqual(6);
		await expectKhmerReadable(page, '.expr-kh');
		await expectNoHorizontalOverflow(page);
		if (sIdx === 0) await shot(page, `${label}-scenarios-bilan`);

		await page.locator('.btn-primary', { hasText: 'Rejouer ce scénario' }).click();
		await expect(page.locator('.step-count')).toContainText('1 / 5');
		await expect(page.locator('.choice').first()).toBeEnabled();
		await page.locator('.fn-back').click();
		await expect(page.locator('.sc-card')).toHaveCount(5);
	}
	expect(errors, errors.join('\n')).toEqual([]);
}

async function runStories(page: Page, label: string, errors: string[]) {
	await page.goto('/histoires');
	await expect(page.locator('.fn-title')).toContainText('À lire, à choisir, à relire');
	await expect(page.locator('.story-card')).toHaveCount(2);
	await expectNoHorizontalOverflow(page);
	await shot(page, `${label}-histoires-liste`);

	// ── Histoire 1 : « Une journée à Paris » ──
	await page.locator('.story-card', { hasText: 'Une journée à Paris' }).click();
	await expect(page.locator('.reader-title')).toHaveText('Une journée à Paris');
	await expect(page.locator('.scene-text')).toContainText('Samedi matin');
	await expect(page.locator('.scene-text .gloss-term')).toHaveCount(1);
	await shot(page, `${label}-histoires-scene`);
	await expectNoHorizontalOverflow(page);

	// Glossaire khmer au clic + fermeture Échap.
	await page.locator('.gloss-term').click();
	await expect(page.locator('#gloss-pop')).toBeVisible();
	await expectKhmerReadable(page, '#gloss-pop .gloss-kh');
	await expect(page.locator('#gloss-pop .gloss-fr')).toHaveText('calmes');
	await shot(page, `${label}-histoires-glossaire`);
	await page.keyboard.press('Escape');
	await expect(page.locator('#gloss-pop')).toHaveCount(0);

	// Branche 1 : boulangerie → jardin → fin « Un banc au soleil ».
	await page.locator('.choice').nth(0).click();
	await expect(page.locator('.scene-text')).toContainText('boulangerie');
	await page.locator('.choice').nth(0).click();
	await expect(page.locator('.scene-text')).toContainText('jardin');
	await page.locator('.choice').nth(0).click();
	await expect(page.locator('.ending-badge')).toContainText('Un banc au soleil');
	await expect(page.locator('.ending-count')).toContainText('1 fin découverte sur 4');
	await expectNoHorizontalOverflow(page);
	await shot(page, `${label}-histoires-fin`);

	// Rejouer + autre branche : quai → fin « Au bord de l'eau ».
	await page.locator('.btn-primary', { hasText: 'Recommencer cette histoire' }).click();
	await expect(page.locator('.scene-count')).toContainText('Scène 1');
	await page.locator('.choice').nth(1).click();
	await expect(page.locator('.scene-text')).toContainText('quais');
	await page.locator('.choice').nth(1).click();
	await expect(page.locator('.ending-badge')).toContainText("Au bord de l'eau");
	await expect(page.locator('.ending-count')).toContainText('2 fins découvertes sur 4');
	await page.locator('.btn-ghost', { hasText: 'Choisir une autre histoire' }).click();
	await expect(page.locator('.story-card', { hasText: 'Une journée à Paris' })).toContainText('Terminée · 2 fins sur 4');

	// ── Histoire 2 : « Le marché de Noël » ──
	await page.locator('.story-card', { hasText: 'Le marché de Noël' }).click();
	await expect(page.locator('.scene-text')).toContainText('Strasbourg');
	await page.locator('.gloss-term', { hasText: 'lumières' }).click();
	await expect(page.locator('#gloss-pop')).toBeVisible();
	await expectKhmerReadable(page, '#gloss-pop .gloss-kh');
	await page.locator('.gloss-close').click();
	await expect(page.locator('#gloss-pop')).toHaveCount(0);

	// artisan → fin « La boule en verre ».
	await page.locator('.choice').nth(1).click();
	await expect(page.locator('.scene-text')).toContainText('artisan');
	await page.locator('.choice').nth(0).click();
	await expect(page.locator('.ending-badge')).toContainText('La boule en verre');
	await expect(page.locator('.ending-count')).toContainText('1 fin découverte sur 3');
	await page.locator('.btn-ghost', { hasText: 'Choisir une autre histoire' }).click();

	// Reprise locale : commencer l'histoire 2, recharger, reprendre à la scène 2.
	await page.locator('.story-card', { hasText: 'Le marché de Noël' }).click();
	await expect(page.locator('.scene-text')).toContainText('Strasbourg');
	await page.locator('.choice').nth(0).click();
	await expect(page.locator('.scene-text')).toContainText('marchand');
	await page.reload();
	await expect(page.locator('.story-card', { hasText: 'Le marché de Noël' })).toContainText('En cours · scène 2');
	await page.locator('.story-card', { hasText: 'Le marché de Noël' }).click();
	await expect(page.locator('.scene-text')).toContainText('marchand');
	await page.locator('.choice').nth(0).click();
	await expect(page.locator('.scene-text')).toContainText('grand');
	await page.locator('.choice').nth(0).click();
	await expect(page.locator('.ending-badge')).toContainText('Douce Nuit sous les lumières');
	await expect(page.locator('.ending-count')).toContainText('2 fins découvertes sur 3');
	await page.locator('.btn-ghost', { hasText: 'Choisir une autre histoire' }).click();

	// 3e fin : sapin → bredele.
	await page.locator('.story-card', { hasText: 'Le marché de Noël' }).click();
	await page.locator('.choice').nth(0).click();
	await page.locator('.choice').nth(0).click();
	await expect(page.locator('.scene-text')).toContainText('grand');
	await page.locator('.choice').nth(1).click();
	await expect(page.locator('.ending-badge')).toContainText('Le parfum des épices');
	await expect(page.locator('.ending-count')).toContainText('3 fins découvertes sur 3');
	await expect(page.locator('.ending-count')).toContainText('Toutes les fins');
	await page.locator('.btn-ghost', { hasText: 'Choisir une autre histoire' }).click();
	await expect(page.locator('.story-card', { hasText: 'Le marché de Noël' })).toContainText('Terminée · 3 fins sur 3');
	await expectNoHorizontalOverflow(page);
	expect(errors, errors.join('\n')).toEqual([]);
}

async function runNavigation(page: Page, label: string, errors: string[]) {
	await mockChatApis(page);
	await page.goto('/scenarios');
	await expect(page.locator('.fn-title')).toContainText('La vraie vie en France');
	await expect(page.locator('.dock-tab')).toHaveCount(5);
	// Direction 2 : la version est visible dans la barre haute desktop, masquée sur la pilule mobile.
	const wideNav = (page.viewportSize()?.width ?? 393) >= 900;
	if (wideNav) await expect(page.locator('.dock-version')).toBeVisible();
	else await expect(page.locator('.dock-version')).toBeHidden();

	// Scénarios → Chat via le dock.
	await page.locator('.dock-tab', { hasText: 'Chat' }).click();
	await page.waitForURL('**/chat');
	await expect(page.locator('.dock-tab', { hasText: 'Chat' })).toHaveClass(/active/);

	// Chat → Jouer (le 5e onglet) → /scenarios.
	await page.locator('.dock-tab', { hasText: 'Jouer' }).click();
	await page.waitForURL('**/scenarios');
	await expect(page.locator('.dock-tab', { hasText: 'Jouer' })).toHaveClass(/active/);

	// Bascule vers les histoires : même onglet actif, route propre.
	await expect(page.locator('.fun-switch')).toHaveCount(1);
	await page.locator('.fun-switch a', { hasText: 'Histoires' }).click();
	await page.waitForURL('**/histoires');
	await expect(page.locator('.dock-tab', { hasText: 'Jouer' })).toHaveClass(/active/);
	await expect(page.locator('.reader-title')).toHaveCount(0);
	await expectNoHorizontalOverflow(page);
	await shot(page, `${label}-histoires-liste-finale`);

	// Histoires → Chat → Jouer : retour au calme, pas detour.
	await page.locator('.dock-tab', { hasText: 'Chat' }).click();
	await page.waitForURL('**/chat');
	await page.locator('.dock-tab', { hasText: 'Jouer' }).click();
	await page.waitForURL('**/scenarios');
	await expect(page.locator('.dock-tab')).toHaveCount(5);
	await expectNoHorizontalOverflow(page);
	expect(errors, errors.join('\n')).toEqual([]);
}

const VIEWPORTS = [
	{ label: 'mobile-390x844', width: 390, height: 844, mobile: true },
	{ label: 'desktop-1280x720', width: 1280, height: 720, mobile: false },
] as const;

// Sur un poste où le navigateur Playwright par défaut n'est pas installé, pointer un Chromium existant.
const PW_CHROME_PATH = process.env.PW_CHROME_PATH;
if (PW_CHROME_PATH) test.use({ launchOptions: { executablePath: PW_CHROME_PATH } });

for (const vp of VIEWPORTS) {
	test.describe(`item 516 — ${vp.label}`, () => {
		test.use({
			baseURL: 'http://localhost:5174',
			viewport: { width: vp.width, height: vp.height },
			deviceScaleFactor: vp.mobile ? 2 : 1,
			isMobile: vp.mobile,
			hasTouch: vp.mobile,
		});

		test('scénarios : 5 situations, bonne et mauvaise réponse, bilan, rejouer', async ({ page }) => {
			const errors = trackErrors(page);
			await runScenarios(page, vp.label, errors);
		});

		test('histoires : embranchements, fins, glossaire khmer, progression locale', async ({ page }) => {
			const errors = trackErrors(page);
			await runStories(page, vp.label, errors);
		});

		test('navigation dock + chat aller-retour', async ({ page }) => {
			const errors = trackErrors(page);
			await runNavigation(page, vp.label, errors);
		});
	});
}

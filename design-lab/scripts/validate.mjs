// Validation locale des maquettes « design-lab » (hors-ligne, sans dépendance réseau).
// Usage : node design-lab/scripts/validate.mjs
// Nécessite playwright (déjà dans node_modules) et un Chromium installé localement.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'validation');
fs.mkdirSync(OUT, { recursive: true });

function findChrome() {
	if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
	const home = process.env.HOME || '';
	const pw = path.join(home, '.cache/ms-playwright');
	if (fs.existsSync(pw)) {
		const dirs = fs.readdirSync(pw).filter((d) => d.startsWith('chromium-')).sort().reverse();
		for (const d of dirs) {
			for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
				const p = path.join(pw, d, rel);
				if (fs.existsSync(p)) return p;
			}
		}
	}
	for (const p of ['/home/cyin/.local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
		if (fs.existsSync(p)) return p;
	}
	return undefined;
}

const CHROME = findChrome();
const dirs = ['direction-1-lettre-a-deux', 'direction-2-jardin-de-lumiere', 'direction-3-deux-ciels'];
const screens = ['accueil', 'horloge'];
const viewports = [
	{ name: 'mobile', width: 390, height: 844, mobile: true },
	{ name: 'desktop', width: 1280, height: 720, mobile: false },
];

const browser = await chromium.launch({ headless: true, executablePath: CHROME });
const report = { generatedAt: new Date().toISOString(), chrome: CHROME, pages: {}, interactions: {}, summary: {} };
let allPass = true;

const CONTRAST_FN = () => {
	const parse = (c) => {
		const m = c && c.match(/rgba?\(([^)]+)\)/);
		if (!m) return null;
		const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
		return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
	};
	const lin = (v) => {
		v /= 255;
		return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	};
	const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
	const ratio = (a, b) => {
		const la = lum(a), lb = lum(b);
		return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
	};
	const blend = (fg, bg) => ({
		r: Math.round(fg.r * fg.a + bg.r * (1 - fg.a)),
		g: Math.round(fg.g * fg.a + bg.g * (1 - fg.a)),
		b: Math.round(fg.b * fg.a + bg.b * (1 - fg.a)),
		a: 1,
	});
	const bgOf = (el) => {
		for (let e = el; e; e = e.parentElement) {
			const s = getComputedStyle(e);
			const c = parse(s.backgroundColor);
			if (c && c.a >= 0.98) return c;
		}
		const b = parse(getComputedStyle(document.body).backgroundColor);
		return b && b.a >= 0.98 ? b : { r: 255, g: 255, b: 255, a: 1 };
	};
	const isVisible = (el) => {
		const r = el.getBoundingClientRect();
		if (r.width < 2 || r.height < 2) return false;
		const s = getComputedStyle(el);
		if (s.visibility === 'hidden' || parseFloat(s.display) === 0) return false;
		if (el.closest('[hidden], .sr-only, .skip, svg')) return false;
		for (let e = el; e; e = e.parentElement) {
			const st = getComputedStyle(e);
			if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
		}
		return true;
	};
	const results = [];
	const els = [...document.querySelectorAll('body *')].filter((el) => {
		if (!isVisible(el)) return false;
		const hasDirectText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
		return hasDirectText;
	});
	for (const el of els) {
		const s = getComputedStyle(el);
		const fg = parse(s.color);
		if (!fg) continue;
		const bg = bgOf(el);
		const fgEff = fg.a < 1 ? blend(fg, bg) : fg;
		const size = parseFloat(s.fontSize);
		const weight = parseInt(s.fontWeight, 10) || 400;
		const large = size >= 24 || (size >= 18.66 && weight >= 700);
		const need = large ? 3 : 4.5;
		const r = ratio(fgEff, bg);
		if (r < need) {
			results.push({
				text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 50),
				ratio: Math.round(r * 100) / 100,
				need,
				size,
				weight,
				fg: s.color,
				bg: `rgb(${bg.r}, ${bg.g}, ${bg.b})`,
				tag: el.tagName.toLowerCase(),
			});
		}
	}
	return results;
};

for (const dir of dirs) {
	for (const screen of screens) {
		const key = `${dir}/${screen}`;
		report.pages[key] = {};
		for (const vp of viewports) {
			const ctx = await browser.newContext({
				viewport: { width: vp.width, height: vp.height },
				deviceScaleFactor: vp.mobile ? 2 : 1,
				isMobile: vp.mobile,
				hasTouch: vp.mobile,
				locale: 'fr-FR',
			});
			const page = await ctx.newPage();
			const errors = [];
			const external = [];
			page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
			page.on('pageerror', (e) => errors.push(String(e)));
			page.on('request', (r) => {
				const u = r.url();
				if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
			});
			await page.goto('file://' + path.join(ROOT, dir, screen + '.html'));
			await page.waitForTimeout(450);

			const layout = await page.evaluate(() => {
				const vw = window.innerWidth;
				const overflow = [];
				for (const el of document.querySelectorAll('body *')) {
					const r = el.getBoundingClientRect();
					if (r.width < 1 || r.height < 1) continue;
					const s = getComputedStyle(el);
					if (s.visibility === 'hidden' || s.display === 'none') continue;
					if (el.closest('.skip')) continue;
					if (r.right > vw + 1 || r.left < -1) {
						overflow.push({ tag: el.tagName.toLowerCase(), cls: (el.className || '').toString().slice(0, 40), left: Math.round(r.left), right: Math.round(r.right) });
						if (overflow.length >= 6) break;
					}
				}
				return {
					docScrollWidth: document.documentElement.scrollWidth,
					clientWidth: vw,
					bodyScrollWidth: document.body.scrollWidth,
					overflow,
				};
			});

			const targets = await page.evaluate(() => {
				const bad = [];
				for (const el of document.querySelectorAll('button, a[href], input, textarea, select, [role="button"]')) {
					const r = el.getBoundingClientRect();
					if (r.width < 1 || r.height < 1) continue;
					if (el.closest('[hidden], .skip')) continue;
					const s = getComputedStyle(el);
					if (s.visibility === 'hidden' || s.display === 'none') continue;
					if (el.closest('.skip')) continue;
					if (r.width < 44 || r.height < 44) {
						bad.push({
							label: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40),
							w: Math.round(r.width),
							h: Math.round(r.height),
						});
					}
				}
				return bad;
			});

			const contrast = await page.evaluate(CONTRAST_FN);

			// focus visible : parcours clavier des 6 premiers arrêts
			const focusStops = [];
			for (let i = 0; i < 6; i++) {
				await page.keyboard.press('Tab');
				const info = await page.evaluate(() => {
					const el = document.activeElement;
					if (!el || el === document.body) return null;
					const s = getComputedStyle(el);
					return {
						tag: el.tagName.toLowerCase(),
						label: (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 32),
						outlineStyle: s.outlineStyle,
						outlineWidth: s.outlineWidth,
						outlineColor: s.outlineColor,
						focused: el.matches(':focus-visible'),
					};
				});
				if (info) focusStops.push(info);
			}
			const focusBad = focusStops.filter((f) => !(f.focused && f.outlineStyle !== 'none' && parseFloat(f.outlineWidth) >= 2));

			report.pages[key][vp.name] = {
				errors,
				externalRequests: external,
				overflow: layout.docScrollWidth > vp.width || layout.overflow.length > 0 ? { ...layout } : null,
				smallTargets: targets,
				contrastFailures: contrast,
				focusStops,
				focusBad,
			};
			if (errors.length || external.length || layout.docScrollWidth > vp.width || layout.overflow.length || targets.length || contrast.length || focusBad.length) allPass = false;
			await ctx.close();
		}
	}
}

// Réduction des animations
const rmCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
const rmPage = await rmCtx.newPage();
await rmPage.goto('file://' + path.join(ROOT, dirs[0], 'accueil.html'));
const rm = await rmPage.evaluate(() => {
	const tab = document.querySelector('.tab');
	const btn = document.querySelector('.iconbtn');
	return {
		tabTransitionDuration: getComputedStyle(tab).transitionDuration,
		btnTransitionDuration: getComputedStyle(btn).transitionDuration,
		runningAnimations: document.getAnimations().length,
	};
});
report.reducedMotion = rm;
await rmCtx.close();

// Interactions clés (desktop)
async function interact(dir, screen, fn) {
	const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR' });
	const page = await ctx.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto('file://' + path.join(ROOT, dir, screen + '.html'));
	await page.waitForTimeout(200);
	const checks = {};
	try {
		await fn(page, checks);
	} catch (e) {
		checks.exception = String(e);
	}
	checks.errors = errors;
	await ctx.close();
	return checks;
}

for (const dir of dirs) {
	report.interactions[`${dir}/accueil`] = await interact(dir, 'accueil', async (page, c) => {
		const toggle = page.locator('[data-trans-toggle]').first();
		const panel = page.locator('.translation').first();
		await toggle.click();
		c.translationOpens = await panel.isVisible();
		c.ariaExpanded = await toggle.getAttribute('aria-expanded');
		await toggle.click();
		c.translationCloses = !(await panel.isVisible());
		await page.locator('[data-prev-day]').click();
		c.prevDayLabel = (await page.locator('[data-date-fr]').textContent()).trim();
		c.prevDayKhmer = (await page.locator('[data-date-kh]').textContent()).trim();
		await page.locator('[data-next-day]').click();
		c.nextDayLabel = (await page.locator('[data-date-fr]').textContent()).trim();
		await page.locator('[data-input]').fill('Petit message de test');
		c.sendEnabled = !(await page.locator('[data-send]').isDisabled());
		await page.locator('[data-send]').click();
		c.messageAdded = (await page.locator('[data-messages]').innerText()).includes('Petit message de test');
		c.inputCleared = (await page.locator('[data-input]').inputValue()) === '';
		await page.locator('.tab[data-demo-action]').first().click();
		c.toastShown = await page.locator('[data-toast]').evaluate((el) => el.classList.contains('is-open') && el.textContent.length > 0);
	});
	report.interactions[`${dir}/horloge`] = await interact(dir, 'horloge', async (page, c) => {
		const card = page.locator('.since-card').first();
		await card.locator('[data-edit-open]').click();
		c.editFormOpens = await card.locator('[data-edit-form]').isVisible();
		await card.locator('[data-edit-cancel]').click();
		c.editFormCancels = await card.locator('[data-view]').isVisible();
		await card.locator('[data-edit-open]').click();
		await card.locator('[data-date-input]').fill('2026-11-03');
		await card.locator('[data-edit-form] button[type=submit]').click();
		c.daysUpdated = (await card.locator('[data-days]').textContent()).trim();
		await page.locator('[data-feast-open]').click();
		c.feastFormOpens = await page.locator('[data-feast-form]').isVisible();
		await page.locator('[data-feast-label]').fill('Anniversaire de Lys');
		await page.locator('[data-feast-date]').fill('2026-12-30');
		await page.locator('[data-feast-form] button[type=submit]').click();
		c.feastAdded = (await page.locator('[data-feast-list] .feast-item').count()) === 3;
		await page.locator('[data-feast-list] .feast-item').last().locator('[data-feast-delete]').click();
		c.feastDeleted = (await page.locator('[data-feast-list] .feast-item').count()) === 2;
		await page.locator('[data-feast-list] .feast-item').first().locator('[data-feast-edit]').click();
		c.feastEditPrefill = (await page.locator('[data-feast-label]').inputValue()) === 'Noël';
		await page.locator('[data-feast-cancel]').click();
		await page.locator('.tab[data-demo-action]').first().click();
		c.toastShown = await page.locator('[data-toast]').evaluate((el) => el.classList.contains('is-open') && el.textContent.length > 0);
	});
	for (const [k, v] of Object.entries(report.interactions[`${dir}/horloge`])) {
		if (v === false || k === 'exception' || (Array.isArray(v) && v.length)) allPass = false;
	}
	for (const [k, v] of Object.entries(report.interactions[`${dir}/accueil`])) {
		if (v === false || k === 'exception' || (Array.isArray(v) && v.length)) allPass = false;
	}
}

report.summary.allPass = allPass;
await browser.close();
fs.writeFileSync(path.join(OUT, 'rapport-validation.json'), JSON.stringify(report, null, 2));

const lines = [];
lines.push('# Rapport de validation des maquettes');
lines.push('');
lines.push(`Généré le ${report.generatedAt} · Chromium local (${CHROME}) · hors-ligne (file://)`);
lines.push('');
for (const [key, byVp] of Object.entries(report.pages)) {
	for (const [vp, data] of Object.entries(byVp)) {
		lines.push(`- **${key} · ${vp}** : erreurs console=${data.errors.length}, requêtes externes=${data.externalRequests.length}, débordement horizontal=${data.overflow ? 'OUI' : 'non'}, cibles <44px=${data.smallTargets.length}, contrastes < seuil=${data.contrastFailures.length}, focus non visible=${data.focusBad.length}`);
	}
}
lines.push('');
lines.push('## Interactions');
for (const [key, data] of Object.entries(report.interactions)) {
	lines.push(`- **${key}** : ${JSON.stringify(data)}`);
}
lines.push('');
lines.push('## Reduced motion');
lines.push(`- ${JSON.stringify(report.reducedMotion)}`);
lines.push('');
lines.push(`**Verdict global : ${allPass ? 'PASS' : 'ÉCHECS À CORRIGER'}**`);
fs.writeFileSync(path.join(OUT, 'rapport-validation.md'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exit(allPass ? 0 : 1);

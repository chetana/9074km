// Captures finales des 3 directions (mobile 390×844, desktop 1280×720) + planche comparative.
// Usage : node design-lab/scripts/capture.mjs
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAP = path.join(ROOT, 'captures');
const EVID = path.join(ROOT, 'evidence');
fs.mkdirSync(CAP, { recursive: true });

function findChrome() {
	if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
	const pw = path.join(process.env.HOME || '', '.cache/ms-playwright');
	if (fs.existsSync(pw)) {
		for (const d of fs.readdirSync(pw).filter((x) => x.startsWith('chromium-')).sort().reverse()) {
			const p = path.join(pw, d, 'chrome-linux64/chrome');
			if (fs.existsSync(p)) return p;
		}
	}
	for (const p of ['/home/cyin/.local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']) if (fs.existsSync(p)) return p;
	return undefined;
}

const browser = await chromium.launch({ headless: true, executablePath: findChrome() });

const dirs = [
	['d1-lettre-a-deux', 'direction-1-lettre-a-deux'],
	['d2-jardin-de-lumiere', 'direction-2-jardin-de-lumiere'],
	['d3-deux-ciels', 'direction-3-deux-ciels'],
];
const screens = ['accueil', 'horloge'];
const viewports = [
	{ name: 'mobile', width: 390, height: 844, dpr: 2, mobile: true },
	{ name: 'desktop', width: 1280, height: 720, dpr: 1, mobile: false },
];

async function optimize(file) {
	const before = fs.statSync(file).size;
	const buf = await sharp(file).png({ palette: true, quality: 88, compressionLevel: 9, effort: 10 }).toBuffer();
	fs.writeFileSync(file, buf);
	return { before, after: buf.length };
}

for (const [short, dir] of dirs) {
	for (const screen of screens) {
		for (const vp of viewports) {
			const ctx = await browser.newContext({
				viewport: { width: vp.width, height: vp.height },
				deviceScaleFactor: vp.dpr,
				isMobile: vp.mobile,
				hasTouch: vp.mobile,
				locale: 'fr-FR',
			});
			const page = await ctx.newPage();
			await page.goto('file://' + path.join(ROOT, dir, screen + '.html'));
			await page.waitForTimeout(450);
			const file = path.join(CAP, `${short}-${screen}-${vp.name}.png`);
			await page.screenshot({ path: file, fullPage: false });
			const opt = await optimize(file);
			console.log(`${short}-${screen}-${vp.name}.png`, `${Math.round(opt.before / 1024)}K -> ${Math.round(opt.after / 1024)}K`);
			await ctx.close();
		}
	}
}

// Planche comparative (locale, images relatives)
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.goto('file://' + path.join(ROOT, 'comparatif.html'));
await page.evaluate(async () => {
	await Promise.all([...document.images].map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = r; }))));
});
await page.waitForTimeout(300);
const compFile = path.join(CAP, 'comparatif.png');
await page.screenshot({ path: compFile, fullPage: true });
const compOpt = await optimize(compFile);
console.log('comparatif.png', `${Math.round(compOpt.before / 1024)}K -> ${Math.round(compOpt.after / 1024)}K`);
await ctx.close();
await browser.close();

// Optimise aussi les captures d'audit (dossier evidence/)
let evBefore = 0, evAfter = 0;
for (const f of fs.readdirSync(EVID).filter((f) => f.endsWith('.png'))) {
	const o = await optimize(path.join(EVID, f));
	evBefore += o.before;
	evAfter += o.after;
}
console.log(`evidence: ${Math.round(evBefore / 1024)}K -> ${Math.round(evAfter / 1024)}K`);

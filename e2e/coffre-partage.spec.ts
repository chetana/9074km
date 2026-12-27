import { mkdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'
import { test, expect, type Page } from '@playwright/test'

// Partage public, ZIP et vidéo souvenir sur une pile RÉELLE mais jetable (Postgres + s3mock), jamais la prod :
// voir e2e/support/partage-stack.sh. 5175 = session de test, 5176 = aucun bypass (vrai visiteur anonyme).
const LIVE = process.env.PARTAGE_E2E === '1'
const OWNER = 'http://localhost:5175'
const ANON = 'http://localhost:5176'
const SHOTS = 'docs/captures'
test.skip(!LIVE, 'PARTAGE_E2E=1 et la pile jetable sont nécessaires')
test.use({ baseURL: OWNER })
test.beforeEach(async ({ page, isMobile }) => { if (isMobile) await page.setViewportSize({ width: 390, height: 844 }) })

const COLORS = ['#ffb3c1', '#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff', '#a0c4ff', '#bdb2ff', '#ffc6ff', '#f4a6b8', '#a8d8b9']
const photo = (i: number) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${i % 4 === 3 ? 1600 : 800}"><rect width="100%" height="100%" fill="${COLORS[i]}"/><circle cx="${300 + i * 60}" cy="350" r="180" fill="#fff9"/><path d="M0 800L450 420L900 800Z" fill="#8a6a7a66"/><text x="80" y="160" font-size="120" fill="#5a3a4a">${i + 1}</text></svg>`)).jpeg().toBuffer()

function watch(page: Page, errors: string[]) {
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
	page.on('pageerror', (e) => errors.push(String(e)))
}

async function seed(page: Page, mobile: boolean) {
	const month = mobile ? '11' : '10'
	const paths: string[] = []
	const upload = async (path: string, type: string, body: Buffer) => {
		const signed = await page.request.post('/api/coffre/sign-upload', { data: { path, contentType: type } })
		expect(signed.ok()).toBe(true)
		const put = await page.request.put((await signed.json()).url, { headers: { 'content-type': type }, data: body })
		expect(put.ok()).toBe(true)
		paths.push(path)
	}
	for (let i = 0; i < 10; i++) await upload(`2026/${month}/${10 + Math.floor(i / 4)}/p${String(i).padStart(2, '0')}.jpg`, 'image/jpeg', await photo(i))
	const clip = `/tmp/lys833-clip-${month}.mp4`
	execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25:duration=2', '-pix_fmt', 'yuv420p', clip])
	await upload(`2026/${month}/12/clip.mp4`, 'video/mp4', readFileSync(clip))
	const created = await page.request.post('/api/coffre/events', { data: { name: 'Week-end à Lyon', dateStart: `2026-${month}-10`, dateEnd: `2026-${month}-12`, place: 'Lyon', emoji: '🚆', color: 'peach', autoAttach: false, mediaPaths: paths } })
	expect(created.status(), await created.text()).toBe(201)
	return (await created.json()).event.id as number
}

test('partage public → visiteur anonyme → révocation ; ZIP ; vidéo souvenir', async ({ page, browser, isMobile }) => {
	test.setTimeout(240_000)
	mkdirSync(SHOTS, { recursive: true })
	const size = isMobile ? 'mobile' : 'desktop'
	const errors: string[] = []
	watch(page, errors)
	const id = await seed(page, isMobile)
	await page.goto(`/coffre?v=events&e=${id}`)
	await expect(page.locator('.cell')).toHaveCount(11)
	// Résumé : vraie base jetable (migration 006), IA coupée sur cette pile → gabarit, non mis en cache.
	const summary = page.getByRole('region', { name: /En un coup d’œil/ })
	await expect(summary).toContainText('« Week-end à Lyon » à Lyon : 10 photos et 1 vidéo sur 3 jours.')
	await summary.getByRole('button', { name: /Régénérer/ }).click()
	await expect(summary.getByRole('button', { name: /Régénérer/ })).toBeEnabled()
	const menu = async (extra: string) => {
		await page.locator('button.more').click()
		await page.locator(`[data-extra=${extra}]`).click()
	}

	// ── Partage
	await page.locator('button.more').click()
	await expect(page.locator('[data-extra]')).toHaveCount(3)
	await page.waitForTimeout(500)
	await page.screenshot({ path: `${SHOTS}/menu-partage-${size}.png` })
	await page.locator('[data-extra=share]').click()
	await page.getByRole('button', { name: /^Créer le lien/ }).click()
	const url = await page.locator('.share-url').inputValue()
	expect(url).toMatch(/\/partage\/[A-Za-z0-9_-]{32}$/)
	await expect(page.getByText(/créé le .* expire le/)).toBeVisible()
	await page.waitForTimeout(400)
	await page.screenshot({ path: `${SHOTS}/partage-feuille-${size}.png` })
	await page.keyboard.press('Escape')
	await expect(page.locator('.share-url')).toHaveCount(0)

	// ── Visiteur sans aucun cookie, sur un serveur SANS bypass d'auth
	const context = await browser.newContext({ viewport: isMobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }, isMobile, hasTouch: isMobile, deviceScaleFactor: isMobile ? 3 : 1 })
	const visitor = await context.newPage()
	const visitorErrors: string[] = []
	watch(visitor, visitorErrors)
	const link = url.replace(OWNER, ANON)
	expect((await context.request.get(`${ANON}/api/coffre/events/${id}/share`)).status()).toBe(401)
	const res = await visitor.goto(link, { waitUntil: 'networkidle' })
	expect(res!.status()).toBe(200)
	const shared = visitor.getByRole('region', { name: /En un coup d’œil/ })
	await expect(shared).toContainText('10 photos et 1 vidéo sur 3 jours.')
	await expect(shared.locator('[lang="km"]').last()).toContainText('រូបភាព 10')
	if (isMobile) await visitor.screenshot({ path: `${SHOTS}/resume-partage-mobile.png` })
	expect(res!.headers()['x-robots-tag']).toContain('noindex')
	expect(res!.headers()['referrer-policy']).toBe('no-referrer')
	await expect(visitor.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex, nofollow')
	await expect(visitor).toHaveURL(link) // aucune redirection vers la connexion
	await expect(visitor.locator('.grid li')).toHaveCount(11)
	await expect(visitor.locator('h1')).toHaveText('Week-end à Lyon')
	await expect(visitor.locator('.nav-dock, nav[class*=dock]')).toHaveCount(0)
	await expect.poll(() => visitor.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.hero img, .grid img')].slice(0, 6).every((i) => i.complete && i.naturalWidth > 0))).toBe(true)
	expect(await visitor.content()).not.toMatch(/2026\/1[01]\/1[0-2]\/|S3_|X-Amz/)
	expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
	await visitor.screenshot({ path: `${SHOTS}/partage-public-${size}.png` })
	await visitor.getByRole('button', { name: /^Diaporama/ }).click()
	await expect(visitor.locator('.slideshow .counter')).toHaveText('1 / 11')
	await expect(visitor.locator('.slideshow .layer img.media')).toBeVisible()
	await visitor.keyboard.press('ArrowRight')
	await expect(visitor.locator('.slideshow .counter')).toHaveText('2 / 11')
	await visitor.waitForTimeout(1000)
	await visitor.screenshot({ path: `${SHOTS}/partage-diaporama-${size}.png` })
	await visitor.keyboard.press('Escape')
	await expect(visitor.locator('.slideshow')).toHaveCount(0)
	expect(visitorErrors).toEqual([])

	// ── Révocation
	await menu('share')
	await page.getByRole('button', { name: /^Révoquer le lien/ }).click()
	await expect(page.locator('.share-url')).toHaveCount(0)
	await page.keyboard.press('Escape')
	const gone = await visitor.goto(link, { waitUntil: 'networkidle' }) // le 404 du document est attendu en console
	expect(gone!.status()).toBe(404)
	await expect(visitor.getByText('Lien expiré ou révoqué')).toBeVisible()
	await expect(visitor.locator('.grid')).toHaveCount(0)
	await visitor.screenshot({ path: `${SHOTS}/partage-revoque-${size}.png` })
	await context.close()

	// ── ZIP (vérification retardée pour voir l'état « préparation »)
	await page.route('**/zip?check=1', async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue() })
	const downloading = page.waitForEvent('download')
	await menu('zip')
	await expect(page.locator('.preparing')).toBeVisible()
	await page.screenshot({ path: `${SHOTS}/zip-etat-${size}.png` })
	const zip = await downloading
	expect(zip.suggestedFilename()).toMatch(/week-end-a-lyon\.zip$/)
	const listing = JSON.parse(execFileSync('python3', ['-I', '-c', 'import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None\nprint(json.dumps(z.namelist()))', await zip.path()]).toString())
	expect(listing).toHaveLength(12)
	expect(listing[0]).toBe('LISEZMOI.txt')
	expect(listing.slice(1).every((n: string) => /^2026-1[01]-1[0-2]_\d{6}_\d{3}\.(jpg|mp4)$/.test(n))).toBe(true)

	// ── Vidéo souvenir
	await menu('video')
	const video = page.locator('.souvenir')
	await expect(video).toHaveAttribute('data-step', 'setup')
	await expect(video.locator('.pick')).toHaveCount(10)
	await expect(video.locator('.pick[aria-pressed=true]')).toHaveCount(10)
	await page.waitForTimeout(800)
	await page.screenshot({ path: `${SHOTS}/video-souvenir-assistant-${size}.png` })
	await video.getByRole('button', { name: '15 s' }).click()
	await video.getByRole('button', { name: /^Créer la vidéo/ }).click()
	await expect(video).toHaveAttribute('data-step', 'rendering', { timeout: 20_000 })
	await page.waitForTimeout(5000)
	await page.screenshot({ path: `${SHOTS}/video-souvenir-rendu-${size}.png` })
	await expect(video).toHaveAttribute('data-step', 'done', { timeout: 60_000 })
	await expect.poll(() => video.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(1280)
	await video.locator('video').evaluate((v: HTMLVideoElement) => new Promise((ok) => { v.onseeked = () => ok(null); v.currentTime = 1 }))
	await page.screenshot({ path: `${SHOTS}/video-souvenir-preview-${size}.png` })
	const saving = page.waitForEvent('download')
	await video.getByRole('link', { name: /^Télécharger la vidéo/ }).click()
	const file = await saving
	const probe = execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,nb_read_packets:packet=pts_time', '-of', 'json', await file.path()], { maxBuffer: 20e6 }).toString()
	const data = JSON.parse(probe)
	const stream = data.streams[0]
	const times = data.packets.map((p: { pts_time: string }) => Number(p.pts_time)).filter(Number.isFinite)
	console.log(`vidéo ${size}: ${file.suggestedFilename()} ${stream.codec_name} ${stream.width}x${stream.height}, ${stream.nb_read_packets} images, ${Math.max(...times).toFixed(1)} s`)
	expect(Math.max(...times)).toBeGreaterThan(13)
	await page.keyboard.press('Escape')
	await expect(video).toHaveCount(0)
	expect(errors).toEqual([])
})

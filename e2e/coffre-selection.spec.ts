import { test, expect, type Page, type Locator } from '@playwright/test'

// Sélection façon Photos + « Retirer de l'évènement » ≠ « Supprimer ». Auth et API simulées avec ÉTAT (évènement,
// fichiers du coffre, couverture) : rien de réel n'est touché. Appui long = vrai doigt (CDP) sur mobile, souris sinon.
const DAY = '2026/10/11/'
const P = (n: string) => `${DAY}${n}.jpg`
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#fcd"/></svg>'
const PHOTO = (hue: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="hsl(${hue},70%,80%)"/><circle cx="150" cy="130" r="60" fill="hsl(${hue},60%,62%)"/></svg>`

test.beforeEach(async ({ page, isMobile }) => {
	if (isMobile) await page.setViewportSize({ width: 390, height: 844 })
})

async function setup(page: Page, opts: { cover?: string | null } = {}) {
	const names = ['a', 'b', 'c', 'd', 'e', 'f']
	const state = {
		vault: names.map(P), // fichiers du coffre
		event: names.map(P), // rattachés à l'évènement 1
		cover: opts.cover ?? null as string | null,
		version: 1,
		calls: [] as string[],
		failRemove: false,
		failDelete: new Set<string>(),
		errors: [] as string[],
	}
	page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) state.errors.push(m.text()) })
	page.on('pageerror', (e) => state.errors.push(e.message))
	const json = (r: any, b: unknown, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
	const dto = () => ({
		id: 1, names: { fr: 'Week-end à Lyon', en: 'Lyon', kh: 'ចុងសប្តាហ៍នៅលីយ៉ុង' }, nameSrcLang: 'fr', namesPending: false,
		dates: { start: '2026-10-11', end: '2026-10-11' }, cover: state.cover ?? state.event.at(-1) ?? null, place: 'Lyon', emoji: '🚆',
		color: 'peach', autoAttach: true, version: state.version, count: state.event.length, upcoming: false,
	})
	await page.route('**/api/auth/sign-in', (r) => r.fulfill({ status: 200, body: 'sign-in (simulé)' }))
	await page.route(/__data\.json/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ type: 'data', nodes: [{ type: 'data', data: [{ user: 1 }, { id: 2, email: 3, name: 4, picture: 5 }, 2, 'c@x.fr', 'Chet', ''], uses: {} }, { type: 'skip' }] }) }))
	await page.route('**/api/version', (r) => json(r, { version: '1.0.333' }))
	await page.route('**/api/coffre/og-image*', (r) => {
		const f = new URL(r.request().url()).searchParams.get('path')!.split('/').pop()!
		return r.fulfill({ contentType: 'image/svg+xml', body: PHOTO((f.charCodeAt(0) - 97) * 55) })
	})
	await page.route('**/api/coffre/sign-download*', (r) => json(r, { url: 'data:image/svg+xml;base64,' + Buffer.from(SVG).toString('base64') }))
	await page.route('**/api/coffre/cover*', (r) => json(r, { cover: null }))
	await page.route('**/api/coffre/list*', (r) => {
		const prefix = new URL(r.request().url()).searchParams.get('prefix')
		if (prefix === DAY) return json(r, { prefixes: [], items: state.vault.map((name) => ({ name, size: 1, updated: '' })) })
		if (prefix === '2026/10/') return json(r, { prefixes: [DAY], items: [] })
		return json(r, { prefixes: [], items: [] })
	})
	await page.route(/\/api\/coffre\/(note|meta|reactions)/, (r) => (r.request().url().includes('note') ? r.fulfill({ body: '' }) : json(r, {})))
	await page.route('**/api/coffre/media/unclassified*', (r) => json(r, { total: 0, items: [], nextCursor: null }))
	await page.route('**/api/coffre/events/suggestions', (r) => json(r, { suggestions: [] }))
	await page.route('**/api/coffre/events/for-date*', (r) => json(r, { events: [dto()], tags: {}, tagEvents: [] }))
	await page.route(/\/api\/coffre\/events(\?.*)?$/, (r) => json(r, { events: [dto(), { ...dto(), id: 2, names: { fr: 'Autre', en: 'Other', kh: 'ផ្សេង' }, count: 0, cover: null }] }))
	await page.route(/\/api\/coffre\/events\/1$/, (r) => {
		const body = r.request().postDataJSON()
		state.calls.push(`PATCH cover=${body.coverPath}`)
		state.cover = body.coverPath
		state.version++
		return json(r, { event: dto() })
	})
	await page.route(/\/api\/coffre\/events\/1\/media/, (r) => {
		const method = r.request().method()
		if (method === 'GET') return json(r, { paths: state.event })
		const { paths, mode } = r.request().postDataJSON() as { paths: string[]; mode?: string }
		state.calls.push(`${method} ${paths.map((p) => p.slice(DAY.length, -4)).join(',')}${mode ? ` ${mode}` : ''}`)
		if (method === 'DELETE') {
			if (state.failRemove) return json(r, {}, 500)
			const cover = state.cover && paths.includes(state.cover) ? state.cover : null
			if (cover) state.cover = null
			state.event = state.event.filter((p) => !paths.includes(p))
			return json(r, { success: true, removed: paths.length, cover })
		}
		state.event = [...new Set([...state.event, ...paths])].sort()
		return json(r, { success: true, added: paths.length, skipped: [] })
	})
	await page.route('**/api/coffre/delete*', (r) => {
		const path = new URL(r.request().url()).searchParams.get('path')!
		state.calls.push(`S3DELETE ${path.slice(DAY.length, -4)}`)
		if (state.failDelete.has(path)) return json(r, {}, 500)
		state.vault = state.vault.filter((p) => p !== path)
		state.event = state.event.filter((p) => p !== path)
		return json(r, { success: true })
	})
	return state
}

const open = async (page: Page) => {
	await page.goto('/coffre?v=events&e=1')
	await page.locator('.cell .tile').first().waitFor()
}
const tile = (page: Page, i: number) => page.locator('.cell .tile').nth(i)
const action = (page: Page, id: string) => page.locator(`.selbar .act.${id}`)
const count = (page: Page) => page.locator('.selbar .count')

async function longPress(page: Page, target: Locator, isMobile: boolean) {
	await target.scrollIntoViewIfNeeded()
	const box = (await target.boundingBox())!
	const x = box.x + box.width / 2
	const y = box.y + box.height / 2
	if (isMobile) {
		const cdp = await page.context().newCDPSession(page)
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
		await page.waitForTimeout(650)
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
		await cdp.detach()
	} else {
		await page.mouse.move(x, y)
		await page.mouse.down()
		await page.waitForTimeout(650)
		await page.mouse.up()
	}
}

const shot = async (page: Page, name: string, isMobile: boolean) => {
	if (!isMobile || !process.env.SHOTS_DIR) return
	await page.waitForTimeout(500)
	await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png`, scale: 'css' })
}

test('appui long → 2 cochés → Retirer (confirmé) : partis de l’évènement, gardés en vue Dates ; Annuler les remet', async ({ page, isMobile }) => {
	const s = await setup(page, { cover: P('b') })
	await open(page)
	await longPress(page, tile(page, 0), isMobile)
	await expect(count(page)).toContainText('1 sélectionné')
	await expect(tile(page, 0)).toHaveAttribute('aria-checked', 'true') // le relâchement ne décoche pas
	await expect(page.locator('.toast')).toHaveCount(0) // ni ne « clique » la barre apparue sous le doigt
	await expect(action(page, 'cover')).toBeVisible() // un seul élément : la barre propose la couverture
	await shot(page, 'selection-barre-mobile', isMobile)
	await tile(page, 1).click()
	await expect(count(page)).toContainText('2 sélectionné(s)')
	await expect(count(page)).toContainText('បានជ្រើស ២')
	await expect(page.locator('.viewer, [data-testid="viewer"]')).toHaveCount(0) // tap = cocher, pas ouvrir
	await expect(action(page, 'cover')).toHaveCount(0) // couverture : un seul élément
	for (const id of ['share', 'move', 'remove', 'delete']) {
		const box = (await action(page, id).boundingBox())!
		expect(box.height, id).toBeGreaterThanOrEqual(44)
		expect(box.width, id).toBeGreaterThanOrEqual(44)
	}
	await shot(page, 'selection-mode-mobile', isMobile)

	await action(page, 'remove').click()
	const dialog = page.getByRole('alertdialog')
	await expect(dialog).toContainText('Retirer 2 éléments de l’évènement ?')
	await expect(dialog).toContainText('restent dans le coffre')
	expect(s.calls).toEqual([])
	await dialog.locator('.ok').click()
	await expect(page.locator('.cell .tile')).toHaveCount(4)
	await expect(page.locator('.selbar')).toHaveCount(0)
	expect(s.calls).toEqual(['DELETE a,b'])
	expect(s.vault).toHaveLength(6)
	const toast = page.locator('.toast')
	await expect(toast).toContainText('2 retiré(s) de l’évènement')
	await shot(page, 'retirer-toast-mobile', isMobile)

	await toast.locator('.act').click()
	await expect(page.locator('.cell .tile')).toHaveCount(6)
	await expect.poll(() => s.calls).toEqual(['DELETE a,b', 'POST a,b keep', `PATCH cover=${P('b')}`]) // couverture choisie remise

	// Nouveau retrait sans Annuler : absents de l'évènement, toujours en vue Dates.
	await tile(page, 0).focus()
	await page.locator('.playbar .pick-mode').click()
	await tile(page, 0).click()
	await action(page, 'remove').click() // un seul : pas de confirmation, Annuler suffit
	await expect(page.locator('.cell .tile')).toHaveCount(5)
	await page.goto('/coffre?y=2026&m=10&d=11')
	await expect(page.locator('.day-files .tile')).toHaveCount(6)
	expect(s.errors).toEqual([])
})

test('Supprimer : confirmation distincte, annulable, puis fichiers effacés du coffre ; échec partiel = sélection conservée', async ({ page, isMobile }) => {
	const s = await setup(page)
	await open(page)
	await page.locator('.playbar .pick-mode').click()
	await expect(count(page)).toContainText('0 sélectionné')
	await expect(action(page, 'delete')).toBeDisabled()
	await tile(page, 0).click()
	await tile(page, 1).click()
	await action(page, 'delete').click()
	const dialog = page.getByRole('alertdialog')
	await expect(dialog).toContainText('Supprimer définitivement 2 élément(s) du coffre ?')
	await expect(dialog).toContainText('Impossible à annuler')
	await expect(dialog.locator('.cancel')).toBeVisible()
	await shot(page, 'supprimer-confirmation', isMobile)
	await dialog.locator('.cancel').click()
	await expect(count(page)).toContainText('2 sélectionné')
	expect(s.calls).toEqual([])

	s.failDelete.add(P('b'))
	await action(page, 'delete').click()
	await dialog.locator('.ok').click()
	await expect(page.locator('.toast').filter({ hasText: 'en échec' })).toContainText('1 suppression(s) en échec')
	await expect(count(page)).toContainText('1 sélectionné')
	await expect(page.locator('.cell .tile')).toHaveCount(5)
	expect(s.vault).not.toContain(P('a'))
	expect(s.vault).toContain(P('b'))
	expect(s.errors).toEqual([])
})

test('erreur réseau au retrait : toast d’erreur, sélection conservée, rien ne disparaît', async ({ page }) => {
	const s = await setup(page)
	s.failRemove = true
	await open(page)
	await page.locator('.playbar .pick-mode').click()
	await tile(page, 0).click()
	await action(page, 'remove').click()
	await expect(page.locator('.toast')).toContainText('Une erreur est survenue')
	await expect(count(page)).toContainText('1 sélectionné')
	await expect(page.locator('.cell .tile')).toHaveCount(6)
})

test('tout sélectionner / désélectionner, sorties (✕, Échap, retour arrière), clavier et filtre', async ({ page, isMobile }) => {
	const s = await setup(page)
	await open(page)
	const bar = page.locator('.selbar')
	const enter = () => page.locator('.playbar .pick-mode').click()
	await enter()
	await page.locator('.selbar .all').click()
	await expect(count(page)).toContainText('6 sélectionné')
	await page.locator('.selbar .all').click()
	await expect(count(page)).toContainText('0 sélectionné')
	await page.locator('.selbar .act.ghost').click()
	await expect(bar).toHaveCount(0)

	await enter()
	await tile(page, 2).focus()
	await page.keyboard.press('Space')
	await expect(tile(page, 2)).toHaveAttribute('aria-checked', 'true')
	await page.keyboard.press('Enter')
	await expect(tile(page, 2)).toHaveAttribute('aria-checked', 'false')
	await page.keyboard.press('Escape')
	await expect(bar).toHaveCount(0)

	await enter()
	await page.goBack()
	await expect(bar).toHaveCount(0)
	await expect(page.locator('.cell .tile')).toHaveCount(6) // toujours dans l'évènement

	await enter()
	await tile(page, 0).click()
	await page.locator('.filters').getByRole('button', { name: /Photos/ }).click()
	await expect(bar).toHaveCount(0)

	if (!isMobile) {
		await page.locator('.cell').nth(1).hover()
		await page.locator('.cell').nth(1).locator('.pick').click()
		await expect(count(page)).toContainText('1 sélectionné')
	}
	expect(s.errors).toEqual([])
})

test('une photo sélectionnée : couverture', async ({ page }) => {
	const s = await setup(page)
	await open(page)
	await page.locator('.playbar .pick-mode').click()
	await tile(page, 2).click()
	await action(page, 'cover').click()
	await expect(page.locator('.toast')).toContainText('Couverture mise à jour')
	await expect(page.locator('.selbar')).toHaveCount(0)
	expect(s.calls).toEqual([`PATCH cover=${P('c')}`])
})

test('retirer tout l’évènement : état vide, Annuler remet tout', async ({ page }) => {
	await setup(page)
	await open(page)
	await page.locator('.playbar .pick-mode').click()
	await page.locator('.selbar .all').click()
	await action(page, 'remove').click()
	await page.getByRole('alertdialog').locator('.ok').click()
	await expect(page.getByText('Aucune photo dans cet évènement')).toBeVisible()
	await page.locator('.toast .act').click()
	await expect(page.locator('.cell .tile')).toHaveCount(6)
})

test('vue Dates : Supprimer passe par la même confirmation définitive, puis efface du coffre', async ({ page }) => {
	const s = await setup(page)
	await page.goto('/coffre?y=2026&m=10&d=11')
	await page.locator('.day-files .tile').first().waitFor()
	await longPress(page, page.locator('.day-files .tile').first(), test.info().project.use.hasTouch === true)
	await page.locator('.selection-bar .delete-btn').click()
	const dialog = page.getByRole('alertdialog')
	await expect(dialog).toContainText('Supprimer définitivement 1 élément(s) du coffre ?')
	expect(s.calls).toEqual([])
	await dialog.locator('.ok').click()
	await expect(page.locator('.day-files .tile')).toHaveCount(5)
	expect(s.calls.filter((c) => c.startsWith('S3DELETE'))).toHaveLength(1)
	expect(s.errors).toEqual([])
})

// Routes cadeaux : auth, validation, statuts, plafond. Store et S3 mockés.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const requireAuthMock = vi.fn()
vi.mock('$lib/server/auth', () => ({ requireAuth: (e: unknown) => requireAuthMock(e) }))

const calls: string[] = []
vi.mock('$lib/server/coffre-db', () => ({ ensureCoffreSchema: vi.fn(async () => { calls.push('schema') }) }))

const store = { listGifts: vi.fn(), createGift: vi.fn(), patchGift: vi.fn(), softDeleteGift: vi.fn() }
vi.mock('$lib/server/gifts-store', () => ({
	listGifts: (...a: unknown[]) => store.listGifts(...a),
	createGift: (...a: unknown[]) => { calls.push('create'); return store.createGift(...a) },
	patchGift: (...a: unknown[]) => store.patchGift(...a),
	softDeleteGift: (...a: unknown[]) => store.softDeleteGift(...a),
}))

const signedPutUrlMock = vi.fn()
vi.mock('$lib/server/gcs', () => ({ signedPutUrl: (...a: unknown[]) => signedPutUrlMock(...a) }))

import { GET, POST } from './+server'
import { PATCH, DELETE } from './[id]/+server'
import { POST as SIGNPOST } from './sign-upload/+server'
import { resetGiftLimitsForTests } from '$lib/server/gifts-limits'

const setHeaders = vi.fn()
function ev(opts: { body?: unknown; params?: Record<string, string>; rawBody?: string } = {}) {
	const request = { json: async () => { if (opts.rawBody !== undefined) return JSON.parse(opts.rawBody); return opts.body } }
	return { request, params: opts.params ?? {}, setHeaders } as any
}
const gift = (o: Record<string, unknown> = {}) => ({
	id: 1, dateStart: '2026-12-24', title: 'Les tasses', titleKh: null, story: null, storyKh: null,
	giver: 'nous', giverLabel: null, kind: 'cadeau', media: [], ...o,
})
const valid = { dateStart: '2026-12-24', title: 'Les tasses', media: ['cadeaux/2026/12/24/a.jpg'] }

beforeEach(() => {
	calls.length = 0
	Object.values(store).forEach((m) => m.mockReset())
	signedPutUrlMock.mockReset().mockResolvedValue('https://s3.test/put')
	requireAuthMock.mockReset().mockResolvedValue({ id: 5, name: 'Chet' })
	resetGiftLimitsForTests()
})

describe('401', () => {
	it('toutes les routes cadeaux refusent sans session', async () => {
		requireAuthMock.mockRejectedValue({ status: 401 })
		for (const call of [
			() => GET(ev()), () => POST(ev({ body: valid })),
			() => PATCH(ev({ params: { id: '1' }, body: { title: 'x' } })), () => DELETE(ev({ params: { id: '1' } })),
			() => SIGNPOST(ev({ body: { path: 'cadeaux/2026/12/24/a.jpg', contentType: 'image/jpeg' } })),
		]) await expect(call()).rejects.toMatchObject({ status: 401 })
		expect(store.createGift).not.toHaveBeenCalled()
		expect(signedPutUrlMock).not.toHaveBeenCalled()
	})
})

describe('GET /gifts', () => {
	it('liste chronologique en no-store, schéma garanti avant lecture', async () => {
		store.listGifts.mockResolvedValue([gift()])
		const res = await GET(ev())
		expect((await res.json()).gifts).toHaveLength(1)
		expect(setHeaders).toHaveBeenCalledWith({ 'cache-control': 'no-store' })
		expect(calls[0]).toBe('schema')
	})
})

describe('POST /gifts', () => {
	it('201 : crée avec le corps validé', async () => {
		store.createGift.mockResolvedValue(gift({ id: 9 }))
		const res = await POST(ev({ body: valid }))
		expect(res.status).toBe(201)
		expect((await res.json()).gift.id).toBe(9)
		expect(store.createGift).toHaveBeenCalledWith(expect.objectContaining({
			dateStart: '2026-12-24', title: 'Les tasses', giver: 'nous', kind: 'cadeau', media: ['cadeaux/2026/12/24/a.jpg'],
		}))
	})
	it('400 sur corps invalide, JSON cassé, chemins hors cadeaux, sans rien écrire', async () => {
		for (const body of [
			{}, { ...valid, dateStart: '2026-02-31' }, { ...valid, title: '' },
			{ ...valid, media: ['2026/12/24/a.jpg'] }, { ...valid, kind: 'billet' }, { ...valid, giver: 'x' },
			{ ...valid, extra: 1 },
		]) await expect(POST(ev({ body }))).rejects.toMatchObject({ status: 400 })
		const bad = { json: async () => { throw new Error('x') } }
		await expect(POST({ ...ev(), request: bad } as any)).rejects.toMatchObject({ status: 400 })
		expect(store.createGift).not.toHaveBeenCalled()
	})
	it('429 au-delà de 30 créations par heure et par utilisateur, sans consommer sur validation refusée', async () => {
		store.createGift.mockResolvedValue(gift())
		for (let i = 0; i < 40; i++) { try { await POST(ev({ body: { title: '' } })) } catch { /* refus validation */ } }
		for (let i = 0; i < 30; i++) await POST(ev({ body: valid }))
		await expect(POST(ev({ body: valid }))).rejects.toMatchObject({ status: 429 })
		requireAuthMock.mockResolvedValue({ id: 6, name: 'Lys' })
		expect((await POST(ev({ body: valid }))).status).toBe(201)
	})
	it('503 si l\'écriture échoue, et le quota est rendu', async () => {
		store.createGift.mockRejectedValueOnce(new Error('db down'))
		await expect(POST(ev({ body: valid }))).rejects.toMatchObject({ status: 503 })
		store.createGift.mockResolvedValue(gift())
		for (let i = 0; i < 29; i++) await POST(ev({ body: valid }))
		expect((await POST(ev({ body: valid }))).status).toBe(201)
		await expect(POST(ev({ body: valid }))).rejects.toMatchObject({ status: 429 })
	})
})

describe('PATCH /gifts/:id', () => {
	it('400 id invalide, corps invalide ; 404 introuvable ; 200 sinon', async () => {
		await expect(PATCH(ev({ params: { id: 'abc' }, body: { title: 'x' } }))).rejects.toMatchObject({ status: 400 })
		await expect(PATCH(ev({ params: { id: '1' }, body: {} }))).rejects.toMatchObject({ status: 400 })
		store.patchGift.mockResolvedValue(null)
		await expect(PATCH(ev({ params: { id: '1' }, body: { title: 'x' } }))).rejects.toMatchObject({ status: 404 })
		store.patchGift.mockResolvedValue(gift({ title: 'x' }))
		const res = await PATCH(ev({ params: { id: '1' }, body: { title: 'x' } }))
		expect((await res.json()).gift.title).toBe('x')
		expect(store.patchGift).toHaveBeenCalledWith(1, { title: 'x' })
	})
})

describe('DELETE /gifts/:id', () => {
	it('400 id invalide, 404 introuvable, 200 { success } sinon', async () => {
		await expect(DELETE(ev({ params: { id: '0' } }))).rejects.toMatchObject({ status: 400 })
		store.softDeleteGift.mockResolvedValue(false)
		await expect(DELETE(ev({ params: { id: '7' } }))).rejects.toMatchObject({ status: 404 })
		store.softDeleteGift.mockResolvedValue(true)
		expect(await (await DELETE(ev({ params: { id: '7' } }))).json()).toEqual({ success: true })
	})
})

describe('POST /gifts/sign-upload', () => {
	it('signe un PUT pour un chemin cadeaux/ image', async () => {
		const res = await SIGNPOST(ev({ body: { path: 'cadeaux/2026/12/24/uuid.jpg', contentType: 'image/jpeg', size: 1000 } }))
		expect(await res.json()).toEqual({ url: 'https://s3.test/put' })
		expect(signedPutUrlMock).toHaveBeenCalledWith('cadeaux/2026/12/24/uuid.jpg', 'image/jpeg')
	})
	it('400 chemins hors cadeaux/, type non image, taille énorme, JSON cassé', async () => {
		for (const body of [
			{ path: '2026/12/24/uuid.jpg', contentType: 'image/jpeg' },
			{ path: 'chat/2026/12/24/a.json', contentType: 'application/json' },
			{ path: 'cadeaux/2026/12/24/uuid.gif', contentType: 'image/gif' },
			{ path: 'cadeaux/2026/12/24/uuid.jpg', contentType: 'image/jpeg', size: 99_000_000 },
		]) await expect(SIGNPOST(ev({ body }))).rejects.toMatchObject({ status: 400 })
		const bad = { json: async () => { throw new Error('x') } }
		await expect(SIGNPOST({ ...ev(), request: bad } as any)).rejects.toMatchObject({ status: 400 })
		expect(signedPutUrlMock).not.toHaveBeenCalled()
	})
})

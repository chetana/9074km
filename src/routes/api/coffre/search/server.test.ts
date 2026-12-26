// GET /api/coffre/search : auth, validation, filtrage des évènements, limites. Stores mockés (le SQL est testé en .pg).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const requireAuthMock = vi.fn()
vi.mock('$lib/server/auth', () => ({ requireAuth: (e: unknown) => requireAuthMock(e) }))
const schemaMock = vi.fn()
vi.mock('$lib/server/coffre-db', () => ({ ensureCoffreSchema: () => schemaMock() }))
const listEventsMock = vi.fn()
vi.mock('$lib/server/events-store', () => ({ listEvents: (...a: unknown[]) => listEventsMock(...a) }))
const searchMediaMock = vi.fn()
vi.mock('$lib/server/coffre-search-store', () => ({ searchMedia: (...a: unknown[]) => searchMediaMock(...a) }))

import { GET } from './+server'

const setHeaders = vi.fn()
const call = (qs: string) => GET({ url: new URL(`http://t/api/coffre/search?${qs}`), setHeaders } as any)
const dto = (id: number, fr: string, start: string) => ({ id, names: { fr, en: fr, kh: fr }, place: null, dates: { start, end: start } })

beforeEach(() => {
	requireAuthMock.mockReset().mockResolvedValue({ id: 5 })
	schemaMock.mockReset().mockResolvedValue(undefined)
	listEventsMock.mockReset().mockResolvedValue([dto(2, 'Noël à Paris', '2025-12-24'), dto(1, 'Lyon', '2026-10-10'), dto(3, 'Noël encore', '2026-12-24')])
	searchMediaMock.mockReset().mockResolvedValue({ items: [{ path: '2025/12/24/a.jpg', day: '2025-12-24', kind: 'image' }], total: 1 })
})

describe('GET /api/coffre/search', () => {
	it('401 sans session, rien n’est lu', async () => {
		requireAuthMock.mockRejectedValue({ status: 401 })
		await expect(call('q=noel')).rejects.toMatchObject({ status: 401 })
		expect(listEventsMock).not.toHaveBeenCalled()
		expect(searchMediaMock).not.toHaveBeenCalled()
	})

	it('cherche sans accents, trie le plus récent d’abord par défaut, en no-store, sans URL signée', async () => {
		const res = await call('q=noel')
		const body = await res.json()
		expect(body.events.map((e: any) => e.id)).toEqual([3, 2])
		expect(body).toMatchObject({ eventsTotal: 2, mediaTotal: 1, media: [{ path: '2025/12/24/a.jpg', day: '2025-12-24', kind: 'image' }] })
		expect(JSON.stringify(body)).not.toContain('http')
		expect(setHeaders).toHaveBeenCalledWith({ 'cache-control': 'no-store' })
		expect(searchMediaMock).toHaveBeenCalledWith([{ text: 'noel' }], 'all', 'desc', 60)
	})

	it('transmet type, tri et « tout voir » (limite 500)', async () => {
		const body = await (await call('q=noel&kind=video&sort=asc&all=1')).json()
		expect(body.events.map((e: any) => e.id)).toEqual([2, 3])
		expect(searchMediaMock).toHaveBeenCalledWith([{ text: 'noel' }], 'video', 'asc', 500)
	})

	it('plafonne les évènements à 50 et annonce le total', async () => {
		listEventsMock.mockResolvedValue(Array.from({ length: 70 }, (_, i) => dto(i + 1, 'Noël', '2026-12-24')))
		const body = await (await call('q=noel')).json()
		expect(body.events).toHaveLength(50)
		expect(body.eventsTotal).toBe(70)
	})

	it('requête vide : réponse vide sans toucher la base', async () => {
		expect(await (await call('q=%20%20')).json()).toEqual({ events: [], eventsTotal: 0, media: [], mediaTotal: 0 })
		expect(schemaMock).not.toHaveBeenCalled()
		expect(searchMediaMock).not.toHaveBeenCalled()
	})

	it.each(['q=a&kind=pdf', 'q=a&sort=up', `q=${'a'.repeat(81)}`])('400 sur %s', async (qs) => {
		await expect(call(qs)).rejects.toMatchObject({ status: 400 })
	})

	it('503 si la base est indisponible, sans détail interne', async () => {
		searchMediaMock.mockRejectedValue(new Error('password authentication failed'))
		await expect(call('q=noel')).rejects.toMatchObject({ status: 503, body: { message: 'recherche indisponible' } })
	})
})

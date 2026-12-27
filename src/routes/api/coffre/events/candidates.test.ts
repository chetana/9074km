// Suggestion de médias pour un évènement : route (auth, validation, 404). Store mocké ; le SQL est couvert en .pg.test.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const requireAuthMock = vi.fn()
vi.mock('$lib/server/auth', () => ({ requireAuth: (e: unknown) => requireAuthMock(e) }))
vi.mock('$lib/server/coffre-db', () => ({ ensureCoffreSchema: vi.fn(async () => {}) }))
const candidatesMock = vi.fn()
vi.mock('$lib/server/events-store', () => ({ eventCandidates: (...a: unknown[]) => candidatesMock(...a) }))

import { GET } from './[id]/suggestions/+server'

const ev = (id: string) => ({ params: { id }, setHeaders: vi.fn() }) as any
beforeEach(() => { requireAuthMock.mockReset().mockResolvedValue({ id: 5 }); candidatesMock.mockReset() })

describe('GET /events/[id]/suggestions', () => {
	it('401 sans session : rien n\'est lu', async () => {
		requireAuthMock.mockRejectedValue({ status: 401 })
		await expect(GET(ev('2'))).rejects.toMatchObject({ status: 401 })
		expect(candidatesMock).not.toHaveBeenCalled()
	})
	it('400 id invalide, 404 évènement absent', async () => {
		await expect(GET(ev('abc'))).rejects.toMatchObject({ status: 400 })
		candidatesMock.mockResolvedValueOnce(null)
		await expect(GET(ev('9'))).rejects.toMatchObject({ status: 404 })
	})
	it('renvoie les candidats, sans cache', async () => {
		const body = { total: 1, photos: 1, videos: 0, paths: ['2026/12/26/a.jpg'], days: [{ day: '2026-12-26', photos: 1, videos: 0, paths: ['2026/12/26/a.jpg'] }] }
		candidatesMock.mockResolvedValueOnce(body)
		const e = ev('2')
		expect(await (await GET(e)).json()).toEqual(body)
		expect(candidatesMock).toHaveBeenCalledWith(2)
		expect(e.setHeaders).toHaveBeenCalledWith({ 'cache-control': 'no-store' })
	})
})

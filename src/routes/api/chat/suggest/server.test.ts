import { describe, it, expect, vi, beforeEach } from 'vitest'

const requireAuthMock = vi.fn()
vi.mock('$lib/server/auth', () => ({
	requireAuth: (event: unknown) => requireAuthMock(event),
}))

const suggestMock = vi.fn()
vi.mock('$lib/server/ai', () => ({
	suggestTranslation: (...args: unknown[]) => suggestMock(...args),
}))

import { POST } from './+server'

function fakeEvent(body: unknown) {
	return { request: { json: async () => body } } as any
}

beforeEach(() => {
	requireAuthMock.mockReset()
	requireAuthMock.mockResolvedValue({ name: 'Chetana' })
	suggestMock.mockReset()
})

describe('POST /api/chat/suggest — GLM seul, réponse dégradée propre', () => {
	it('suggestion GLM renvoyée avec la langue de l\'auteur (Chet → fr)', async () => {
		suggestMock.mockResolvedValue({ corrected: 'Bonjour', fr: 'Bonjour', en: 'Hello', kh: 'សួស្តី', lang: 'fr', question: 'Tu voulais dire' })
		const res = await POST(fakeEvent({ text: 'Bonjour' }))
		expect(res.status).toBe(200)
		expect(await res.json()).toMatchObject({ corrected: 'Bonjour', kh: 'សួស្តី' })
		expect(suggestMock).toHaveBeenCalledWith('Bonjour', 'fr', undefined)
	})

	it('auteur non-Chet → kh', async () => {
		requireAuthMock.mockResolvedValue({ name: 'Lys' })
		suggestMock.mockResolvedValue({ corrected: 'សួស្តី', fr: 'Bonjour', en: 'Hello', kh: 'សួស្តី', lang: 'kh', question: 'តើអ្នកចង់និយាយថា' })
		await POST(fakeEvent({ text: 'សួស្តី' }))
		expect(suggestMock.mock.calls[0][1]).toBe('kh')
	})

	it('texte trop court (<2) : 400 sans appel GLM', async () => {
		await expect(POST(fakeEvent({ text: 'a' }))).rejects.toMatchObject({ status: 400 })
		expect(suggestMock).not.toHaveBeenCalled()
	})

	it('texte trop long (>2000) : 400 sans appel GLM (garde-fou de coût)', async () => {
		await expect(POST(fakeEvent({ text: 'x'.repeat(2001) }))).rejects.toMatchObject({ status: 400 })
		expect(suggestMock).not.toHaveBeenCalled()
	})

	it('GLM indisponible : 502 propre, pas de crash', async () => {
		suggestMock.mockRejectedValue(new Error('suggestion GLM indisponible'))
		await expect(POST(fakeEvent({ text: 'Bonjour' }))).rejects.toMatchObject({ status: 502 })
	})
})

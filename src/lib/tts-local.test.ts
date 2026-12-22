import { describe, it, expect, vi } from 'vitest'
import { fetchLocalTtsAudio } from './tts-local'

describe('fetchLocalTtsAudio', () => {
	it('POST /api/chat/speak avec credentials et renvoie les octets audio', async () => {
		const bytes = new Uint8Array([82, 73, 70, 70])
		const fetchMock = vi.fn().mockResolvedValue(new Response(bytes, { status: 200, headers: { 'Content-Type': 'audio/wav' } }))
		const buf = await fetchLocalTtsAudio('Bonjour', 'fr', fetchMock as unknown as typeof fetch)
		expect(fetchMock).toHaveBeenCalledWith('/api/chat/speak', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ text: 'Bonjour', lang: 'fr' }),
		})
		expect(new Uint8Array(buf)).toEqual(bytes)
	})

	it('réponse non-2xx ou non audio : erreur propre', async () => {
		const err = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'voice_unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } }))
		await expect(fetchLocalTtsAudio('Bonjour', 'fr', err as unknown as typeof fetch)).rejects.toThrow(/tts local 503/)
		const badType = vi.fn().mockResolvedValue(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
		await expect(fetchLocalTtsAudio('Bonjour', 'fr', badType as unknown as typeof fetch)).rejects.toThrow(/non audio/)
	})
})

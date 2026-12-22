import { describe, it, expect } from 'vitest'
import { GET, POST } from './+server'

describe('/api/chat/transcribe — transcription serveur désactivée (voie navigateur)', () => {
	it('répond 410 Gone JSON explicite en POST et GET, sans auth ni appel GCP', async () => {
		for (const handler of [POST, GET]) {
			const res = await handler({} as Parameters<typeof POST>[0])
			expect(res.status).toBe(410)
			const body = await res.json()
			expect(body.error).toBe('gone')
			expect(body.message).toContain('reconnaissance vocale')
		}
	})
})

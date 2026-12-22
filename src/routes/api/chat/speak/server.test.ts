import { describe, it, expect, vi, beforeEach } from 'vitest'

const requireAuthMock = vi.fn()
vi.mock('$lib/server/auth', () => ({
	requireAuth: (event: unknown) => requireAuthMock(event),
}))
vi.mock('$env/dynamic/private', () => ({ env: {} }))

const synthMock = vi.fn()
vi.mock('$lib/server/tts-local', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/server/tts-local')>()
	return { ...actual, synthesizeLocalSpeech: (...args: unknown[]) => synthMock(...args) }
})

import { GET, POST, _resetTtsRateLimitForTests } from './+server'
import { TtsUnavailableError, TtsBusyError, TtsTimeoutError } from '$lib/server/tts-local'

function fakeEvent(body: unknown, opts: { badJson?: boolean } = {}) {
	return {
		request: { json: async () => { if (opts.badJson) throw new Error('bad'); return body } },
		locals: { dbUser: { id: 1, email: 'c@x.fr', name: 'Chet', picture: '' } },
	} as any
}

function wav(): Buffer {
	const b = Buffer.alloc(300)
	b.write('RIFF', 0, 'ascii')
	b.write('WAVE', 8, 'ascii')
	return b
}

beforeEach(() => {
	requireAuthMock.mockReset()
	requireAuthMock.mockResolvedValue({ id: 1, email: 'c@x.fr', name: 'Chet', picture: '' })
	synthMock.mockReset()
	synthMock.mockResolvedValue(wav())
	_resetTtsRateLimitForTests()
})

describe('POST /api/chat/speak — TTS local Piper FR (zéro GCP)', () => {
	it('français : renvoie un WAV audio/wav avec cache privé et entêtes de sécurité', async () => {
		const res = await POST(fakeEvent({ text: '  Bonjour   ma chérie ', lang: 'fr' }))
		expect(res.status).toBe(200)
		expect(res.headers.get('content-type')).toBe('audio/wav')
		expect(res.headers.get('cache-control')).toBe('private, max-age=3600')
		expect(res.headers.get('x-content-type-options')).toBe('nosniff')
		const bytes = Buffer.from(await res.arrayBuffer())
		expect(bytes.length).toBe(300)
		expect(bytes.toString('ascii', 0, 4)).toBe('RIFF')
		expect(synthMock).toHaveBeenCalledWith('Bonjour ma chérie', 'fr')
	})

	it('khmer / anglais : 415 (voix locale française uniquement, voix système pour les autres)', async () => {
		const kh = await POST(fakeEvent({ text: 'សួស្តីបង', lang: 'kh' }))
		expect(kh.status).toBe(415)
		expect((await kh.json()).error).toBe('unsupported_language')
		expect(synthMock).not.toHaveBeenCalled()
	})

	it('validation : JSON invalide 400, texte trop long 413, anglais 415, vide 400', async () => {
		await expect(POST(fakeEvent(null, { badJson: true }))).rejects.toMatchObject({ status: 400 })
		const tooLong = await POST(fakeEvent({ text: 'a'.repeat(301), lang: 'fr' }))
		expect(tooLong.status).toBe(413)
		expect((await tooLong.json()).error).toBe('text_too_long')
		const en = await POST(fakeEvent({ text: 'Hello', lang: 'en' }))
		expect(en.status).toBe(415)
		const empty = await POST(fakeEvent({ text: '   ', lang: 'fr' }))
		expect(empty.status).toBe(400)
		expect(synthMock).not.toHaveBeenCalled()
	})

	it('auth requise (401 remonté par requireAuth)', async () => {
		requireAuthMock.mockRejectedValue({ status: 401 })
		await expect(POST(fakeEvent({ text: 'Bonjour', lang: 'fr' }))).rejects.toMatchObject({ status: 401 })
		expect(synthMock).not.toHaveBeenCalled()
	})

	it('erreurs locales mappées proprement (503 indispo/occupé, 504 timeout, 502 échec)', async () => {
		synthMock.mockRejectedValueOnce(new TtsUnavailableError('absent'))
		const r1 = await POST(fakeEvent({ text: 'Bonjour', lang: 'fr' }))
		expect(r1.status).toBe(503)
		expect((await r1.json()).error).toBe('voice_unavailable')

		synthMock.mockRejectedValueOnce(new TtsBusyError('busy'))
		const r2 = await POST(fakeEvent({ text: 'Bonjour', lang: 'fr' }))
		expect(r2.status).toBe(503)
		expect(r2.headers.get('retry-after')).toBe('5')
		expect((await r2.json()).error).toBe('voice_busy')

		synthMock.mockRejectedValueOnce(new TtsTimeoutError('slow'))
		const r3 = await POST(fakeEvent({ text: 'Bonjour', lang: 'fr' }))
		expect(r3.status).toBe(504)
		expect((await r3.json()).error).toBe('voice_timeout')

		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		synthMock.mockRejectedValueOnce(new Error('boom'))
		const r4 = await POST(fakeEvent({ text: 'Bonjour', lang: 'fr' }))
		expect(r4.status).toBe(502)
		expect((await r4.json()).error).toBe('voice_failed')
		warn.mockRestore()
	})

	it('plafonne à 30 synthèses/min par utilisateur (429 au 31e, sans nouvel appel)', async () => {
		for (let i = 0; i < 30; i++) {
			const res = await POST(fakeEvent({ text: `Bonjour ${i}`, lang: 'fr' }))
			expect(res.status).toBe(200)
		}
		const res = await POST(fakeEvent({ text: 'Bonjour 31', lang: 'fr' }))
		expect(res.status).toBe(429)
		expect(res.headers.get('retry-after')).toBe('60')
		expect((await res.json()).error).toBe('rate_limited')
		expect(synthMock).toHaveBeenCalledTimes(30)
	})

	it('GET répond 405 (route POST uniquement)', async () => {
		const res = await GET({} as any)
		expect(res.status).toBe(405)
		expect(res.headers.get('allow')).toBe('POST')
	})
})

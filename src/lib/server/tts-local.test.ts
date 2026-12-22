import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'node:events'

const { fakeEnv, spawnMock, children } = vi.hoisted(() => ({
	fakeEnv: {} as Record<string, string | undefined>,
	spawnMock: vi.fn(),
	children: [] as any[],
}))
vi.mock('$env/dynamic/private', () => ({ env: fakeEnv }))
vi.mock('node:child_process', () => ({ spawn: (...args: unknown[]) => spawnMock(...args) }))

import {
	validateTtsInput, isWavBuffer, getTtsConfig, ttsCacheKey,
	synthesizeLocalSpeech, TtsUnavailableError, TtsBusyError, TtsTimeoutError, TtsSynthesisError,
	resetTtsCacheForTests, resetTtsConcurrencyForTests,
	type TtsLocalConfig,
} from './tts-local'

const CFG: TtsLocalConfig = {
	piperBin: '/opt/venv/bin/piper',
	piperVoiceFr: '/opt/voices/fr.onnx',
	threads: '2',
	timeoutMs: 1000,
	maxConcurrent: 2,
}

function wav(minBytes = 200): Buffer {
	const b = Buffer.alloc(Math.max(44 + minBytes, 200))
	b.write('RIFF', 0, 'ascii')
	b.write('WAVE', 8, 'ascii')
	return b
}

function makeChild() {
	const child: any = new EventEmitter()
	child.stdout = new EventEmitter()
	child.stderr = new EventEmitter()
	child.stdin = { end: vi.fn(), on: vi.fn() }
	child.kill = vi.fn()
	children.push(child)
	return child
}

beforeEach(() => {
	for (const k of Object.keys(fakeEnv)) delete fakeEnv[k]
	spawnMock.mockReset()
	children.length = 0
	resetTtsCacheForTests()
	resetTtsConcurrencyForTests()
})

describe('validateTtsInput', () => {
	it('accepte et normalise un texte français', () => {
		expect(validateTtsInput({ text: '  Bonjour   ma chérie  ', lang: 'fr' })).toEqual({ ok: true, text: 'Bonjour ma chérie', lang: 'fr' })
	})
	it('rejette corps, langue, texte invalides et langues non supportées (en/kh)', () => {
		expect(validateTtsInput(null)).toMatchObject({ ok: false, status: 400, error: 'invalid_request' })
		expect(validateTtsInput([])).toMatchObject({ ok: false, status: 400, error: 'invalid_request' })
		expect(validateTtsInput({ text: 'x', lang: 'de' })).toMatchObject({ ok: false, status: 400, error: 'invalid_language' })
		expect(validateTtsInput({ text: 'Hello', lang: 'en' })).toMatchObject({ ok: false, status: 415, error: 'unsupported_language' })
		expect(validateTtsInput({ text: 'សួស្តីបង', lang: 'kh' })).toMatchObject({ ok: false, status: 415, error: 'unsupported_language' })
		expect(validateTtsInput({ text: 42, lang: 'fr' })).toMatchObject({ ok: false, status: 400, error: 'invalid_text' })
		expect(validateTtsInput({ text: '   ', lang: 'fr' })).toMatchObject({ ok: false, status: 400, error: 'empty_text' })
		expect(validateTtsInput({ text: 'a\u0000b', lang: 'fr' })).toMatchObject({ ok: false, status: 400, error: 'invalid_text' })
	})
	it('plafonne la longueur à 300 caractères (413)', () => {
		expect(validateTtsInput({ text: 'a'.repeat(300), lang: 'fr' }).ok).toBe(true)
		expect(validateTtsInput({ text: 'a'.repeat(301), lang: 'fr' })).toMatchObject({ ok: false, status: 413, error: 'text_too_long' })
	})
})

describe('isWavBuffer / config / cache key', () => {
	it('reconnaît un WAV RIFF/WAVE non vide et rejette le reste', () => {
		expect(isWavBuffer(wav())).toBe(true)
		expect(isWavBuffer(Buffer.from('RIFF....WAVE'))).toBe(false)
		expect(isWavBuffer(Buffer.from('not audio'))).toBe(false)
	})
	it('config par défaut dans /opt/lys-tts, surchargée par env', () => {
		expect(getTtsConfig()).toMatchObject({
			piperBin: '/opt/lys-tts/venv/bin/piper',
			piperVoiceFr: '/opt/lys-tts/voices/fr_FR-siwis-medium.onnx',
			threads: '2',
			timeoutMs: 15000,
			maxConcurrent: 2,
		})
		Object.assign(fakeEnv, { PIPER_BIN: '/x/p', TTS_THREADS: '1', TTS_TIMEOUT_MS: '4000', TTS_MAX_CONCURRENT: '9' })
		expect(getTtsConfig()).toMatchObject({ piperBin: '/x/p', threads: '1', timeoutMs: 4000, maxConcurrent: 3 })
	})
	it('clé de cache distincte par texte', () => {
		expect(ttsCacheKey('Bonjour', 'fr')).not.toBe(ttsCacheKey('Salut', 'fr'))
		expect(ttsCacheKey('Bonjour', 'fr')).toBe(ttsCacheKey('Bonjour', 'fr'))
	})
})

describe('synthesizeLocalSpeech — Piper FR', () => {
	it('lance piper via stdin/stdout, renvoie le WAV et met en cache (pas de 2e process)', async () => {
		spawnMock.mockImplementation(() => makeChild())
		const first = synthesizeLocalSpeech('Bonjour ma chérie', 'fr', CFG)
		await vi.waitFor(() => expect(spawnMock).toHaveBeenCalledTimes(1))
		const child = children[0]
		expect(spawnMock.mock.calls[0][0]).toBe('/opt/venv/bin/piper')
		expect(spawnMock.mock.calls[0][1]).toEqual(['-m', '/opt/voices/fr.onnx', '-f', '-'])
		expect(spawnMock.mock.calls[0][2]).toMatchObject({ env: { OMP_NUM_THREADS: '2', TTS_THREADS: '2' } })
		expect(child.stdin.end).toHaveBeenCalledWith('Bonjour ma chérie\n')
		const audio = wav()
		child.stdout.emit('data', audio)
		child.emit('close', 0)
		expect(await first).toEqual(audio)

		const second = await synthesizeLocalSpeech('Bonjour ma chérie', 'fr', CFG)
		expect(second).toEqual(audio)
		expect(spawnMock).toHaveBeenCalledTimes(1) // cache-hit
	})

	it('binaire absent → TtsUnavailableError', async () => {
		spawnMock.mockImplementation(() => {
			const c = makeChild()
			queueMicrotask(() => {
				const err: NodeJS.ErrnoException = new Error('spawn ENOENT')
				err.code = 'ENOENT'
				c.emit('error', err)
			})
			return c
		})
		await expect(synthesizeLocalSpeech('Bonjour', 'fr', CFG)).rejects.toBeInstanceOf(TtsUnavailableError)
	})

	it('code de sortie non nul ou sortie non WAV → TtsSynthesisError', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		spawnMock.mockImplementation(() => makeChild())
		const p1 = synthesizeLocalSpeech('Un', 'fr', CFG)
		await vi.waitFor(() => expect(children.length).toBe(1))
		children[0].stderr.emit('data', Buffer.from('boom'))
		children[0].emit('close', 1)
		await expect(p1).rejects.toBeInstanceOf(TtsSynthesisError)

		const p2 = synthesizeLocalSpeech('Deux', 'fr', CFG)
		await vi.waitFor(() => expect(children.length).toBe(2))
		children[1].stdout.emit('data', Buffer.from('pas un wav'))
		children[1].emit('close', 0)
		await expect(p2).rejects.toBeInstanceOf(TtsSynthesisError)
		warn.mockRestore()
	})

	it('timeout → kill + TtsTimeoutError', async () => {
		spawnMock.mockImplementation(() => makeChild())
		const p = synthesizeLocalSpeech('Lent', 'fr', { ...CFG, timeoutMs: 10 })
		await expect(p).rejects.toBeInstanceOf(TtsTimeoutError)
		expect(children[0].kill).toHaveBeenCalledWith('SIGKILL')
	})

	it('plafonne la concurrence et refuse au-delà de la file (TtsBusyError)', async () => {
		spawnMock.mockImplementation(() => makeChild())
		const c1 = synthesizeLocalSpeech('Un', 'fr', { ...CFG, maxConcurrent: 1, timeoutMs: 5000 })
		await vi.waitFor(() => expect(spawnMock).toHaveBeenCalledTimes(1))
		const c2 = synthesizeLocalSpeech('Deux', 'fr', { ...CFG, maxConcurrent: 1, timeoutMs: 5000 })
		await Promise.resolve()
		expect(spawnMock).toHaveBeenCalledTimes(1) // 2e en attente
		children[0].stdout.emit('data', wav())
		children[0].emit('close', 0)
		await c1
		await vi.waitFor(() => expect(spawnMock).toHaveBeenCalledTimes(2))
		children[1].stdout.emit('data', wav())
		children[1].emit('close', 0)
		expect(isWavBuffer(await c2)).toBe(true)

		// file pleine : 2 en cours + 8 en attente = 11e refusée immédiatement
		resetTtsCacheForTests(); resetTtsConcurrencyForTests(); children.length = 0
		spawnMock.mockClear()
		const running: Promise<Buffer>[] = []
		const cfgBusy = { ...CFG, maxConcurrent: 1, timeoutMs: 5000 }
		running.push(synthesizeLocalSpeech('a0', 'fr', cfgBusy))
		await vi.waitFor(() => expect(spawnMock).toHaveBeenCalledTimes(1))
		for (let i = 1; i <= 8; i++) running.push(synthesizeLocalSpeech(`a${i}`, 'fr', cfgBusy))
		await expect(synthesizeLocalSpeech('overflow', 'fr', cfgBusy)).rejects.toBeInstanceOf(TtsBusyError)
		// libère les process un par un
		for (let i = 0; i < 9; i++) {
			await vi.waitFor(() => expect(children.length).toBeGreaterThan(i))
			children[i].stdout.emit('data', wav())
			children[i].emit('close', 0)
		}
		await Promise.all(running)
	})
})

// Synthèse vocale locale du serveur (zéro GCP/Gemini, zéro réseau) :
// français uniquement : Piper (voix fr_FR-siwis-medium) via le CLI piper-tts (venv /opt/lys-tts).
// Le khmer desktop n'est pas activé en prod (test MMS khmer : 8,2 s de latence sur chetbox,
// qualité non validée par un locuteur — voir docs/tts-local.md) ; les voix système Android
// restent la référence pour le khmer. Le texte entre par stdin, le WAV sort par stdout. Un cache
// LRU mémoire évite de resynthétiser les phrases fréquentes (sans S3). La concurrence est
// plafonnée pour protéger la RAM de chetbox.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { env } from '$env/dynamic/private'

export const TTS_MAX_CHARS = 300
export type LocalTtsLang = 'fr'
export const LOCAL_TTS_LANGS: readonly LocalTtsLang[] = ['fr']

export interface TtsLocalConfig {
	piperBin: string
	piperVoiceFr: string
	threads: string
	timeoutMs: number
	maxConcurrent: number
}

export function getTtsConfig(): TtsLocalConfig {
	const num = (v: string | undefined, d: number) => {
		const n = Number(v)
		return Number.isFinite(n) && n > 0 ? n : d
	}
	return {
		piperBin: env.PIPER_BIN || '/opt/lys-tts/venv/bin/piper',
		piperVoiceFr: env.PIPER_VOICE_FR || '/opt/lys-tts/voices/fr_FR-siwis-medium.onnx',
		threads: env.TTS_THREADS || '2',
		timeoutMs: num(env.TTS_TIMEOUT_MS, 15_000),
		maxConcurrent: Math.min(3, Math.floor(num(env.TTS_MAX_CONCURRENT, 2))),
	}
}

export type TtsValidation =
	| { ok: true; text: string; lang: LocalTtsLang }
	| { ok: false; status: 400 | 413 | 415; error: string; message: string }

/** Valide et normalise le corps `{ text, lang }` de la route TTS locale. */
export function validateTtsInput(body: unknown): TtsValidation {
	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		return { ok: false, status: 400, error: 'invalid_request', message: 'Corps JSON { text, lang } requis.' }
	}
	const { text, lang } = body as { text?: unknown; lang?: unknown }
	if (typeof lang !== 'string' || !['fr', 'en', 'kh'].includes(lang)) {
		return { ok: false, status: 400, error: 'invalid_language', message: 'Langue invalide (fr, en ou kh).' }
	}
	if (lang !== 'fr') {
		return { ok: false, status: 415, error: 'unsupported_language', message: 'Voix locale indisponible pour cette langue.' }
	}
	if (typeof text !== 'string') {
		return { ok: false, status: 400, error: 'invalid_text', message: 'Texte requis.' }
	}
	const normalized = text.normalize('NFC').replace(/\s+/g, ' ').trim()
	if (!normalized) {
		return { ok: false, status: 400, error: 'empty_text', message: 'Texte vide.' }
	}
	if (/[\u0000-\u001f\u007f]/.test(normalized)) {
		return { ok: false, status: 400, error: 'invalid_text', message: 'Caractères de contrôle interdits.' }
	}
	if (Array.from(normalized).length > TTS_MAX_CHARS) {
		return { ok: false, status: 413, error: 'text_too_long', message: `Texte limité à ${TTS_MAX_CHARS} caractères.` }
	}
	return { ok: true, text: normalized, lang: 'fr' }
}

// ── Cache LRU mémoire (pas de S3/GCP) ───────────────────────────────────────
const MAX_CACHE_ENTRIES = 32
const MAX_CACHE_BYTES = 8 * 1024 * 1024
const MAX_SINGLE_CACHE_BYTES = 2 * 1024 * 1024
const wavCache = new Map<string, Buffer>()
let cacheBytes = 0

export function ttsCacheKey(text: string, lang: LocalTtsLang): string {
	return createHash('sha256').update(`${lang}\n${text}`).digest('hex')
}

function getCachedWav(key: string): Buffer | null {
	const hit = wavCache.get(key)
	if (!hit) return null
	// LRU : remet l'entrée en tête (dernier utilisé).
	wavCache.delete(key)
	wavCache.set(key, hit)
	return hit
}

function putCachedWav(key: string, wav: Buffer): void {
	if (wav.length > MAX_SINGLE_CACHE_BYTES) return
	const existing = wavCache.get(key)
	if (existing) {
		cacheBytes -= existing.length
		wavCache.delete(key)
	}
	wavCache.set(key, wav)
	cacheBytes += wav.length
	while (wavCache.size > MAX_CACHE_ENTRIES || cacheBytes > MAX_CACHE_BYTES) {
		const oldest = wavCache.keys().next().value as string | undefined
		if (!oldest) break
		const dropped = wavCache.get(oldest)
		wavCache.delete(oldest)
		cacheBytes -= dropped?.length ?? 0
	}
}

export function resetTtsCacheForTests(): void {
	wavCache.clear()
	cacheBytes = 0
}

// ── Erreurs typées (mappées proprement par la route) ────────────────────────
export class TtsUnavailableError extends Error {}
export class TtsBusyError extends Error {}
export class TtsTimeoutError extends Error {}
export class TtsSynthesisError extends Error {}

// ── Plafond de concurrence (RAM chetbox : ~200 Mo par process Piper) ───────
let active = 0
const waiters: Array<() => void> = []
const MAX_QUEUE = 8

function acquireSlot(maxConcurrent: number): Promise<() => void> | null {
	const makeRelease = () => {
		let released = false
		return () => {
			if (released) return
			released = true
			active = Math.max(0, active - 1)
			const next = waiters.shift()
			if (next) next()
		}
	}
	if (active < maxConcurrent) {
		active++
		return Promise.resolve(makeRelease())
	}
	if (waiters.length >= MAX_QUEUE) return null
	return new Promise((resolve) => {
		waiters.push(() => {
			active++
			resolve(makeRelease())
		})
	})
}

export function resetTtsConcurrencyForTests(): void {
	active = 0
	waiters.length = 0
}

// ── Exécution d'un process local ────────────────────────────────────────────
const MAX_OUTPUT_BYTES = 6 * 1024 * 1024
const MIN_WAV_BYTES = 44 + 100

export function isWavBuffer(buf: Buffer): boolean {
	return buf.length >= MIN_WAV_BYTES
		&& buf.toString('ascii', 0, 4) === 'RIFF'
		&& buf.toString('ascii', 8, 12) === 'WAVE'
}

interface ProcessJob {
	cmd: string
	args: string[]
	input: string
	timeoutMs: number
	threads: string
}

function runProcess(job: ProcessJob): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		let settled = false
		let stderr = ''
		const chunks: Buffer[] = []
		let total = 0
		const child = spawn(job.cmd, job.args, {
			stdio: ['pipe', 'pipe', 'pipe'],
			env: { ...process.env, OMP_NUM_THREADS: job.threads, TTS_THREADS: job.threads },
		})
		const finish = (err: Error | null, out?: Buffer) => {
			if (settled) return
			settled = true
			clearTimeout(timer)
			if (err) reject(err)
			else resolve(out ?? Buffer.alloc(0))
		}
		const timer = setTimeout(() => {
			try { child.kill('SIGKILL') } catch { /* ignore */ }
			finish(new TtsTimeoutError(`synthèse locale trop lente (> ${job.timeoutMs} ms)`))
		}, job.timeoutMs)
		child.on('error', (e: NodeJS.ErrnoException) => {
			if (e.code === 'ENOENT') finish(new TtsUnavailableError('moteur TTS local absent'))
			else finish(new TtsSynthesisError(`moteur TTS local en erreur: ${e.message}`))
		})
		child.stdout.on('data', (d: Buffer) => {
			total += d.length
			if (total > MAX_OUTPUT_BYTES) {
				try { child.kill('SIGKILL') } catch { /* ignore */ }
				finish(new TtsSynthesisError('sortie audio trop volumineuse'))
				return
			}
			chunks.push(d)
		})
		child.stderr.on('data', (d: Buffer) => {
			stderr = (stderr + d.toString()).slice(-800)
		})
		// EPIPE si le process meurt avant d'avoir lu stdin : l'erreur réelle arrive via close/error.
		child.stdin.on('error', () => { /* ignore */ })
		child.on('close', (code) => {
			if (settled) return
			if (code !== 0) {
				finish(new TtsSynthesisError(`synthèse locale échouée (code ${code}): ${stderr.trim().slice(0, 200)}`))
				return
			}
			const out = Buffer.concat(chunks)
			if (!isWavBuffer(out)) {
				finish(new TtsSynthesisError('sortie audio locale invalide (WAV absent)'))
				return
			}
			finish(null, out)
		})
		try {
			child.stdin.end(job.input)
		} catch {
			try { child.kill('SIGKILL') } catch { /* ignore */ }
			finish(new TtsSynthesisError('écriture stdin impossible'))
		}
	})
}

/**
 * Synthétise `text` en français en WAV local (Piper).
 * Cache LRU mémoire + plafond de concurrence. Aucun appel réseau.
 */
export async function synthesizeLocalSpeech(
	text: string, lang: LocalTtsLang, config: TtsLocalConfig = getTtsConfig()
): Promise<Buffer> {
	const key = ttsCacheKey(text, lang)
	const cached = getCachedWav(key)
	if (cached) return cached

	const release = acquireSlot(config.maxConcurrent)
	if (!release) throw new TtsBusyError('trop de synthèses simultanées')
	const slot = await release
	try {
		// Re-vérifie le cache après l'attente dans la file.
		const afterWait = getCachedWav(key)
		if (afterWait) return afterWait
		const job: ProcessJob = {
			cmd: config.piperBin,
			args: ['-m', config.piperVoiceFr, '-f', '-'],
			input: `${text}\n`,
			timeoutMs: config.timeoutMs,
			threads: config.threads,
		}
		const wav = await runProcess(job)
		putCachedWav(key, wav)
		return wav
	} finally {
		slot()
	}
}

import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { rateLimitDecision } from '$lib/server/rate-limit'
import {
	validateTtsInput, synthesizeLocalSpeech,
	TtsUnavailableError, TtsBusyError, TtsTimeoutError,
} from '$lib/server/tts-local'

// Voix de repli LOCALE (Piper pour le français) : aucun GCP/Gemini,
// aucun service tiers, le texte ne sort pas de la machine. La voix système du navigateur reste
// prioritaire côté client ; cette route n'est appelée que sur les appareils sans voix adaptée.
const TTS_RL_WINDOW_MS = 60_000
const TTS_RL_MAX = 30
const rlHits = new Map<string, number[]>()

export function _resetTtsRateLimitForTests() {
	rlHits.clear()
}

export const POST: RequestHandler = async (event) => {
	const user = await requireAuth(event)

	// Le rate-limit IP global (hooks.server.ts) couvre les visiteurs anonymes ; ici on plafonne
	// aussi par utilisateur connecté pour protéger le CPU de chetbox (synthèse locale ~1-2 s).
	const now = Date.now()
	const key = `u:${user.id}`
	const { limited, hits } = rateLimitDecision(rlHits.get(key) ?? [], now, TTS_RL_WINDOW_MS, TTS_RL_MAX)
	rlHits.set(key, hits)
	if (limited) {
		return json(
			{ error: 'rate_limited', message: 'Trop de demandes de voix, réessayez dans une minute.' },
			{ status: 429, headers: { 'Retry-After': '60' } }
		)
	}
	if (rlHits.size > 500) {
		for (const [k, v] of rlHits) if (!v.some((t) => now - t < TTS_RL_WINDOW_MS)) rlHits.delete(k)
	}

	let body: unknown
	try {
		body = await event.request.json()
	} catch {
		throw error(400, 'Corps JSON invalide')
	}
	const input = validateTtsInput(body)
	if (!input.ok) {
		return json({ error: input.error, message: input.message }, { status: input.status })
	}

	try {
		const wav = await synthesizeLocalSpeech(input.text, input.lang)
		return new Response(new Uint8Array(wav), {
			status: 200,
			headers: {
				'Content-Type': 'audio/wav',
				'Content-Length': String(wav.length),
				'Cache-Control': 'private, max-age=3600',
				'X-Content-Type-Options': 'nosniff',
			},
		})
	} catch (e) {
		if (e instanceof TtsUnavailableError) {
			return json({ error: 'voice_unavailable', message: 'Voix locale indisponible.' }, { status: 503 })
		}
		if (e instanceof TtsBusyError) {
			return json(
				{ error: 'voice_busy', message: 'Synthèse vocale occupée, réessayez.' },
				{ status: 503, headers: { 'Retry-After': '5' } }
			)
		}
		if (e instanceof TtsTimeoutError) {
			return json({ error: 'voice_timeout', message: 'Synthèse vocale trop lente.' }, { status: 504 })
		}
		console.warn(`[tts] synthèse locale échouée: ${(e as Error)?.message ?? e}`)
		return json({ error: 'voice_failed', message: 'Synthèse vocale impossible.' }, { status: 502 })
	}
}

export const GET: RequestHandler = async () =>
	json(
		{ error: 'method_not_allowed', message: 'Utiliser POST { text, lang }.' },
		{ status: 405, headers: { Allow: 'POST' } }
	)

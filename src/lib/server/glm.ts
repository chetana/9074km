import { env } from '$env/dynamic/private'

/**
 * Adaptateur ClinePass (via l'API Cline) — moteur principal des traductions du couple.
 *
 * Pourquoi : l'abonnement ClinePass ($9.99/mois) inclut les MÊMES modèles que
 * l'abonnement OpenCode Go (glm-5.3-flash, kimi-k3…) avec un quota 2-5x. On l'utilise
 * en premier, OpenCode Go prend le relais sur échec. C'est le SEUL moteur IA de l'app
 * (plus aucun Gemini/Vertex/GCP depuis l'item 423).
 * Endpoint OpenAI-compatible documenté (docs.cline.bot/api) :
 *   POST https://api.cline.bot/api/v1/chat/completions   (Authorization: Bearer CLINE_API_KEY)
 * Modèle : slug complet `cline-pass/glm-5.3-flash`. stream:false obligatoire ici.
 * Activation : CLINE_ENABLED=1 + CLINE_API_KEY sur la box (env/lys.env).
 */

const CLINE_URL = 'https://api.cline.bot/api/v1/chat/completions'
const CLINE_PREFIX = 'cline-pass/'
const CLINE_CEILING = 8192

export function clineEnabled(): boolean {
	return env.CLINE_ENABLED === '1' && !!env.CLINE_API_KEY
}

/** Appel ClinePass brut, même contrat que chatGo (relance sur sortie tronquée). */
export async function chatCline(system: string, user: string, maxTokens = 300, model = 'glm-5.3-flash'): Promise<string> {
	if (!env.CLINE_API_KEY) throw new Error('CLINE_API_KEY manquant')

	let budget = Math.min(CLINE_CEILING, Math.max(4096, maxTokens))
	let lastError: Error | null = null
	for (let attempt = 0; attempt < 3; attempt++) {
		const res = await fetch(CLINE_URL, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.CLINE_API_KEY}`,
				'Content-Type': 'application/json',
				'X-Title': 'lys.chetana.fr',
			},
			body: JSON.stringify({
				model: `${CLINE_PREFIX}${model}`,
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: user },
				],
				temperature: 0.2,
				max_tokens: budget,
				stream: false,
				// glm-5.3-flash raisonne par défaut (~700 tokens cachés → 6-7 s) ; low divise
				// la latence par ~5 sans dégrader le khmer (bench 02/10/2026 : 1,3 s, 11 tokens).
				reasoning_effort: 'low',
			}),
		})
		const data = await res.json() as any
		if (!res.ok) {
			console.warn(`[cline] échec ${res.status}: ${data?.error?.message ?? data?.message ?? 'inconnu'}`)
			lastError = new Error(`Cline ${res.status}: ${data?.error?.message ?? data?.message ?? 'inconnu'}`)
			break
		}
		// L'API Cline encapsule la réponse : { data: { choices: [...] } } (≠ format OpenAI brut)
		const choice = data?.choices?.[0] ?? data?.data?.choices?.[0]
		if (choice?.finish_reason === 'length' && budget < CLINE_CEILING) {
			const bumped = Math.min(CLINE_CEILING, Math.max(budget * 2, 2048))
			console.warn(`[cline] sortie tronquée (budget ${budget}) → relance à ${bumped}`)
			budget = bumped
			continue
		}
		const raw: string = choice?.message?.content ?? '{}'
		return raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
	}
	throw lastError ?? new Error('ClinePass a échoué')
}

// Cache du prompt (item 61, chantier 3 — 02/12/2026) : décision « pas d'action ». L'endpoint Go
// (chat/completions OpenAI-compatible) n'expose AUCUN contrôle de cache côté client ; le prompt
// caching est géré en amont (transparent, visible seulement dans usage.prompt_tokens_details
// .cached_tokens ou prompt_cache_hit_tokens selon le modèle) et connu instable via ce gateway
// (issues opencode #33998/#63935 : cached_tokens retombe à ~500 malgré un prefix stable). La
// seule chose qui compte côté appelant — un prefix byte-identique d'un appel à l'autre — est
// déjà garanti : system = buildTranslateSystem (déterministe, testé dans khmer-guards.test.ts),
// le message vit dans le user. ClinePass pareil (pas de champ cache exposé).

const GO_URL = 'https://opencode.ai/zen/go/v1/chat/completions'
const GLM_MODEL = 'glm-5.3-flash'
const MAX_OUTPUT_CEILING = 8192

// Directives d'adaptation GLM : déplacées dans khmer-guards.ts (module pur) le 24/09/2026 pour que
// scripts/eval-translate.mjs teste enfin le prompt EXACT de prod — il envoyait le prompt sans elles.
export { GLM_ADAPT } from './khmer-guards'

// GLM_ENABLED reste l'interrupteur général ; il suffit d'UN des deux abonnements (ClinePass ou
// OpenCode Go) — l'abonnement OpenCode Go a été désactivé le 07/10/2026, ClinePass tourne seul.
export function glmEnabled(): boolean {
	return env.GLM_ENABLED === '1' && (clineEnabled() || !!env.OPENCODE_API_KEY)
}

// Modèle de SECOURS (ClinePass, sinon Go), essayé avant d'abandonner proprement. Choisi au
// banc du 01/10/2026 (scripts/bench-go-models.mjs, 31 cas réels, prompt de prod) : kimi-k3 31/31
// sans escalade, 9 s ; mimo-v2.6-flash 31/31 mais 15 s ; qwen3.8-flash 21/31, deepseek-v4.1-flash
// 26/31 ; minimax-m3 et gpt-6-luna incompatibles avec ce format. GO_FALLBACK_MODEL=0 désactive.
const DEFAULT_GO_FALLBACK = 'kimi-k3'
export function goFallbackModel(): string | null {
	const m = env.GO_FALLBACK_MODEL ?? DEFAULT_GO_FALLBACK
	return glmEnabled() && m && m !== '0' && m !== GLM_MODEL ? m : null
}

/** Appel brut Go avec relance sur MAX_TOKENS.
 * ClinePass est essayé en premier sur le modèle par défaut (même glm-5.3-flash, quota
 * d'abonnement ClinePass) — sur échec, OpenCode Go prend le relais sans rien changer
 * pour l'appelant (qui relance alors le modèle de secours, jamais GCP). */
export async function chatGo(
	system: string,
	user: string,
	maxTokens = 300,
	model: string = GLM_MODEL
): Promise<string> {
	let clineError: Error | null = null
	if (clineEnabled()) {
		try {
			return await chatCline(system, user, maxTokens, model)
		} catch (e) {
			clineError = e as Error
			console.warn(`[glm] ClinePass KO (${clineError.message})${env.OPENCODE_API_KEY ? ' → OpenCode Go' : ''}`)
		}
	}
	if (!env.OPENCODE_API_KEY) throw clineError ?? new Error('OPENCODE_API_KEY manquant')

	let budget = Math.min(MAX_OUTPUT_CEILING, Math.max(4096, maxTokens))
	// Budget plancher 4096 : les traductions JSON {fr,en,kh,lang} + tokens de raisonnement
	// dépassent régulièrement 1024 → à 1024 chaque appel tronquait et re-quotait (2x latence).
	// reasoning_effort=low : glm-5.3-flash raisonne par défaut (~300 tokens cachés) → low divise
	// la latence sans dégrader le khmer (validé protocole 10/10 — le registre tactique survivra).
	let lastError: Error | null = null
	for (let attempt = 0; attempt < 3; attempt++) {
		const res = await fetch(GO_URL, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.OPENCODE_API_KEY}`,
				'Content-Type': 'application/json',
				'x-opencode-session': model === GLM_MODEL ? 'lys-couple-translate' : `lys-couple-translate-${model}`,
			},
			body: JSON.stringify({
				model,
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: user },
				],
				temperature: 0.2,
				max_tokens: budget,
				reasoning_effort: 'low',
			}),
		})
		const data = await res.json() as any
		if (!res.ok) {
			// Quota saturé / indispo → l'erreur remonte, le modèle de secours Go prend le relais
			console.warn(`[glm] échec ${res.status}: ${data?.error?.message ?? 'inconnu'}`)
			lastError = new Error(`GLM ${res.status}: ${data?.error?.message ?? 'inconnu'}`)
			break
		}
		const choice = data?.choices?.[0]
		if (choice?.finish_reason === 'length' && budget < MAX_OUTPUT_CEILING) {
			const bumped = Math.min(MAX_OUTPUT_CEILING, Math.max(budget * 2, 2048))
			console.warn(`[glm] sortie tronquée (budget ${budget}) → relance à ${bumped}`)
			budget = bumped
			continue
		}
		const raw: string = choice?.message?.content ?? '{}'
		return raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
	}
	throw lastError ?? new Error('GLM a échoué')
}

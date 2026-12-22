/**
 * Synthèse vocale côté appareil via Web Speech API (`speechSynthesis`).
 * Aucun réseau, aucun compte GCP : le navigateur utilise les voix système installées
 * (Google TTS / voix Android pour le khmer, voix française pour Lys, etc.).
 */

export type SpeechLang = 'fr' | 'en' | 'kh'

export type SpeechStatus = 'idle' | 'speaking' | 'error' | 'unavailable' | 'unsupported'

export interface VoiceLike {
	name: string
	lang: string
	localService?: boolean
	default?: boolean
}

export interface UtteranceLike {
	text: string
	lang: string
	voice: VoiceLike | null
	rate: number
	onstart: (() => void) | null
	onend: (() => void) | null
	onerror: ((e: unknown) => void) | null
}

export interface SynthLike {
	getVoices(): VoiceLike[]
	speak(u: UtteranceLike): void
	cancel(): void
	addEventListener?: (type: string, cb: () => void) => void
	removeEventListener?: (type: string, cb: () => void) => void
}

export interface SpeechStateEvent {
	status: SpeechStatus
	lang?: SpeechLang
	message?: string
}

export interface SpeechPlayerOptions {
	onState?: (event: SpeechStateEvent) => void
	/** Max de caractères par segment (les moteurs mobiles coupent les longs énoncés). */
	maxSegmentLength?: number
	/** Délai max d'attente de `voiceschanged` quand `getVoices()` est encore vide. */
	voicesTimeoutMs?: number
}

const LANG_TAGS: Record<SpeechLang, string> = {
	fr: 'fr-FR',
	en: 'en-US',
	kh: 'km-KH',
}

const LANG_PREFIXES: Record<SpeechLang, string> = {
	fr: 'fr',
	en: 'en',
	kh: 'km',
}

/** Tag BCP-47 à poser sur l'énoncé pour chaque langue de l'app. */
export function speechLangTag(lang: SpeechLang): string {
	return LANG_TAGS[lang]
}

/** Débit légèrement ralenti pour le khmer (moins de coupures sur les moteurs Android). */
export function speechRate(lang: SpeechLang): number {
	return lang === 'kh' ? 0.92 : 1
}

/** Message discret, dans la langue de l'interface, quand aucune voix système n'existe. */
export function unavailableMessage(lang: SpeechLang, uiLang: 'fr' | 'kh'): string {
	if (lang === 'kh') {
		return uiLang === 'kh'
			? '🔇 គ្មានសម្លេងខ្មែរនៅលើឧបករណ៍នេះ'
			: '🔇 Voix khmer indisponible sur cet appareil'
	}
	if (lang === 'fr') {
		return uiLang === 'kh'
			? '🔇 គ្មានសម្លេងបារាំងនៅលើឧបករណ៍នេះ'
			: '🔇 Voix française indisponible sur cet appareil'
	}
	return uiLang === 'kh'
		? '🔇 គ្មានសម្លេងអង់គ្លេសនៅលើឧបករណ៍នេះ'
		: '🔇 Voix anglaise indisponible sur cet appareil'
}

function primarySubtag(lang: string): string {
	return (lang ?? '').toLowerCase().replace('_', '-').split('-')[0]
}

function exactTag(lang: string): string {
	return (lang ?? '').toLowerCase().replace('_', '-')
}

/**
 * Choisit la meilleure voix système pour une langue. Ne retourne JAMAIS une voix d'une autre
 * langue (pas de khmer lu avec une voix française) : null = voix indisponible sur l'appareil.
 */
export function pickVoice(voices: readonly VoiceLike[], lang: SpeechLang): VoiceLike | null {
	const prefix = LANG_PREFIXES[lang]
	const target = LANG_TAGS[lang].toLowerCase()
	const candidates = (voices ?? []).filter((v) => primarySubtag(v.lang) === prefix)
	if (!candidates.length) return null
	const score = (v: VoiceLike) => {
		let s = 0
		if (exactTag(v.lang) === target) s += 4
		if (v.localService) s += 2
		if (v.default) s += 1
		return s
	}
	return candidates.reduce((best, v) => (score(v) > score(best) ? v : best), candidates[0])
}

function splitLongPiece(piece: string, maxLen: number): string[] {
	const out: string[] = []
	let rest = piece
	while (rest.length > maxLen) {
		// Coupe d'abord sur un espace proche de la limite ; le khmer n'a pas d'espaces entre mots,
		// donc coupe par point de code (Array.from) pour ne pas casser une paire de substitution.
		let cut = rest.lastIndexOf(' ', maxLen)
		if (cut < Math.floor(maxLen * 0.4)) cut = -1
		if (cut > 0) {
			out.push(rest.slice(0, cut).trim())
			rest = rest.slice(cut + 1).trim()
		} else {
			const chars = Array.from(rest)
			out.push(chars.slice(0, maxLen).join('').trim())
			rest = chars.slice(maxLen).join('').trim()
		}
	}
	if (rest) out.push(rest)
	return out
}

/**
 * Découpe un texte en segments courts (phrases), dans l'ordre, pour un enchaînement fiable
 * sur les moteurs mobiles. Gère la ponctuation française et khmère (`។`, `៕`) ainsi que les
 * retours à la ligne. Les segments concaténés à l'espace retrouvent le texte normalisé.
 */
export function splitIntoSpeechSegments(text: string, maxLen = 180): string[] {
	const normalized = (text ?? '').replace(/\s+/g, ' ').trim()
	if (!normalized) return []
	// Découpe après chaque fin de phrase / ligne / point-virgule khmère.
	const raw = normalized.match(/[^.!?…;។៕]+[.!?…;។៕]*/g) ?? []
	const pieces = raw.map((s) => s.trim()).filter(Boolean)
	const segments: string[] = []
	for (const piece of pieces) {
		// Un morceau encore trop long est re-coupé (virgule puis espace puis taille dure).
		if (piece.length <= maxLen) {
			segments.push(piece)
			continue
		}
		const clauses = piece.split(/(?<=[,:])/).map((s) => s.trim()).filter(Boolean)
		for (const clause of clauses) {
			if (clause.length <= maxLen) segments.push(clause)
			else segments.push(...splitLongPiece(clause, maxLen))
		}
	}
	return segments.filter(Boolean)
}

function waitForVoices(synth: SynthLike, timeoutMs: number): Promise<VoiceLike[]> {
	const immediate = synth.getVoices?.() ?? []
	if (immediate.length || timeoutMs <= 0) return Promise.resolve(immediate)
	return new Promise((resolve) => {
		let done = false
		let timer: ReturnType<typeof setTimeout> | undefined
		const finish = () => {
			if (done) return
			done = true
			if (timer) clearTimeout(timer)
			synth.removeEventListener?.('voiceschanged', onChanged)
			// Certaines implémentations n'exposent que `onvoiceschanged` : nettoyé par le timeout.
			resolve(synth.getVoices?.() ?? [])
		}
		const onChanged = () => {
			const voices = synth.getVoices?.() ?? []
			if (voices.length) finish()
		}
		synth.addEventListener?.('voiceschanged', onChanged)
		timer = setTimeout(finish, timeoutMs)
	})
}

export interface SpeechPlayer {
	/** Lit un texte (remplace toute lecture en cours). Retourne le statut final ou initial. */
	speak(text: string, lang: SpeechLang): Promise<SpeechStatus>
	/** Arrête proprement la lecture et vide la file. */
	cancel(): void
	getStatus(): SpeechStatus
}

/**
 * Lecteur `speechSynthesis` : file de segments, annulation, gestion des voix asynchrones.
 * Ne fait aucun appel réseau et n'a aucun fallback serveur.
 */
export function createSpeechPlayer(
	synth: SynthLike | undefined,
	makeUtterance: (text: string) => UtteranceLike,
	options: SpeechPlayerOptions = {}
): SpeechPlayer {
	const maxLen = options.maxSegmentLength ?? 180
	const voicesTimeoutMs = options.voicesTimeoutMs ?? 1200
	let token = 0
	let queue: string[] = []
	let status: SpeechStatus = 'idle'

	function emit(next: SpeechStatus, lang?: SpeechLang, message?: string) {
		status = next
		options.onState?.({ status: next, lang, message })
	}

	function stopInternal() {
		token++
		queue = []
		try { synth?.cancel?.() } catch { /* ignore */ }
	}

	function cancel() {
		stopInternal()
		if (status !== 'idle') emit('idle')
	}

	async function speak(text: string, lang: SpeechLang): Promise<SpeechStatus> {
		stopInternal()
		const mine = token
		if (!synth || typeof synth.speak !== 'function') {
			emit('unsupported', lang)
			return 'unsupported'
		}
		const segments = splitIntoSpeechSegments(text, maxLen)
		if (!segments.length) {
			emit('idle', lang)
			return 'idle'
		}
		let voices = synth.getVoices?.() ?? []
		if (!voices.length) voices = await waitForVoices(synth, voicesTimeoutMs)
		if (mine !== token) return 'idle' // annulé pendant l'attente des voix
		const voice = pickVoice(voices, lang)
		if (!voice) {
			emit('unavailable', lang, unavailableMessage(lang, 'fr'))
			return 'unavailable'
		}

		queue = segments.slice()
		emit('speaking', lang)
		const rate = speechRate(lang)
		const tag = speechLangTag(lang)

		const speakNext = () => {
			if (mine !== token) return
			const next = queue.shift()
			if (!next) {
				emit('idle', lang)
				return
			}
			const utt = makeUtterance(next)
			utt.text = next
			utt.lang = tag
			utt.voice = voice
			utt.rate = rate
			utt.onstart = () => { /* déjà en état speaking */ }
			utt.onend = () => {
				if (mine !== token || status !== 'speaking') return
				speakNext()
			}
			utt.onerror = (e: unknown) => {
				if (mine !== token) return // annulation volontaire : erreur "canceled/interrupted"
				const code = (e as { error?: string } | undefined)?.error
				if (code === 'canceled' || code === 'interrupted') return
				queue = []
				emit('error', lang, code ?? 'speech error')
			}
			try {
				synth.speak(utt)
			} catch (e) {
				if (mine === token) {
					queue = []
					emit('error', lang, (e as Error)?.message ?? 'speak failed')
				}
			}
		}
		speakNext()
		return status
	}

	return {
		speak,
		cancel,
		getStatus: () => status,
	}
}

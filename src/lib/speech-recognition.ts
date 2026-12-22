/**
 * Dictée vocale côté appareil via Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`).
 * Aucun audio n'est envoyé au serveur lys ni à GCP : le navigateur/OS transcrit en texte
 * (fr-FR / km-KH), puis le texte suit le flux texte/GLM existant.
 * Sur un navigateur sans SpeechRecognition (Firefox, certains webviews), on rend un état
 * `unsupported` avec un message clair, jamais une erreur silencieuse.
 */
import type { SpeechLang } from './tts'

export interface RecognitionResultLike {
	isFinal?: boolean
	0?: { transcript?: string }
	length?: number
}

export interface RecognitionEventLike {
	resultIndex?: number
	results: ArrayLike<RecognitionResultLike>
}

export interface RecognitionErrorLike { error?: string }

export interface RecognitionLike {
	lang: string
	continuous: boolean
	interimResults: boolean
	maxAlternatives: number
	start(): void
	stop(): void
	abort(): void
	onresult: ((e: RecognitionEventLike) => void) | null
	onerror: ((e: RecognitionErrorLike) => void) | null
	onend: (() => void) | null
	onstart?: (() => void) | null
}

export type RecognitionCtor = new () => RecognitionLike

export type DictationState = 'idle' | 'listening' | 'result' | 'unsupported' | 'denied' | 'no-speech' | 'error'

const LANG_TAGS: Record<SpeechLang, string> = {
	fr: 'fr-FR',
	en: 'en-US',
	kh: 'km-KH',
}

/** Tag BCP-47 de la reconnaissance vocale pour chaque langue de l'app. */
export function dictationLangTag(lang: SpeechLang): string {
	return LANG_TAGS[lang]
}

/** Constructeur SpeechRecognition disponible dans l'environnement (window ou scope de test). */
export function getRecognitionCtor(scope?: unknown): RecognitionCtor | null {
	const s = (scope ?? (typeof window !== 'undefined' ? window : undefined)) as Record<string, unknown> | undefined
	if (!s) return null
	const ctor = s.SpeechRecognition ?? s.webkitSpeechRecognition
	return typeof ctor === 'function' ? (ctor as RecognitionCtor) : null
}

export function dictationUnsupportedMessage(uiLang: 'fr' | 'kh'): string {
	return uiLang === 'kh'
		? '🎙️ ការចំលងសម្លេងមិនអាចប្រើបាននៅលើឧបករណ៍នេះទេ — សូមវាយសារ'
		: '🎙️ Transcription indisponible sur cet appareil — écris ton message'
}

export function dictationErrorMessage(code: string | undefined, uiLang: 'fr' | 'kh'): string {
	const c = code ?? 'unknown'
	const fr: Record<string, string> = {
		'not-allowed': '🎙️ Micro refusé — autorise le micro dans les réglages du navigateur',
		'service-not-allowed': '🎙️ Micro refusé — autorise le micro dans les réglages du navigateur',
		'audio-capture': '🎙️ Micro indisponible sur cet appareil',
		'no-speech': '🎙️ Rien entendu — réessaie en parlant plus près du micro',
		'language-not-supported': '🎙️ Langue non reconnue par la reconnaissance vocale de cet appareil',
		network: '🎙️ Reconnaissance vocale indisponible (réseau)',
	}
	const kh: Record<string, string> = {
		'not-allowed': '🎙️ មិចក្រូហ្វូនត្រូវបានបដិសេធ — សូមអនុញ្ញាតមីក្រូហ្វូនក្នុងការកំណត់របស់កម្មវិធីរុករក',
		'service-not-allowed': '🎙️ មីក្រូហ្វូនត្រូវបានបដិសេធ — សូមអនុញ្ញាតមីក្រូហ្វូនក្នុងការកំណត់របស់កម្មវិធីរុករក',
		'audio-capture': '🎙️ មីក្រូហ្វូនមិនអាចប្រើបាននៅលើឧបករណ៍នេះទេ',
		'no-speech': '🎙️ គ្មានសំឡេងឮ — សូមសាកម្តងទៀតដោយនិយាយជិតមីក្រូហ្វូន',
		'language-not-supported': '🎙️ ភាសានេះមិនត្រូវបានស្គាល់ដោយការចំលងសម្លេងរបស់ឧបករណ៍នេះទេ',
		network: '🎙️ ការចំលងសម្លេងមិនអាចប្រើបាន (បណ្តាញ)',
	}
	const table = uiLang === 'kh' ? kh : fr
	const fallback = uiLang === 'kh'
		? '🎙️ ការចំលងសម្លេងបរាជ័យ — សូមសាកម្តងទៀត ឬវាយសារ'
		: '🎙️ Échec de la dictée — réessaie ou écris ton message'
	return table[c] ?? fallback
}

function errorState(code: string | undefined): DictationState {
	if (code === 'not-allowed' || code === 'service-not-allowed') return 'denied'
	if (code === 'no-speech') return 'no-speech'
	return 'error'
}

export interface DictatorCallbacks {
	/** Texte provisoire pendant la parole (à afficher dans le champ, pas envoyé). */
	onInterim?(text: string): void
	/** Nouveau segment final reconnu (à envoyer dans le flux texte existant). */
	onFinal?(text: string): void
	onState?(state: DictationState, message?: string): void
}

export interface Dictator {
	start(): boolean
	stop(): void
	abort(): void
	isListening(): boolean
}

/**
 * Enveloppe SpeechRecognition : une dictée = une instance, transcriptions intermédiaires
 * remontées via onInterim, segments finaux via onFinal, erreurs mappées en états/messages
 * bilingues. Aucune requête réseau n'est faite ici.
 */
export function createDictator(
	ctor: RecognitionCtor | null | undefined,
	lang: SpeechLang,
	uiLang: 'fr' | 'kh',
	cb: DictatorCallbacks = {}
): Dictator {
	let rec: RecognitionLike | null = null
	let listening = false
	let aborted = false

	function emit(state: DictationState, message?: string) {
		cb.onState?.(state, message)
	}

	function cleanup() {
		if (rec) {
			rec.onresult = null
			rec.onerror = null
			rec.onend = null
			rec.onstart = null
		}
		rec = null
		listening = false
	}

	function start(): boolean {
		if (!ctor) {
			emit('unsupported', dictationUnsupportedMessage(uiLang))
			return false
		}
		if (listening) return false
		let r: RecognitionLike
		try {
			r = new ctor()
		} catch {
			emit('error', dictationErrorMessage('unknown', uiLang))
			return false
		}
		rec = r
		aborted = false
		r.lang = dictationLangTag(lang)
		r.continuous = false
		r.interimResults = true
		r.maxAlternatives = 1

		let finalText = ''
		let delivered = 0
		let sawError = false

		r.onresult = (e) => {
			let interim = ''
			const results = e.results ?? []
			const startIdx = e.resultIndex ?? 0
			for (let i = startIdx; i < results.length; i++) {
				const res = results[i]
				const txt = res?.[0]?.transcript ?? ''
				const sep = (prev: string) => (prev && !/\s$/.test(prev) && !/^\s/.test(txt) ? ' ' : '')
				if (res?.isFinal) finalText += sep(finalText) + txt
				else interim += sep(interim) + txt
			}
			const pending = finalText.slice(delivered)
			if (pending.trim()) {
				delivered = finalText.length
				cb.onFinal?.(pending.trim())
			} else if (interim.trim()) {
				cb.onInterim?.(interim.trim())
			}
		}
		r.onerror = (e) => {
			const code = e?.error
			if (code === 'aborted') return
			sawError = true
			const state = errorState(code)
			emit(state, dictationErrorMessage(code, uiLang))
		}
		r.onend = () => {
			const wasAborted = aborted
			sawError = sawError || wasAborted
			cleanup()
			if (!sawError) emit('idle')
		}
		try {
			r.start()
		} catch {
			cleanup()
			emit('error', dictationErrorMessage('unknown', uiLang))
			return false
		}
		listening = true
		emit('listening')
		return true
	}

	function stop() {
		try { rec?.stop() } catch { /* ignore */ }
	}

	function abort() {
		aborted = true
		const r = rec
		try { r?.abort() } catch { /* ignore */ }
		cleanup()
	}

	return {
		start,
		stop,
		abort,
		isListening: () => listening,
	}
}

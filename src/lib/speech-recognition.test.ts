import { describe, it, expect, beforeEach } from 'vitest'
import {
	createDictator,
	dictationErrorMessage,
	dictationLangTag,
	dictationUnsupportedMessage,
	getRecognitionCtor,
	type DictationState,
	type RecognitionEventLike,
	type RecognitionLike,
} from './speech-recognition'

class FakeRecognition implements RecognitionLike {
	static instances: FakeRecognition[] = []
	lang = ''
	continuous = false
	interimResults = false
	maxAlternatives = 0
	onresult: ((e: RecognitionEventLike) => void) | null = null
	onerror: ((e: { error?: string }) => void) | null = null
	onend: (() => void) | null = null
	onstart: (() => void) | null = null
	started = false
	stopped = false
	aborted = false
	constructor() { FakeRecognition.instances.push(this) }
	start() { this.started = true }
	stop() { this.stopped = true }
	abort() { this.aborted = true }
	emit(results: Array<{ text: string; isFinal: boolean }>, resultIndex = 0) {
		this.onresult?.({
			resultIndex,
			results: results.map((r) => ({ isFinal: r.isFinal, 0: { transcript: r.text } })),
		})
	}
	error(code: string) { this.onerror?.({ error: code }) }
	end() { this.onend?.() }
}

beforeEach(() => { FakeRecognition.instances = [] })

describe('speech-recognition — helpers', () => {
	it('associe chaque langue au tag BCP-47 attendu (fr-FR / km-KH)', () => {
		expect(dictationLangTag('fr')).toBe('fr-FR')
		expect(dictationLangTag('kh')).toBe('km-KH')
		expect(dictationLangTag('en')).toBe('en-US')
	})
	it('détecte SpeechRecognition, webkitSpeechRecognition, ou null', () => {
		expect(getRecognitionCtor({ SpeechRecognition: FakeRecognition })).toBe(FakeRecognition)
		expect(getRecognitionCtor({ webkitSpeechRecognition: FakeRecognition })).toBe(FakeRecognition)
		expect(getRecognitionCtor({})).toBeNull()
	})
	it('messages bilingues clairs pour unsupported et erreurs', () => {
		expect(dictationUnsupportedMessage('fr')).toContain('indisponible sur cet appareil')
		expect(dictationUnsupportedMessage('kh')).toContain('មិនអាចប្រើបាន')
		expect(dictationErrorMessage('not-allowed', 'fr')).toContain('Micro refusé')
		expect(dictationErrorMessage('not-allowed', 'kh')).toContain('មីក្រូហ្វូន')
		expect(dictationErrorMessage('no-speech', 'fr')).toContain('Rien entendu')
		expect(dictationErrorMessage('unknown-xyz', 'fr')).toContain('Échec de la dictée')
	})
})

describe('speech-recognition — createDictator', () => {
	it('sans SpeechRecognition : état unsupported + message clair, start retourne false', () => {
		const states: Array<{ s: DictationState; m?: string }> = []
		const d = createDictator(null, 'fr', 'fr', { onState: (s, m) => states.push({ s, m }) })
		expect(d.start()).toBe(false)
		expect(states[0].s).toBe('unsupported')
		expect(states[0].m).toContain('indisponible')
		expect(d.isListening()).toBe(false)
	})

	it('démarre en fr-FR, remonte l\'interim puis le final, sans doublon', () => {
		const interim: string[] = []
		const finals: string[] = []
		const states: DictationState[] = []
		const d = createDictator(FakeRecognition as any, 'fr', 'fr', {
			onInterim: (t) => interim.push(t),
			onFinal: (t) => finals.push(t),
			onState: (s) => states.push(s),
		})
		expect(d.start()).toBe(true)
		const rec = FakeRecognition.instances[0]
		expect(rec.started).toBe(true)
		expect(rec.lang).toBe('fr-FR')
		expect(rec.interimResults).toBe(true)
		expect(d.isListening()).toBe(true)
		expect(states).toEqual(['listening'])

		rec.emit([{ text: 'bonjour', isFinal: false }])
		expect(interim).toEqual(['bonjour'])
		expect(finals).toEqual([])

		rec.emit([{ text: 'bonjour', isFinal: false }, { text: 'Bonjour ma chérie', isFinal: true }], 0)
		expect(finals).toEqual(['Bonjour ma chérie'])
		// le même résultat final rejoué ne redonne pas de segment
		rec.emit([{ text: 'Bonjour ma chérie', isFinal: true }, { text: 'ça va', isFinal: true }], 1)
		expect(finals).toEqual(['Bonjour ma chérie', 'ça va'])

		rec.end()
		expect(d.isListening()).toBe(false)
		expect(states).toEqual(['listening', 'idle'])
	})

	it('langue khmer : reco lancée en km-KH', () => {
		const d = createDictator(FakeRecognition as any, 'kh', 'kh')
		d.start()
		expect(FakeRecognition.instances[0].lang).toBe('km-KH')
	})

	it('micro refusé : état denied + message, pas d\'état idle parasite à onend', () => {
		const states: Array<{ s: DictationState; m?: string }> = []
		const d = createDictator(FakeRecognition as any, 'fr', 'fr', { onState: (s, m) => states.push({ s, m }) })
		d.start()
		const rec = FakeRecognition.instances[0]
		rec.error('not-allowed')
		rec.end()
		expect(states.map(x => x.s)).toEqual(['listening', 'denied'])
		expect(states[1].m).toContain('Micro refusé')
		expect(d.isListening()).toBe(false)
	})

	it('aucune parole : état no-speech + message', () => {
		const states: Array<{ s: DictationState; m?: string }> = []
		const d = createDictator(FakeRecognition as any, 'fr', 'fr', { onState: (s, m) => states.push({ s, m }) })
		d.start()
		FakeRecognition.instances[0].error('no-speech')
		expect(states.at(-1)?.s).toBe('no-speech')
		expect(states.at(-1)?.m).toContain('Rien entendu')
	})

	it('stop() et abort() délèguent à la reconnaissance native', () => {
		const d = createDictator(FakeRecognition as any, 'fr', 'fr')
		d.start()
		const rec = FakeRecognition.instances[0]
		d.stop()
		expect(rec.stopped).toBe(true)
		d.abort()
		expect(rec.aborted).toBe(true)
		expect(d.isListening()).toBe(false)
	})
})

import { describe, it, expect, vi } from 'vitest'
import {
	createSpeechPlayer,
	pickVoice,
	splitIntoSpeechSegments,
	speechLangTag,
	unavailableMessage,
	isLowQualityVoice,
	speechEngineFor,
	localFallbackLangs,
	type AudioLike,
	type LocalTtsOptions,
	type SynthLike,
	type UtteranceLike,
	type VoiceLike,
} from './tts'

const FR_VOICE: VoiceLike = { name: 'Google français', lang: 'fr-FR', localService: true }
const FR_CA: VoiceLike = { name: 'Amélie', lang: 'fr-CA' }
const KM_VOICE: VoiceLike = { name: 'Google ខ្មែរ', lang: 'km-KH', localService: true }
const EN_VOICE: VoiceLike = { name: 'Google US English', lang: 'en-US', localService: true }

function makeSynth(voices: VoiceLike[], opts: { deferVoices?: boolean } = {}) {
	let current = opts.deferVoices ? [] : voices
	const listeners: Array<() => void> = []
	const spoken: UtteranceLike[] = []
	const synth: SynthLike = {
		getVoices: () => current,
		speak: (u) => { spoken.push(u) },
		cancel: vi.fn(),
		addEventListener: (_type, cb) => { listeners.push(cb) },
		removeEventListener: (_type, cb) => {
			const i = listeners.indexOf(cb)
			if (i >= 0) listeners.splice(i, 1)
		},
	}
	return {
		synth,
		spoken,
		exposeVoices: () => {
			current = voices
			for (const cb of [...listeners]) cb()
		},
	}
}

const makeUtt = (text: string): UtteranceLike => ({
	text,
	lang: '',
	voice: null,
	rate: 1,
	onstart: null,
	onend: null,
	onerror: null,
})

describe('speech helpers', () => {
	it('associe chaque langue de l’app à un tag BCP-47', () => {
		expect(speechLangTag('fr')).toBe('fr-FR')
		expect(speechLangTag('en')).toBe('en-US')
		expect(speechLangTag('kh')).toBe('km-KH')
	})

	it('choisit la voix française et ne prend jamais une voix étrangère pour le khmer', () => {
		expect(pickVoice([FR_CA, FR_VOICE, EN_VOICE], 'fr')?.name).toBe('Google français')
		expect(pickVoice([FR_VOICE, EN_VOICE], 'kh')).toBeNull()
		expect(pickVoice([FR_VOICE, EN_VOICE, KM_VOICE], 'kh')?.name).toBe('Google ខ្មែរ')
	})

	it('préfère une voix locale et exacte, et retourne null sans voix', () => {
		const remoteExact: VoiceLike = { name: 'remote', lang: 'fr-FR', localService: false }
		expect(pickVoice([remoteExact, FR_VOICE], 'fr')?.name).toBe('Google français')
		expect(pickVoice([], 'fr')).toBeNull()
		expect(pickVoice([{ name: 'kh only', lang: 'km_KH' }], 'kh')?.name).toBe('kh only')
	})

	it('donne un message discret dans la langue de l’interface', () => {
		expect(unavailableMessage('kh', 'fr')).toContain('Voix khmer indisponible')
		expect(unavailableMessage('kh', 'kh')).toContain('គ្មានសម្លេងខ្មែរ')
		expect(unavailableMessage('fr', 'fr')).toContain('Voix française indisponible')
	})

	it('découpe les phrases françaises (et la ponctuation khmère) dans l’ordre', () => {
		const fr = 'Bonjour ma chérie. Comment ça va ? Très bien !'
		expect(splitIntoSpeechSegments(fr)).toEqual([
			'Bonjour ma chérie.',
			'Comment ça va ?',
			'Très bien !',
		])
		const kh = 'សួស្តី។ តើអ្នកសុខសប្បាយទេ? ខ្ញុំសុខសប្បាយ។'
		const segs = splitIntoSpeechSegments(kh)
		expect(segs.length).toBeGreaterThanOrEqual(2)
		expect(segs.join(' ')).toBe(kh)
	})

	it('recoupe les segments trop longs sous la limite, même sans espaces (khmer)', () => {
		const longFr = Array.from({ length: 40 }, (_, i) => `mot${i}`).join(' ') + '.'
		const segsFr = splitIntoSpeechSegments(longFr, 80)
		expect(segsFr.length).toBeGreaterThan(1)
		expect(segsFr.every((s) => s.length <= 80)).toBe(true)
		expect(segsFr.join(' ')).toBe(longFr)

		const longKh = 'ក'.repeat(500) + '។'
		const segsKh = splitIntoSpeechSegments(longKh, 100)
		expect(segsKh.every((s) => s.length <= 100)).toBe(true)
		expect(segsKh.join('')).toBe(longKh)
		expect(splitIntoSpeechSegments('   ')).toEqual([])
	})
})

describe('createSpeechPlayer', () => {
	it('lit les phrases françaises en file, avec la voix fr-FR', async () => {
		const { synth, spoken } = makeSynth([FR_VOICE, KM_VOICE])
		const events: string[] = []
		const player = createSpeechPlayer(synth, makeUtt, { onState: (e) => events.push(e.status) })
		const res = await player.speak('Un. Deux. Trois.', 'fr')
		expect(res).toBe('speaking')
		expect(spoken.map((u) => u.text)).toEqual(['Un.'])
		// Chaque fin de segment déclenche le suivant, puis retour à idle.
		spoken[0].onend?.()
		expect(spoken.map((u) => u.text)).toEqual(['Un.', 'Deux.'])
		spoken[1].onend?.()
		expect(spoken.map((u) => u.text)).toEqual(['Un.', 'Deux.', 'Trois.'])
		expect(spoken.every((u) => u.lang === 'fr-FR')).toBe(true)
		expect(spoken[0].voice?.name).toBe('Google français')
		spoken[2].onend?.()
		expect(events).toEqual(['speaking', 'idle'])
	})

	it('lit le khmer avec km-KH et un débit légèrement ralenti', async () => {
		const { synth, spoken } = makeSynth([FR_VOICE, KM_VOICE])
		const player = createSpeechPlayer(synth, makeUtt)
		await player.speak('សួស្តី។ សុខសប្បាយ?', 'kh')
		expect(spoken.length).toBe(1)
		expect(spoken[0].lang).toBe('km-KH')
		expect(spoken[0].voice?.name).toBe('Google ខ្មែរ')
		expect(spoken[0].rate).toBeLessThan(1)
		spoken[0].onend?.()
		expect(spoken.length).toBe(2)
		expect(spoken[1].lang).toBe('km-KH')
	})

	it('signale voix indisponible sans rien prononcer (pas de fallback français)', async () => {
		const { synth, spoken } = makeSynth([FR_VOICE, EN_VOICE])
		const states: Array<{ status: string; lang?: string }> = []
		const player = createSpeechPlayer(synth, makeUtt, {
			onState: (e) => states.push({ status: e.status, lang: e.lang }),
		})
		const res = await player.speak('សួស្តី', 'kh')
		expect(res).toBe('unavailable')
		expect(spoken).toEqual([])
		expect(states.at(-1)).toEqual({ status: 'unavailable', lang: 'kh' })
	})

	it('signale unsupported quand speechSynthesis est absent', async () => {
		const player = createSpeechPlayer(undefined, makeUtt)
		expect(await player.speak('Bonjour', 'fr')).toBe('unsupported')
	})

	it('attend voiceschanged quand getVoices() est vide au départ', async () => {
		const { synth, spoken, exposeVoices } = makeSynth([FR_VOICE], { deferVoices: true })
		const player = createSpeechPlayer(synth, makeUtt, { voicesTimeoutMs: 1000 })
		const pending = player.speak('Bonjour.', 'fr')
		await Promise.resolve()
		expect(spoken).toEqual([])
		exposeVoices()
		expect(await pending).toBe('speaking')
		expect(spoken.length).toBe(1)
		expect(spoken[0].voice?.name).toBe('Google français')
	})

	it('expire proprement en unavailable si les voix ne chargent jamais', async () => {
		const { synth } = makeSynth([], { deferVoices: true })
		const player = createSpeechPlayer(synth, makeUtt, { voicesTimeoutMs: 10 })
		expect(await player.speak('Bonjour.', 'fr')).toBe('unavailable')
	})

	it('cancel vide la file et ignore les événements tardifs', async () => {
		const { synth, spoken } = makeSynth([FR_VOICE])
		const states: string[] = []
		const player = createSpeechPlayer(synth, makeUtt, { onState: (e) => states.push(e.status) })
		await player.speak('Un. Deux. Trois.', 'fr')
		expect(spoken.length).toBe(1)
		spoken[0].onerror?.({ error: 'canceled' })
		player.cancel()
		expect(synth.cancel).toHaveBeenCalled()
		expect(states.at(-1)).toBe('idle')
		// onend tardif du 1er énoncé ne doit pas enchaîner le 2e segment.
		spoken[0].onend?.()
		expect(spoken.length).toBe(1)
	})

	it('annule une lecture en cours quand un nouveau speak démarre', async () => {
		const { synth, spoken } = makeSynth([FR_VOICE])
		const player = createSpeechPlayer(synth, makeUtt)
		await player.speak('Premier.', 'fr')
		await player.speak('Second.', 'fr')
		expect(spoken.map((u) => u.text)).toEqual(['Premier.', 'Second.'])
		spoken[0].onend?.()
		expect(spoken.length).toBe(2)
		expect(synth.cancel).toHaveBeenCalledTimes(2)
	})

	it('passe en erreur si le moteur renvoie une vraie erreur, sans enchaîner', async () => {
		const { synth, spoken } = makeSynth([FR_VOICE])
		const errors: string[] = []
		const player = createSpeechPlayer(synth, makeUtt, {
			onState: (e) => { if (e.status === 'error') errors.push(e.message ?? '') },
		})
		await player.speak('Un. Deux.', 'fr')
		spoken[0].onerror?.({ error: 'synthesis-failed' })
		expect(errors).toEqual(['synthesis-failed'])
		spoken[0].onend?.()
		expect(spoken.length).toBe(1)
		expect(player.getStatus()).toBe('error')
	})
})


const ESPEAK_FR: VoiceLike = { name: 'French (France)+Denise espeak-ng', lang: 'fr-FR', localService: true }

interface FakeAudio extends AudioLike {
	played: boolean
	paused: boolean
	url?: string
}

function makeLocal(overrides: Partial<LocalTtsOptions> = {}) {
	const requests: Array<{ text: string; lang: string }> = []
	const audios: FakeAudio[] = []
	let revokes = 0
	const local: LocalTtsOptions = {
		langs: ['fr', 'kh'],
		fetchAudio: async (text, lang) => {
			requests.push({ text, lang })
			return new ArrayBuffer(8)
		},
		createUrl: () => ({ url: 'blob:tts-local', revoke: () => { revokes++ } }),
		createAudio: (url) => {
			const a: FakeAudio = {
				url, played: false, paused: false, onended: null, onerror: null,
				play() { this.played = true },
				pause() { this.paused = true },
			}
			audios.push(a)
			return a
		},
		...overrides,
	}
	return { local, requests, audios, revokes: () => revokes }
}

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('choix voix système vs repli local', () => {
	it('ignore les voix espeak-ng / speech-dispatcher (robotiques desktop Linux)', () => {
		expect(isLowQualityVoice(ESPEAK_FR)).toBe(true)
		expect(isLowQualityVoice({ name: 'Voix maison', lang: 'fr-FR', voiceURI: 'speech-dispatcher' })).toBe(true)
		expect(isLowQualityVoice(FR_VOICE)).toBe(false)
		expect(pickVoice([ESPEAK_FR], 'fr')).toBeNull()
		expect(pickVoice([ESPEAK_FR, FR_VOICE], 'fr')?.name).toBe('Google français')
	})

	it('décide system > local > none selon la voix et la langue couverte', () => {
		expect(speechEngineFor([FR_VOICE], 'fr', ['fr', 'kh'])).toBe('system')
		expect(speechEngineFor([ESPEAK_FR], 'fr', ['fr'])).toBe('local')
		expect(speechEngineFor([ESPEAK_FR], 'fr', [])).toBe('none')
		expect(speechEngineFor([FR_VOICE], 'kh', ['fr', 'kh'])).toBe('local')
		expect(speechEngineFor([FR_VOICE], 'kh', ['fr'])).toBe('none')
		expect(speechEngineFor([KM_VOICE], 'kh', ['fr'])).toBe('system')
	})

	it('localFallbackLangs exige une config complète', () => {
		expect(localFallbackLangs(undefined)).toEqual([])
		expect(localFallbackLangs({ fetchAudio: async () => new ArrayBuffer(0) })).toEqual([])
		expect(localFallbackLangs(makeLocal().local)).toEqual(['fr', 'kh'])
		expect(localFallbackLangs(makeLocal({ langs: ['fr'] }).local)).toEqual(['fr'])
	})
})

describe('createSpeechPlayer — repli TTS local', () => {
	it('voix système disponible : reste 100% système, aucune requête locale', async () => {
		const { synth, spoken } = makeSynth([FR_VOICE])
		const spy = makeLocal()
		const player = createSpeechPlayer(synth, makeUtt, { local: spy.local })
		await player.speak('Bonjour.', 'fr')
		expect(spoken.length).toBe(1)
		expect(spoken[0].voice?.name).toBe('Google français')
		expect(spy.requests).toEqual([])
		expect(spy.audios).toEqual([])
	})

	it('desktop sans voix exploitable (espeak seulement) : repli local fr, lecture audio puis idle', async () => {
		const { synth, spoken } = makeSynth([ESPEAK_FR])
		const spy = makeLocal()
		const states: string[] = []
		const player = createSpeechPlayer(synth, makeUtt, { local: spy.local, onState: (e) => states.push(e.status) })
		const res = await player.speak('Bonjour ma chérie.', 'fr')
		expect(res).toBe('speaking')
		await vi.waitFor(() => expect(spy.audios.length).toBe(1))
		expect(spy.requests).toEqual([{ text: 'Bonjour ma chérie.', lang: 'fr' }])
		expect(spy.audios[0].played).toBe(true)
		expect(spoken).toEqual([]) // rien prononcé par la voix système
		spy.audios[0].onended?.()
		await tick()
		expect(states).toEqual(['speaking', 'idle'])
		expect(spy.revokes()).toBe(1)
	})

	it('speechSynthesis absente mais repli local configuré : lit en local au lieu de unsupported', async () => {
		const spy = makeLocal({ langs: ['fr'] })
		const player = createSpeechPlayer(undefined, makeUtt, { local: spy.local })
		expect(await player.speak('Bonjour.', 'fr')).toBe('speaking')
		await vi.waitFor(() => expect(spy.audios.length).toBe(1))
		expect(spy.audios[0].played).toBe(true)
	})

	it('khmer local quand la langue est couverte, indisponible sinon', async () => {
		const spy = makeLocal()
		const { synth } = makeSynth([])
		const player = createSpeechPlayer(synth, makeUtt, { local: spy.local })
		expect(await player.speak('សួស្តី។', 'kh')).toBe('speaking')
		await vi.waitFor(() => expect(spy.requests).toEqual([{ text: 'សួស្តី។', lang: 'kh' }]))

		const frOnly = makeLocal({ langs: ['fr'] })
		const player2 = createSpeechPlayer(synth, makeUtt, { local: frOnly.local })
		expect(await player2.speak('សួស្តី', 'kh')).toBe('unavailable')
		expect(frOnly.requests).toEqual([])
	})

	it('découpe les longs textes en morceaux locaux successifs (maxChars)', async () => {
		const spy = makeLocal({ maxChars: 6 })
		const player = createSpeechPlayer(makeSynth([]).synth, makeUtt, { local: spy.local })
		await player.speak('Un. Deux.', 'fr')
		await vi.waitFor(() => expect(spy.requests.length).toBe(1))
		expect(spy.requests[0].text).toBe('Un.')
		spy.audios[0].onended?.()
		await vi.waitFor(() => expect(spy.requests.length).toBe(2))
		expect(spy.requests[1].text).toBe('Deux.')
		spy.audios[1].onended?.()
		await tick()
		expect(player.getStatus()).toBe('idle')
	})

	it('échec de la requête locale : état error discret, pas de crash', async () => {
		const spy = makeLocal({ fetchAudio: async () => { throw new Error('tts local 503') } })
		const errors: string[] = []
		const player = createSpeechPlayer(makeSynth([ESPEAK_FR]).synth, makeUtt, {
			local: spy.local,
			onState: (e) => { if (e.status === 'error') errors.push(e.message ?? '') },
		})
		await player.speak('Bonjour.', 'fr')
		await vi.waitFor(() => expect(errors.length).toBe(1))
		expect(errors[0]).toContain('503')
		expect(player.getStatus()).toBe('error')
		expect(spy.audios).toEqual([])
	})

	it('audio illisible (play() rejeté) : état error, jamais de crash', async () => {
		const spy = makeLocal({
			createAudio: (url) => ({ url, play: () => Promise.reject(new Error('NotAllowed')), pause: () => {}, onended: null, onerror: null }),
		})
		const errors: string[] = []
		const player = createSpeechPlayer(makeSynth([]).synth, makeUtt, {
			local: spy.local,
			onState: (e) => { if (e.status === 'error') errors.push(e.message ?? '') },
		})
		await player.speak('Bonjour.', 'fr')
		await vi.waitFor(() => expect(errors.length).toBe(1))
		expect(errors[0]).toContain('bloquée')
		expect(player.getStatus()).toBe('error')
	})

	it('cancel coupe l\'audio local, révoque l\'URL et ignore onended tardif', async () => {
		const spy = makeLocal()
		const states: string[] = []
		const player = createSpeechPlayer(makeSynth([]).synth, makeUtt, { local: spy.local, onState: (e) => states.push(e.status) })
		await player.speak('Un. Deux.', 'fr')
		await vi.waitFor(() => expect(spy.audios.length).toBe(1))
		player.cancel()
		expect(states.at(-1)).toBe('idle')
		expect(spy.audios[0].paused).toBe(true)
		await tick()
		expect(spy.revokes()).toBe(1)
		spy.audios[0].onended?.()
		await tick()
		expect(spy.requests.length).toBe(1) // pas de 2e morceau
		expect(states.at(-1)).toBe('idle')
	})
})

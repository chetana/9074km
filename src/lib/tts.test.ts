import { describe, it, expect, vi } from 'vitest'
import {
	createSpeechPlayer,
	pickVoice,
	splitIntoSpeechSegments,
	speechLangTag,
	unavailableMessage,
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

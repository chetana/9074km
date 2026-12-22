/**
 * Repli TTS local côté navigateur : appelle la route locale /api/chat/speak (Piper fr)
 * et lit le WAV via HTMLAudioElement. Utilisé uniquement quand aucune voix système exploitable
 * n'existe pour la langue (desktop Linux espeak-only, Firefox, etc.).
 */
import type { AudioLike, LocalAudioSource, LocalTtsOptions, SpeechLang } from './tts'

export async function fetchLocalTtsAudio(
	text: string,
	lang: SpeechLang,
	fetchImpl: typeof fetch = fetch
): Promise<ArrayBuffer> {
	const res = await fetchImpl('/api/chat/speak', {
		method: 'POST',
		credentials: 'include',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ text, lang }),
	})
	if (!res.ok) throw new Error(`tts local ${res.status}`)
	const type = res.headers.get('content-type') ?? ''
	if (!type.includes('audio/')) throw new Error('tts local : réponse non audio')
	return res.arrayBuffer()
}

/** Options de repli local prêtes pour `createSpeechPlayer` (français, WAV serveur). */
export function createBrowserLocalTts(fetchImpl: typeof fetch = fetch): LocalTtsOptions {
	return {
		langs: ['fr'],
		fetchAudio: (text, lang) => fetchLocalTtsAudio(text, lang, fetchImpl),
		createUrl: (audio): LocalAudioSource => {
			const blob = audio instanceof Blob
				? audio
				: new Blob([audio as BlobPart], { type: 'audio/wav' })
			const url = URL.createObjectURL(blob)
			return { url, revoke: () => URL.revokeObjectURL(url) }
		},
		createAudio: (url): AudioLike => {
			const audio = new Audio()
			audio.preload = 'auto'
			audio.src = url
			return audio as unknown as AudioLike
		},
	}
}

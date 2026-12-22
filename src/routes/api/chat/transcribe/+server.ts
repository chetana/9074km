import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'

// La dictée utilise la reconnaissance vocale du navigateur (SpeechRecognition / km-KH, fr-FR),
// puis le texte passe par le flux texte/GLM existant. Plus aucun audio envoyé au serveur ni à un
// tiers : le endpoint reste en 410 Gone avec un corps explicite pour les anciennes PWA en cache
// (410 Gone explicite pour les anciennes PWA ; /api/chat/speak sert désormais le TTS local Piper).
function gone() {
	return json(
		{
			error: 'gone',
			message: 'Transcription serveur désactivée : la dictée utilise la reconnaissance vocale de l\'appareil.',
		},
		{ status: 410 }
	)
}

export const POST: RequestHandler = async () => gone()
export const GET: RequestHandler = async () => gone()

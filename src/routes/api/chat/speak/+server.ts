import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'

// La voix est désormais synthétisée sur l'appareil (Web Speech API `speechSynthesis`) :
// plus aucun appel Gemini TTS / Vertex ni cache audio S3. Le endpoint reste en 410 Gone
// avec un corps explicite pour les anciennes PWA en cache (au lieu d'un 404 muet).
function gone() {
	return json(
		{
			error: 'gone',
			message: 'TTS serveur désactivé : la lecture utilise les voix système de l\'appareil.',
		},
		{ status: 410 }
	)
}

export const POST: RequestHandler = async () => gone()
export const GET: RequestHandler = async () => gone()

import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { suggestTranslation } from '$lib/server/ai'

const MAX_SUGGEST_CHARS = 2000

export const POST: RequestHandler = async (event) => {
  const { request } = event
  const user = await requireAuth(event)
  const body = await request.json() as { text: string; previousMessage?: string }
  if (!body?.text) throw error(400, 'text is required')
  if (body.text.trim().length < 2) throw error(400, 'text too short')
  // Garde-fou de coût : la suggestion est un appel GLM (budget de sortie ×6), on plafonne l'entrée.
  if (body.text.length > MAX_SUGGEST_CHARS) throw error(400, 'text too long')

  const firstName = user.name.split(' ')[0]
  const normalized = firstName.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const authorLang: 'fr' | 'kh' = /^(chet|chetana)$/i.test(normalized) ? 'fr' : 'kh'

  try {
    const suggestion = await suggestTranslation(body.text, authorLang, body.previousMessage)
    return json(suggestion)
  } catch {
    throw error(502, 'Suggestion indisponible')
  }
}

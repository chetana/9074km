import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { ensureCoffreSchema } from '$lib/server/coffre-db'
import { eventCandidates } from '$lib/server/events-store'
import { parseEventId } from '$lib/server/events-validate'

// Médias du même jour (ou tout proches en GPS) sans évènement. Lecture seule : l'ajout passe par POST …/media (keep).
export const GET: RequestHandler = async (event) => {
  await requireAuth(event)
  const id = parseEventId(event.params.id)
  if (id === null) throw error(400, 'invalid id')
  await ensureCoffreSchema()
  const res = await eventCandidates(id)
  if (!res) throw error(404, 'event not found')
  event.setHeaders({ 'cache-control': 'no-store' })
  return json(res)
}

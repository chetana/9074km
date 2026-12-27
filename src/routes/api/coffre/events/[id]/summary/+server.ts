import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { ensureCoffreSchema } from '$lib/server/coffre-db'
import { getSummary } from '$lib/server/event-summary-service'
import { parseEventId } from '$lib/server/events-validate'

// Résumé d'un évènement. Sans `wait`, répond tout de suite (cache ou gabarit + pending) ; `?wait=1` attend l'IA (8 s max).
export const GET: RequestHandler = async (event) => {
  const user = await requireAuth(event)
  const id = parseEventId(event.params.id)
  if (id === null) throw error(400, 'invalid id')
  await ensureCoffreSchema()
  const res = await getSummary(id, user.id, event.url.searchParams.get('wait') === '1')
  if (!res) throw error(404, 'event not found')
  event.setHeaders({ 'cache-control': 'no-store' })
  return json(res)
}

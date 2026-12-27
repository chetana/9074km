import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { ensureCoffreSchema } from '$lib/server/coffre-db'
import { regenerateSummary } from '$lib/server/event-summary-service'
import { parseEventId } from '$lib/server/events-validate'

export const POST: RequestHandler = async (event) => {
  const user = await requireAuth(event)
  const id = parseEventId(event.params.id)
  if (id === null) throw error(400, 'invalid id')
  await ensureCoffreSchema()
  const res = await regenerateSummary(id, user.id)
  if (!res) throw error(404, 'event not found')
  return json(res)
}

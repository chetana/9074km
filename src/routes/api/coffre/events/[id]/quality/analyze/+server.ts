import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { analyzeBatch, eventPhotos, BATCH_MAX } from '$lib/server/media-quality-service'

// Un lot d'au plus 20 photos non analysées ; l'interface rappelle tant que `remaining` baisse.
export const POST: RequestHandler = async (event) => {
  await requireAuth(event)
  const photos = await eventPhotos(event.params.id)
  const body = (await event.request.json().catch(() => null)) as { limit?: unknown; reset?: unknown } | null
  const asked = Number(body?.limit)
  const limit = Number.isInteger(asked) && asked > 0 ? Math.min(asked, BATCH_MAX) : BATCH_MAX
  return json(await analyzeBatch(photos, limit, body?.reset === true))
}

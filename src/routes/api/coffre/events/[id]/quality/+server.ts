import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { eventPhotos, qualityState } from '$lib/server/media-quality-service'

// État de l'analyse et regroupements (doublons, floues, couvertures). Lecture seule, depuis le cache.
export const GET: RequestHandler = async (event) => {
  await requireAuth(event)
  const photos = await eventPhotos(event.params.id)
  event.setHeaders({ 'cache-control': 'no-store' })
  return json(await qualityState(photos))
}

import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { ensureCoffreSchema } from '$lib/server/coffre-db'
import { createGift, listGifts } from '$lib/server/gifts-store'
import { parseCreateGift } from '$lib/server/gifts-validate'
import { giftCreateLimiter } from '$lib/server/gifts-limits'

export const GET: RequestHandler = async (event) => {
  await requireAuth(event)
  await ensureCoffreSchema()
  const gifts = await listGifts()
  event.setHeaders({ 'cache-control': 'no-store' })
  return json({ gifts })
}

export const POST: RequestHandler = async (event) => {
  const user = await requireAuth(event)
  let body: unknown
  try { body = await event.request.json() } catch { throw error(400, 'invalid JSON') }
  const parsed = parseCreateGift(body)
  if (!parsed.ok) throw error(400, parsed.error)
  if (!giftCreateLimiter.take(user.id)) throw error(429, 'too many gifts created')
  await ensureCoffreSchema()
  try {
    const gift = await createGift(parsed.value)
    event.setHeaders({ 'cache-control': 'no-store' })
    return json({ gift }, { status: 201 })
  } catch (e) {
    giftCreateLimiter.refund(user.id)
    console.error('[coffre/gifts] création échouée:', (e as Error)?.message)
    throw error(503, 'gift creation unavailable')
  }
}

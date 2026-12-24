import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { ensureCoffreSchema } from '$lib/server/coffre-db'
import { patchGift, softDeleteGift } from '$lib/server/gifts-store'
import { parseGiftId, parsePatchGift } from '$lib/server/gifts-validate'

export const PATCH: RequestHandler = async (event) => {
  await requireAuth(event)
  const id = parseGiftId(event.params.id)
  if (id === null) throw error(400, 'invalid id')
  let body: unknown
  try { body = await event.request.json() } catch { throw error(400, 'invalid JSON') }
  const parsed = parsePatchGift(body)
  if (!parsed.ok) throw error(400, parsed.error)
  await ensureCoffreSchema()
  const gift = await patchGift(id, parsed.value)
  if (!gift) throw error(404, 'gift not found')
  event.setHeaders({ 'cache-control': 'no-store' })
  return json({ gift })
}

export const DELETE: RequestHandler = async (event) => {
  await requireAuth(event)
  const id = parseGiftId(event.params.id)
  if (id === null) throw error(400, 'invalid id')
  await ensureCoffreSchema()
  if (!(await softDeleteGift(id))) throw error(404, 'gift not found')
  return json({ success: true })
}

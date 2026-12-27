import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { ensureCoffreSchema } from '$lib/server/coffre-db'
import { parseEventId } from '$lib/server/events-validate'
import { createShare, getActiveShare, revokeShare, type ShareInfo } from '$lib/server/share-store'
import { expiresAt, parseExpiry } from '$lib/server/share-token'

const noStore = { 'cache-control': 'no-store' }
const dto = (s: ShareInfo, origin: string) => ({ url: `${origin}/partage/${s.token}`, createdAt: s.createdAt, expiresAt: s.expiresAt })
const idOf = (v: string) => {
  const id = parseEventId(v)
  if (id === null) throw error(400, 'invalid id')
  return id
}

export const GET: RequestHandler = async (event) => {
  await requireAuth(event)
  const id = idOf(event.params.id)
  await ensureCoffreSchema()
  const s = await getActiveShare(id)
  if (s === undefined) throw error(404, 'event not found')
  return json({ share: s ? dto(s, event.url.origin) : null }, { headers: noStore })
}

export const POST: RequestHandler = async (event) => {
  const user = await requireAuth(event)
  const id = idOf(event.params.id)
  let body: { expiry?: unknown; replace?: unknown }
  try { body = (await event.request.json()) ?? {} } catch { throw error(400, 'invalid JSON') }
  const expiry = parseExpiry(body.expiry)
  if (!expiry) throw error(400, 'invalid expiry')
  await ensureCoffreSchema()
  const out = await createShare(id, user.id, expiresAt(expiry), body.replace === true)
  if (out.kind === 'not_found') throw error(404, 'event not found')
  return json({ share: dto(out.share, event.url.origin) }, { status: out.kind === 'ok' ? 201 : 409, headers: noStore })
}

export const DELETE: RequestHandler = async (event) => {
  await requireAuth(event)
  const id = idOf(event.params.id)
  await ensureCoffreSchema()
  await revokeShare(id)
  return json({ success: true }, { headers: noStore })
}

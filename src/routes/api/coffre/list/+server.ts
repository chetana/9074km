import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { getGcsBucket } from '$lib/server/gcs'
import { GIFT_PREFIX, isGiftKey, isValidCoffrePrefix } from '$lib/server/coffre-path'

export const GET: RequestHandler = async (event) => {
  const { request, url } = event
  await requireAuth(event)
  const prefix = url.searchParams.get('prefix') ?? ''
  if (!isValidCoffrePrefix(prefix)) throw error(400, 'invalid prefix')
  const bucket = getGcsBucket()

  let files: any[], apiResponse: any
  try {
    ;[files, , apiResponse] = await bucket.getFiles({ prefix, delimiter: '/', autoPaginate: false })
  } catch (e: any) {
    console.error('[coffre/list] getFiles error:', e?.code, e?.message, e?.errors)
    throw error(502, `GCS error: ${e?.message ?? e}`)
  }
  // Les préfixes non coffre (chat/, apprendre/, cadeaux/…) ne sortent jamais de la vue Dates.
  const prefixes: string[] = ((apiResponse as any)?.prefixes ?? []).filter(
    (p: unknown) => typeof p === 'string' && isValidCoffrePrefix(p) && !p.startsWith(GIFT_PREFIX)
  )
  const items = files
    .filter(f => f.name !== prefix && !f.name.endsWith('/') && !isGiftKey(f.name))
    .map(f => ({
      name: f.name,
      size: Number(f.metadata?.size ?? 0),
      contentType: (f.metadata as any)?.contentType ?? '',
      updated: (f.metadata as any)?.updated ?? '',
    }))

  return json({ prefixes, items })
}

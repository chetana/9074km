import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { signedPutUrl } from '$lib/server/gcs'
import { parseGiftSignUpload } from '$lib/server/gifts-validate'

// Upload des photos de cadeaux : seuls les chemins `cadeaux/AAAA/MM/JJ/...` passent ici. Le sign-upload
// général du coffre (isValidCoffrePath) n'accepte que les chemins AAAA/MM/JJ : les deux espaces restent étanches.
export const POST: RequestHandler = async (event) => {
  const { request } = event
  await requireAuth(event)
  let body: unknown
  try { body = await request.json() } catch { throw error(400, 'invalid JSON') }
  const parsed = parseGiftSignUpload(body)
  if (!parsed.ok) throw error(400, parsed.error)
  try {
    return json({ url: await signedPutUrl(parsed.value.path, parsed.value.contentType) })
  } catch (e: any) {
    throw error(500, e?.message ?? String(e))
  }
}

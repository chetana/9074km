import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import sharp from 'sharp'
import { findSharedEvent } from '$lib/server/share-store'
import { mediaId } from '$lib/server/share-token'
import { getGcsBucket, signedGetUrl } from '$lib/server/gcs'
import { isImageFile } from '$lib/server/coffre-path'

const URL_TTL_S = 900 // URL S3 signée courte : après révocation, au pire 15 minutes
const CACHE_MAX = 300
const thumbs = new Map<string, Uint8Array<ArrayBuffer>>()
const base = { 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' }

export const GET: RequestHandler = async ({ params, url }) => {
  const ev = await findSharedEvent(params.token) // revalidé à chaque fois : révocation immédiate
  const item = ev?.media.find((m) => mediaId(params.token, m.path) === params.mid)
  if (!item) throw error(404, 'gone')

  const w = Number(url.searchParams.get('w'))
  const width = w === 0 ? 0 : w <= 480 ? 480 : 1600
  if (!width || !isImageFile(item.path)) {
    return new Response(null, { status: 302, headers: { ...base, location: await signedGetUrl(item.path, URL_TTL_S), 'cache-control': 'private, no-store' } })
  }

  const key = `${width}|${item.path}`
  let jpeg = thumbs.get(key)
  if (!jpeg) {
    let original: Buffer
    try { [original] = await getGcsBucket().file(item.path).download() } catch { throw error(404, 'gone') }
    const img = sharp(original).rotate().resize(width === 480
      ? { width, height: width, fit: 'cover', withoutEnlargement: true }
      : { width, withoutEnlargement: true })
    jpeg = new Uint8Array(await img.jpeg({ quality: 80 }).toBuffer())
    if (width === 480) {
      thumbs.set(key, jpeg)
      if (thumbs.size > CACHE_MAX) thumbs.delete(thumbs.keys().next().value!)
    }
  }
  return new Response(jpeg, { headers: { ...base, 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=600' } })
}

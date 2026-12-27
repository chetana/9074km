import { error } from '@sveltejs/kit'
import { isImageFile } from './coffre-path'
import { ensureCoffreSchema } from './coffre-db'
import { listEventMedia } from './events-store'
import { parseEventId } from './events-validate'
import { getGcsBucket } from './gcs'
import { analyzeImage } from './media-quality'
import { readQuality, saveQuality, clearQuality } from './media-quality-store'
import { qualityReport } from '$lib/photo-quality'
import { mapLimit } from '$lib/upload-pool'

export const BATCH_MAX = 20
const CONCURRENCY = 4

/** Photos de l'évènement (les vidéos ne sont pas analysées). */
export async function eventPhotos(rawId: string | undefined): Promise<string[]> {
  const id = parseEventId(rawId)
  if (id === null) throw error(400, 'invalid id')
  await ensureCoffreSchema()
  const paths = await listEventMedia(id)
  if (paths === null) throw error(404, 'event not found')
  return paths.filter(isImageFile)
}

export async function qualityState(photos: string[]) {
  const done = await readQuality(photos)
  const failed = done.filter((r) => r.error).length
  return { total: photos.length, analyzed: done.length, errors: failed, ...qualityReport(done.filter((r) => !r.error)) }
}

/** Image absente ou illisible : définitif (mémorisé). Panne de stockage : null, retentée au prochain appel. */
async function analyzeOne(path: string): Promise<boolean> {
  let buf: Buffer
  try {
    ;[buf] = (await getGcsBucket().file(path).download()) as [Buffer]
  } catch (e) {
    if ((e as { code?: number })?.code !== 404) return false
    await saveQuality({ path, error: 'not found' })
    return true
  }
  try {
    await saveQuality({ path, ...(await analyzeImage(buf)), error: null })
  } catch (e) {
    await saveQuality({ path, error: String((e as Error)?.message ?? e).slice(0, 200) })
  }
  return true
}

/** Analyse au plus `limit` (≤ 20) photos pas encore en cache. `reset` oublie d'abord le cache de l'évènement. */
export async function analyzeBatch(photos: string[], limit: number, reset: boolean) {
  if (reset) await clearQuality(photos)
  const known = new Set((await readQuality(photos)).map((r) => r.path))
  const pending = photos.filter((p) => !known.has(p))
  let processed = 0
  await mapLimit(pending.slice(0, limit), CONCURRENCY, async (p) => {
    try { if (await analyzeOne(p)) processed++ }
    catch (e) { console.error('[coffre/quality] analyse échouée:', (e as Error)?.message) }
  })
  return { total: photos.length, analyzed: known.size + processed, processed, remaining: pending.length - processed }
}

import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { ensureCoffreSchema } from '$lib/server/coffre-db'
import { parseEventId } from '$lib/server/events-validate'
import { eventMediaChrono } from '$lib/server/share-store'
import { getGcsBucket } from '$lib/server/gcs'
import { entryDate, entryName, readme, zipFileName, ZIP_MAX_BYTES, ZIP_MAX_FILES } from '$lib/server/event-zip'
import { zipStream, type ZipEntry } from '$lib/server/zip-stream'

// `?check=1` : vérification sans téléchargement (état « préparation », erreurs lisibles en toast).
export const GET: RequestHandler = async (event) => {
  await requireAuth(event)
  const id = parseEventId(event.params.id)
  if (id === null) throw error(400, 'invalid id')
  await ensureCoffreSchema()
  const ev = await eventMediaChrono(id)
  if (!ev) throw error(404, 'event not found')
  if (ev.media.length === 0) throw error(409, 'empty event')
  if (ev.media.length > ZIP_MAX_FILES) throw error(413, 'too large')

  // Tailles : un listing par jour (pas une requête par fichier).
  const bucket = getGcsBucket()
  const sizes = new Map<string, number>()
  for (const day of new Set(ev.media.map((m) => m.path.slice(0, 11)))) {
    const [files] = await bucket.getFiles({ prefix: day })
    for (const f of files) sizes.set(f.name, f.metadata.size)
  }
  const present = ev.media.filter((m) => sizes.has(m.path))
  const bytes = present.reduce((n, m) => n + sizes.get(m.path)!, 0)
  if (!present.length) throw error(409, 'empty event')
  if (bytes > ZIP_MAX_BYTES) throw error(413, 'too large')
  if (event.url.searchParams.has('check')) return json({ count: present.length, bytes }, { headers: { 'cache-control': 'no-store' } })

  const width = Math.max(3, String(present.length).length)
  const notes = Buffer.from(readme(ev, present.length, ev.media.length - present.length), 'utf8')
  const entries: ZipEntry[] = [
    { name: 'LISEZMOI.txt', date: entryDate(present[0]), open: async () => [notes] },
    ...present.map((m, i) => ({ name: entryName(m, i + 1, width), date: entryDate(m), open: () => bucket.file(m.path).stream() })),
  ]
  return new Response(zipStream(entries), {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="${zipFileName(ev)}"`,
      'cache-control': 'no-store',
    },
  })
}

import { error, json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { requireAuth } from '$lib/server/auth'
import { ensureCoffreSchema } from '$lib/server/coffre-db'
import { listEvents } from '$lib/server/events-store'
import { searchMedia } from '$lib/server/coffre-search-store'
import { todayInParis } from '$lib/server/events-validate'
import { eventMatches, parseQuery, QUERY_MAX } from '$lib/coffre-search'

const EVENTS_LIMIT = 50
const MEDIA_LIMIT = 60
const MEDIA_LIMIT_ALL = 500 // « Tout voir »

// Recherche globale du coffre : évènements (nom 3 langues, lieu, dates) et fichiers (date, nom). Chemins seulement,
// les URL signées restent demandées par le client via sign-download / og-image.
export const GET: RequestHandler = async (event) => {
  await requireAuth(event)
  const p = event.url.searchParams
  const q = (p.get('q') ?? '').trim()
  const kind = p.get('kind') ?? 'all'
  const sort = p.get('sort') ?? 'desc'
  if (q.length > QUERY_MAX) throw error(400, 'query too long')
  if (kind !== 'all' && kind !== 'image' && kind !== 'video') throw error(400, 'invalid kind')
  if (sort !== 'asc' && sort !== 'desc') throw error(400, 'invalid sort')

  event.setHeaders({ 'cache-control': 'no-store' })
  const terms = parseQuery(q)
  if (!terms.length) return json({ events: [], eventsTotal: 0, media: [], mediaTotal: 0 })

  try {
    await ensureCoffreSchema()
    const [all, media] = await Promise.all([
      listEvents({ today: todayInParis() }),
      searchMedia(terms, kind, sort, p.get('all') === '1' ? MEDIA_LIMIT_ALL : MEDIA_LIMIT),
    ])
    const found = all.filter((e) => eventMatches(e, terms))
    found.sort((a, b) => (a.dates.start.localeCompare(b.dates.start) || a.id - b.id) * (sort === 'asc' ? 1 : -1))
    return json({ events: found.slice(0, EVENTS_LIMIT), eventsTotal: found.length, media: media.items, mediaTotal: media.total })
  } catch (e) {
    console.error('[coffre/search]', (e as Error)?.message)
    throw error(503, 'recherche indisponible')
  }
}

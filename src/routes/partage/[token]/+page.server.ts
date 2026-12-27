import { error } from '@sveltejs/kit'
import type { PageServerLoad } from './$types'
import { findSharedEvent } from '$lib/server/share-store'
import { publicSummary } from '$lib/server/event-summary-service'
import { mediaId } from '$lib/server/share-token'
import { isVideoPath } from '$lib/slideshow'
import { heroDate } from '$lib/event-hero'

// Page publique : uniquement ce qui s'affiche. Ni chemin S3, ni identifiant d'évènement, ni auteur, ni GPS.
export const load: PageServerLoad = async ({ params, setHeaders }) => {
  setHeaders({ 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' })
  const ev = await findSharedEvent(params.token)
  if (!ev) throw error(404, 'gone')
  const media = ev.media.map((m) => ({ id: mediaId(params.token, m.path), video: isVideoPath(m.path) }))
  const cover = ev.media.findIndex((m) => m.path === ev.coverPath)
  return {
    token: params.token,
    range: heroDate(ev.dates.start, ev.dates.end),
    event: { names: { fr: ev.names.fr, kh: ev.names.kh }, dates: ev.dates, place: ev.place, emoji: ev.emoji },
    media,
    summary: await publicSummary(ev),
    cover: cover >= 0 ? media[cover].id : null,
  }
}

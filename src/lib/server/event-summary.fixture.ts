import type { SharedEvent } from './share-store'

const m = (path: string, takenAt: string | null = null) => ({ path, day: path.split('/').slice(0, 3).join('-'), takenAt })

/** Évènement d'exemple partagé par les tests du résumé. */
export const EVENT: SharedEvent = {
  id: 31, names: { fr: 'Balade', en: 'Stroll', kh: 'ការដើរលេង' }, dates: { start: '2026-12-26', end: '2026-12-26' },
  place: 'La Défense', emoji: null, color: 'peach', coverPath: '2026/12/26/b.jpg',
  media: [m('2026/12/26/a.jpg', '2026-12-26T09:10:00'), m('2026/12/26/b.jpg', '2026-12-26T15:00:00'), m('2026/12/26/c.mp4', '2026-12-26T16:00:00')],
}

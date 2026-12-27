// Contenu de l'archive d'un évènement : noms chronologiques et LISEZMOI bilingue. Pur.
import type { EventMediaItem, SharedEvent } from './share-store'

export const ZIP_MAX_BYTES = 2 * 1024 ** 3
export const ZIP_MAX_FILES = 5000

/** « AAAA-MM-JJ_HHMMSS_<n>.<ext> » ; sans heure de prise de vue : 000000. */
export function entryName(m: EventMediaItem, n: number, width: number): string {
  const stamp = m.takenAt ?? `${m.day}T00:00:00`
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(m.path)?.[1] ?? 'bin').toLowerCase()
  return `${stamp.slice(0, 10)}_${stamp.slice(11, 19).replaceAll(':', '')}_${String(n).padStart(width, '0')}.${ext}`
}

export const entryDate = (m: EventMediaItem) => new Date(`${m.takenAt ?? `${m.day}T00:00:00`}Z`)

export function readme(ev: SharedEvent, count: number, missing: number): string {
  const dates = ev.dates.start === ev.dates.end ? ev.dates.start : `${ev.dates.start} → ${ev.dates.end}`
  const lines = [
    'Chet & Lys — souvenir · ការចងចាំ',
    '',
    `Évènement : ${ev.names.fr}`,
    `ព្រឹត្តិការណ៍ ៖ ${ev.names.kh}`,
    `Date · កាលបរិច្ឆេទ : ${dates}`,
    ...(ev.place ? [`Lieu · ទីកន្លែង : ${ev.place}`] : []),
    `Fichiers · ឯកសារ : ${count}`,
    ...(missing ? [`Fichiers introuvables, non inclus · ឯកសាររកមិនឃើញ : ${missing}`] : []),
    '',
    'Les fichiers sont nommés AAAA-MM-JJ_HHMMSS_numéro, dans l’ordre chronologique.',
    'ឯកសារត្រូវបានដាក់ឈ្មោះតាមកាលបរិច្ឆេទ និងម៉ោង តាមលំដាប់ពេលវេលា។',
  ]
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

export function zipFileName(ev: SharedEvent): string {
  const slug = ev.names.fr.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40)
  return `${ev.dates.start}${slug ? `-${slug}` : ''}.zip`
}

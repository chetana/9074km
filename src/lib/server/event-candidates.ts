// Choix des médias libres à proposer (item 836). PUR : le store fournit les lignes déjà filtrées « sans évènement ».
import { distanceKm } from './trip-stages'
import type { CandidatesDTO } from '../event-candidates'

export const CANDIDATES_MAX = 60
export const NEAR_KM = 3

export interface CandidateRow { path: string; day: string; kind: 'image' | 'video'; lat: number | null; lng: number | null }
export interface Point { lat: number; lng: number }

/**
 * a) jour dans [start, end] (mêmes critères que « Ajouter par dates ») ;
 * b) sinon (la veille / le lendemain, fournis par le store) : GPS à 3 km au plus d'un repère, c.-à-d. d'une photo
 *    déjà dans l'évènement. `anchors` vide (pas de lieu ou pas de GPS) = règle (a) seule.
 */
export function pickCandidates(rows: CandidateRow[], start: string, end: string, anchors: Point[]): CandidatesDTO {
	const near = (r: CandidateRow) => r.lat !== null && r.lng !== null && anchors.some((a) => distanceKm(a.lat, a.lng, r.lat!, r.lng!) <= NEAR_KM)
	const inRange = (r: CandidateRow) => r.day >= start && r.day <= end
	const all = rows.filter((r) => inRange(r) || near(r))
	// Les jours de l'évènement d'abord : le plafond ne doit jamais les évincer au profit de la veille.
	all.sort((a, b) => Number(inRange(b)) - Number(inRange(a)) || a.day.localeCompare(b.day) || a.path.localeCompare(b.path))
	const kept = all.slice(0, CANDIDATES_MAX).sort((a, b) => a.day.localeCompare(b.day) || a.path.localeCompare(b.path))
	const days: CandidatesDTO['days'] = []
	for (const r of kept) {
		let d = days[days.length - 1]
		if (d?.day !== r.day) days.push((d = { day: r.day, photos: 0, videos: 0, paths: [] }))
		if (r.kind === 'video') d.videos++
		else d.photos++
		d.paths.push(r.path)
	}
	const videos = kept.filter((r) => r.kind === 'video').length
	return { total: all.length, photos: kept.length - videos, videos, paths: kept.map((r) => r.path), days }
}

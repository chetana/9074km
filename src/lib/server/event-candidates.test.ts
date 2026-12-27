import { describe, it, expect } from 'vitest'
import { pickCandidates, CANDIDATES_MAX, type CandidateRow } from './event-candidates'
import { isIgnored } from '../event-candidates'

const row = (day: string, n: string, o: Partial<CandidateRow> = {}): CandidateRow => ({ path: `${day.replaceAll('-', '/')}/${n}.jpg`, day, kind: 'image', lat: null, lng: null, ...o })
const PARIS = { lat: 48.8566, lng: 2.3522 }

describe('pickCandidates', () => {
	it('mêmes jours : compte par jour et par type ; hors plage sans GPS écarté', () => {
		const r = pickCandidates([row('2026-12-27', 'v', { kind: 'video' }), row('2026-12-26', 'b'), row('2026-12-26', 'a'), row('2026-12-28', 'x')], '2026-12-26', '2026-12-27', [])
		expect(r.total).toBe(3)
		expect([r.photos, r.videos]).toEqual([2, 1])
		expect(r.days.map((d) => [d.day, d.photos, d.videos])).toEqual([['2026-12-26', 2, 0], ['2026-12-27', 0, 1]])
		expect(r.paths).toEqual(['2026/12/26/a.jpg', '2026/12/26/b.jpg', '2026/12/27/v.jpg'])
	})
	it('GPS : la veille à moins de 3 km est proposée, pas au-delà, ni sans GPS, ni sans repère', () => {
		const rows = [row('2026-12-25', 'pres', { lat: 48.87, lng: 2.35 }), row('2026-12-25', 'loin', { lat: 48.9, lng: 2.35 }), row('2026-12-25', 'sansgps')]
		expect(pickCandidates(rows, '2026-12-26', '2026-12-26', [PARIS]).paths).toEqual(['2026/12/25/pres.jpg'])
		expect(pickCandidates(rows, '2026-12-26', '2026-12-26', []).total).toBe(0)
	})
	it('plafond : au plus 60 chemins, total conservé, les jours de l\'évènement passent avant la veille', () => {
		const eve = Array.from({ length: 10 }, (_, i) => row('2026-12-25', `v${i}`, PARIS))
		const inside = Array.from({ length: 58 }, (_, i) => row('2026-12-26', `p${String(i).padStart(3, '0')}`))
		const r = pickCandidates([...eve, ...inside], '2026-12-26', '2026-12-26', [PARIS])
		expect(r.total).toBe(68)
		expect(r.paths).toHaveLength(CANDIDATES_MAX)
		expect(r.days.map((d) => d.paths.length)).toEqual([2, 58])
	})
})

describe('isIgnored', () => {
	const ignored = { paths: ['a', 'b'], total: 2 }
	it('masquée tant que rien de nouveau ; revient sur un chemin inconnu ou un total en hausse', () => {
		expect(isIgnored({ paths: ['a', 'b'], total: 2 }, ignored)).toBe(true)
		expect(isIgnored({ paths: ['a'], total: 1 }, ignored)).toBe(true)
		expect(isIgnored({ paths: ['a', 'c'], total: 2 }, ignored)).toBe(false)
		expect(isIgnored({ paths: ['a', 'b'], total: 3 }, ignored)).toBe(false)
		expect(isIgnored({ paths: ['a'], total: 1 }, null)).toBe(false)
	})
})

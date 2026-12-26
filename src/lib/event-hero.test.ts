import { describe, it, expect } from 'vitest'
import { pickHeroPhotos, mediaCounts, videoTotalSeconds, formatDuration, dayChip, heroDate, randomPhoto } from './event-hero'

const day = (d: string, n: number) => Array.from({ length: n }, (_, i) => `2026/12/${d}/p${String(i).padStart(3, '0')}.jpg`)

describe('pickHeroPhotos', () => {
	it('couverture d’abord, 5 au plus, images seulement, jamais de doublon', () => {
		const paths = [...day('26', 20), ...day('27', 20), '2026/12/27/z.mp4']
		const r = pickHeroPhotos(paths, paths[3])
		expect(r[0]).toBe(paths[3])
		expect(r).toHaveLength(5)
		expect(new Set(r).size).toBe(5)
		expect(r.every((p) => p.endsWith('.jpg'))).toBe(true)
	})
	it('les plus récentes d’abord, sans rafales voisines', () => {
		const paths = day('26', 100)
		const idx = pickHeroPhotos(paths, null).map((p) => paths.indexOf(p))
		expect(idx[0]).toBe(99)
		for (const a of idx) for (const b of idx) if (a !== b) expect(Math.abs(a - b)).toBeGreaterThanOrEqual(10)
	})
	it('les réactions passent devant la récence', () => {
		const paths = day('26', 30)
		expect(pickHeroPhotos(paths, paths[29], { [paths[2]]: 3 })[1]).toBe(paths[2])
	})
	it('petit évènement : tout prendre ; couverture absente des médias ignorée', () => {
		expect(pickHeroPhotos(day('26', 3), '2020/01/01/x.jpg')).toHaveLength(3)
		expect(pickHeroPhotos(['2026/12/26/a.mp4'], null)).toEqual([])
	})
})

describe('compteurs et durée', () => {
	const paths = ['2026/12/26/a.jpg', '2026/12/26/b.mp4', '2026/12/26/c.mov']
	it('photos / vidéos', () => expect(mediaCounts(paths)).toEqual({ photos: 1, videos: 2 }))
	it('somme des durées seulement si toutes connues', () => {
		expect(videoTotalSeconds(paths, { '2026/12/26/b.mp4': 100 })).toBeNull()
		expect(videoTotalSeconds(paths, { '2026/12/26/b.mp4': 100, '2026/12/26/c.mov': 60 })).toBe(160)
		expect(videoTotalSeconds(['2026/12/26/a.jpg'], {})).toBeNull()
	})
	it('format', () => {
		expect(formatDuration(160)).toEqual({ fr: '2 min 40 s', kh: '2 នាទី 40 វិនាទី' })
		expect(formatDuration(45).fr).toBe('45 s')
		expect(formatDuration(120).fr).toBe('2 min')
		expect(formatDuration(3720).fr).toBe('1 h 2 min')
	})
})

describe('jours', () => {
	it('chip courte', () => expect(dayChip('2026-12-26')).toEqual({ fr: '26 déc', kh: '26 ធ្នូ' }))
	it('date du hero : jour de semaine pour un seul jour, plage sinon', () => {
		expect(heroDate('2026-12-26', '2026-12-26')).toEqual({ fr: '26 décembre 2026 · samedi', kh: '26 ធ្នូ 2026 · សៅរ៍' })
		expect(heroDate('2026-12-26', '2026-12-27').fr).toBe('26–27 décembre 2026')
	})
})

describe('randomPhoto', () => {
	const p = day('26', 3)
	it('photos seulement, évite la précédente', () => {
		expect(randomPhoto(['2026/12/26/a.mp4'], null)).toBeNull()
		for (let i = 0; i < 20; i++) expect(randomPhoto(p, p[0], () => i / 20)).not.toBe(p[0])
		expect(randomPhoto([p[0]], p[0])).toBe(p[0])
	})
})

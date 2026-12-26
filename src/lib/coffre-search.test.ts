import { describe, it, expect } from 'vitest'
import { foldText, parseQuery, eventMatches, highlight, filterMedia, mediaKindCounts } from './coffre-search'

const ev = (fr: string, start: string, end = start, o: { kh?: string; en?: string; place?: string | null } = {}) => ({
	names: { fr, en: o.en ?? fr, kh: o.kh ?? fr }, place: o.place ?? null, dates: { start, end },
})
const NOEL = ev('Noël à Paris', '2025-12-24', '2025-12-26', { kh: 'បុណ្យណូអែល', en: 'Christmas', place: 'Paris' })
const DEFENSE = ev('Tour à La Défense', '2026-12-26', '2026-12-26', { place: 'Défense' })
const find = (q: string, e = NOEL) => eventMatches(e, parseQuery(q))

describe('foldText', () => {
	it('ignore casse et accents, y compris en forme décomposée, sans abîmer le khmer', () => {
		expect(foldText('NOËL Défense')).toBe('noel defense')
		expect(foldText('Noe\u0308l')).toBe('noel')
		expect(foldText('បុណ្យណូអែល ២៦')).toBe('បុណ្យណូអែល 26')
	})
})

describe('parseQuery', () => {
	it.each([
		['2026-12-26', { year: 2026, month: 12, day: 26 }],
		['26/12/2026', { year: 2026, month: 12, day: 26 }],
		['26.12.2026', { year: 2026, month: 12, day: 26 }],
		['26/12', { month: 12, day: 26 }],
		['2026-12', { year: 2026, month: 12 }],
		['26', { day: 26 }],
		['1er', { day: 1 }],
	])('%s est une date', (q, date) => {
		expect(parseQuery(q)).toEqual([{ text: null, ...date }])
	})
	it.each([['décembre', 12], ['dec', 12], ['Déc.', 12], ['december', 12], ['juil', 7], ['ធ្នូ', 12]])('%s est un mois (ou du texte)', (q, month) => {
		expect(parseQuery(q)[0]).toMatchObject({ month })
		expect(parseQuery(q)[0].text).not.toBeNull()
	})
	it('une année reste aussi du texte ; un préfixe ambigu ou un nombre hors date reste du texte', () => {
		expect(parseQuery('2026')).toEqual([{ text: '2026', year: 2026 }])
		expect(parseQuery('jui')).toEqual([{ text: 'jui' }])
		expect(parseQuery('45')).toEqual([{ text: '45' }])
		expect(parseQuery('31/13/2026')).toEqual([{ text: '31/13/2026' }])
		expect(parseQuery('   ')).toEqual([])
	})
})

describe('eventMatches', () => {
	it('par nom (3 langues), lieu, sans accents', () => {
		for (const q of ['noel', 'NOËL', 'christmas', 'ណូអែល', 'paris']) expect(find(q)).toBe(true)
		expect(find('defense', DEFENSE)).toBe(true)
		expect(find('lyon')).toBe(false)
	})
	it('par date couverte par l’évènement', () => {
		for (const q of ['26', 'décembre', 'dec 2025', '2025-12-26', '26/12/2025', '25 décembre 2025']) expect(find(q), q).toBe(true)
		for (const q of ['27', 'novembre', '2027', '2026-12-26', 'dec 2026']) expect(find(q), q).toBe(false)
	})
	it('les termes de date doivent tomber sur le même jour', () => {
		const e = ev('Voyage', '2026-11-28', '2026-12-03')
		expect(find('28 novembre', e)).toBe(true)
		expect(find('28 décembre', e)).toBe(false)
	})
	it('tous les mots doivent correspondre ; « mars » trouve aussi Marseille en cours de frappe', () => {
		expect(find('noel lyon')).toBe(false)
		expect(find('noel 2025')).toBe(true)
		expect(find('mar', ev('Plage', '2026-07-01', '2026-07-01', { place: 'Marseille' }))).toBe(true)
	})
})

describe('highlight', () => {
	it('surligne sans tenir compte des accents et garde le texte d’origine', () => {
		expect(highlight('Noël à Paris', 'noel par')).toEqual([
			{ t: 'Noël', hit: true }, { t: ' à ', hit: false }, { t: 'Par', hit: true }, { t: 'is', hit: false },
		])
	})
	it('gère le texte décomposé et les recherches vides', () => {
		expect(highlight('Noe\u0308l', 'noel')).toEqual([{ t: 'Noe\u0308l', hit: true }])
		expect(highlight('Lyon', '')).toEqual([{ t: 'Lyon', hit: false }])
	})
})

describe('filterMedia', () => {
	const paths = ['2026/10/10/a.jpg', '2026/10/10/b.mp4', '2026/10/11/c.HEIC']
	it('filtre par type et trie par jour puis nom', () => {
		expect(filterMedia(paths, 'all', 'asc')).toEqual(paths)
		expect(filterMedia(paths, 'all', 'desc')).toEqual([...paths].reverse())
		expect(filterMedia(paths, 'image', 'asc')).toEqual(['2026/10/10/a.jpg', '2026/10/11/c.HEIC'])
		expect(filterMedia(paths, 'video', 'desc')).toEqual(['2026/10/10/b.mp4'])
		expect(mediaKindCounts(paths)).toEqual({ all: 3, image: 2, video: 1 })
	})
})

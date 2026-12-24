import { describe, it, expect } from 'vitest'
import { formatGiftDate, giverLabel, giftTitles, buildGiftSlots, clampSlotIndex, giftDateFromExif, KIND_TONE, KIND_LABEL } from './gifts-ui'
import { injectExif, type ExifData } from './exif'
import { loadExif } from './upload-exif'
import type { GiftDTO } from './gifts-types'
import { G } from './gifts-i18n'

const g = (o: Partial<GiftDTO> = {}): GiftDTO => ({
	id: 1, dateStart: '2026-12-24', title: 'Les tasses de Noël', titleKh: 'ពែងបុណ្យណូអែល',
	story: null, storyKh: null, giver: 'nous', giverLabel: null, kind: 'cadeau', media: [], ...o,
})

describe('formatGiftDate', () => {
	it('français et khmer, repère de mois', () => {
		expect(formatGiftDate('2026-12-24')).toEqual({
			fr: '24 décembre 2026', kh: '24 ធ្នូ 2026', monthKey: '2026-12', monthFr: 'Décembre 2026', monthKh: 'ធ្នូ 2026',
		})
		expect(formatGiftDate('2026-10-29')).toMatchObject({ fr: '29 octobre 2026', monthKey: '2026-10' })
	})
})

describe('giverLabel', () => {
	it('Chetana / Lys / nous', () => {
		expect(giverLabel(g({ giver: 'chetana' }))).toEqual(G.giverChetana)
		expect(giverLabel(g({ giver: 'lys' }))).toEqual(G.giverLys)
		expect(giverLabel(g({ giver: 'nous' }))).toEqual(G.giverNous)
	})
	it('autres : nom libre « Kevin & Barbara », sinon libellé générique', () => {
		expect(giverLabel(g({ giver: 'autres', giverLabel: 'Kevin & Barbara' }))).toEqual({ fr: 'De Kevin & Barbara', kh: 'ពី Kevin & Barbara' })
		expect(giverLabel(g({ giver: 'autres', giverLabel: null }))).toEqual(G.giverAutres)
		expect(giverLabel(g({ giver: 'autres', giverLabel: '   ' }))).toEqual(G.giverAutres)
	})
})

describe('giftTitles', () => {
	it('lecteur FR : titre FR puis khmer ; lecteur kh : khmer puis FR', () => {
		expect(giftTitles(g(), 'fr')).toEqual({ primary: 'Les tasses de Noël', primaryLang: 'fr', secondary: 'ពែងបុណ្យណូអែល', secondaryLang: 'km' })
		expect(giftTitles(g(), 'kh')).toEqual({ primary: 'ពែងបុណ្យណូអែល', primaryLang: 'km', secondary: 'Les tasses de Noël', secondaryLang: 'fr' })
	})
	it('sans titre khmer ou titre identique : pas de doublon', () => {
		expect(giftTitles(g({ titleKh: null }), 'fr')).toEqual({ primary: 'Les tasses de Noël', primaryLang: 'fr', secondary: null, secondaryLang: null })
		expect(giftTitles(g({ titleKh: 'Les tasses de Noël' }), 'fr').secondary).toBeNull()
		expect(giftTitles(g({ titleKh: null }), 'kh')).toEqual({ primary: 'Les tasses de Noël', primaryLang: 'fr', secondary: null, secondaryLang: null })
	})
})

describe('buildGiftSlots', () => {
	it('trie date ASC puis id ASC et pose un repère de mois sur le premier de chaque mois', () => {
		const slots = buildGiftSlots([
			g({ id: 3, dateStart: '2026-12-24' }),
			g({ id: 1, dateStart: '2026-10-29' }),
			g({ id: 4, dateStart: '2026-12-03' }),
			g({ id: 2, dateStart: '2026-12-03' }),
		])
		expect(slots.map((s) => s.gift.id)).toEqual([1, 2, 4, 3])
		expect(slots.map((s) => s.showMonth)).toEqual([true, true, false, false])
		expect(slots[0].monthFr).toBe('Octobre 2026')
		expect(slots[1].monthKh).toBe('ធ្នូ 2026')
	})
	it('liste vide', () => {
		expect(buildGiftSlots([])).toEqual([])
	})
})

describe('clampSlotIndex & constantes', () => {
	it('borne l’index entre 0 et n-1', () => {
		expect(clampSlotIndex(-3, 5)).toBe(0)
		expect(clampSlotIndex(9, 5)).toBe(4)
		expect(clampSlotIndex(2.4, 5)).toBe(2)
		expect(clampSlotIndex(0, 0)).toBe(0)
	})
	it('tons de badge distincts et labels bilingues', () => {
		expect(KIND_TONE).toEqual({ attention: 'sun', cadeau: 'leaf', souvenir: 'terra' })
		expect(KIND_LABEL.attention).toEqual({ fr: 'Petite attention', kh: 'ការយកចិត្តទុកដាក់' })
		expect(KIND_LABEL.cadeau.fr).toBe('Cadeau')
	})
})

describe('giftDateFromExif (préremplissage de la date du cadeau)', () => {
	const ex = (takenAt: string | null): ExifData => ({
		takenAt, offset: null, lat: null, lng: null, make: null, model: null, orientation: null,
	})
	const f = (name: string, type = 'image/jpeg') => new File(['x'], name, { type })

	it('EXIF présente : DateTimeOriginal de la première photo qui en a une (heure murale, sans décalage)', async () => {
		const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
		const withExif = new File(
			[injectExif(jpeg, { ...ex('2026-11-19T20:15:00'), offset: '+01:00' }) as BlobPart],
			'eiffel.jpg',
			{ type: 'image/jpeg' },
		)
		const without = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'tasses.png', { type: 'image/png' })
		const load = await loadExif([without, withExif])
		expect(load.failed).toEqual([])
		expect(giftDateFromExif([without, withExif], load.map)).toBe('2026-11-19')
		// Plusieurs photos avec EXIF : on garde la première dans l'ordre de sélection.
		const a = f('a.jpg'), b = f('b.jpg')
		const map = new Map<File, ExifData | null>([[a, ex('2026-11-17T21:00:00')], [b, ex('2026-11-19T20:15:00')]])
		expect(giftDateFromExif([a, b], map)).toBe('2026-11-17')
	})

	it('EXIF absente (ou sans date) : null, la date reste à saisir', async () => {
		const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'photo.png', { type: 'image/png' })
		const load = await loadExif([png])
		expect(load.failed).toEqual([])
		expect(giftDateFromExif([png], load.map)).toBeNull()
		const a = f('a.jpg'), b = f('b.jpg')
		expect(giftDateFromExif([a, b], new Map())).toBeNull()
		expect(giftDateFromExif([a, b], new Map([[a, null], [b, ex(null)]]))).toBeNull()
		expect(giftDateFromExif([], new Map())).toBeNull()
	})
})

import { describe, it, expect } from 'vitest'
import {
	parseCreateGift, parsePatchGift, parseGiftSignUpload, parseGiftMedia, parseTitle, parseOptionalStory,
	GIFT_MEDIA_MAX, GIFT_STORY_MAX, MAX_GIFT_UPLOAD_BYTES,
} from './gifts-validate'
import { parseMediaBatch } from './events-validate'

const valid = {
	dateStart: '2026-12-24',
	title: 'Les tasses de Noël',
	titleKh: 'ពែងបុណ្យណូអែល',
	story: 'On les a choisies ensemble.',
	storyKh: 'យើងបានជ្រើសរើសវាជាមួយគ្នា',
	giver: 'nous',
	giverLabel: null,
	kind: 'cadeau',
	media: ['cadeaux/2026/12/24/a.jpg', 'cadeaux/2026/12/24/b.png'],
}

describe('parseCreateGift', () => {
	it('accepte un cadeau complet et normalise les champs optionnels', () => {
		const r = parseCreateGift({ ...valid, title: '  Les tasses  ', media: [...valid.media, valid.media[0]] })
		expect(r.ok && r.value).toEqual({ ...valid, title: 'Les tasses' })
	})
	it('valeurs par défaut : giver nous, kind cadeau, champs optionnels null, media vide', () => {
		const r = parseCreateGift({ dateStart: '2026-11-02', title: 'Bracelet' })
		expect(r.ok && r.value).toEqual({
			dateStart: '2026-11-02', title: 'Bracelet', titleKh: null, story: null, storyKh: null,
			giver: 'nous', giverLabel: null, kind: 'cadeau', media: [],
		})
	})
	it('rejette un corps non objet, un champ inconnu, un titre vide/trop long', () => {
		expect(parseCreateGift(null).ok).toBe(false)
		expect(parseCreateGift([]).ok).toBe(false)
		expect(parseCreateGift({ ...valid, extra: 1 }).ok).toBe(false)
		expect(parseCreateGift({ ...valid, title: '' }).ok).toBe(false)
		expect(parseCreateGift({ ...valid, title: 'a'.repeat(101) }).ok).toBe(false)
		expect(parseTitle('a\nb').ok).toBe(false)
	})
	it('rejette une date invalide', () => {
		expect(parseCreateGift({ ...valid, dateStart: '2026-02-31' }).ok).toBe(false)
		expect(parseCreateGift({ ...valid, dateStart: '2026-12-24T00:00:00Z' }).ok).toBe(false)
	})
	it('giver et kind limités aux valeurs connues', () => {
		for (const g of ['chetana', 'lys', 'nous', 'autres']) expect(parseCreateGift({ ...valid, giver: g }).ok).toBe(true)
		expect(parseCreateGift({ ...valid, giver: 'kevin' }).ok).toBe(false)
		for (const k of ['attention', 'cadeau', 'souvenir']) expect(parseCreateGift({ ...valid, kind: k }).ok).toBe(true)
		expect(parseCreateGift({ ...valid, kind: 'truc' }).ok).toBe(false)
	})
	it('story multi-ligne normalisée CRLF, contrôles refusés, plafond 1000 points de code', () => {
		const r = parseCreateGift({ ...valid, story: 'ligne 1\r\nligne 2' })
		expect(r.ok && r.value.story).toBe('ligne 1\nligne 2')
		expect(parseOptionalStory('a\u0000b', 'story').ok).toBe(false)
		expect(parseCreateGift({ ...valid, story: 'a'.repeat(GIFT_STORY_MAX) }).ok).toBe(true)
		expect(parseCreateGift({ ...valid, story: 'a'.repeat(GIFT_STORY_MAX + 1) }).ok).toBe(false)
	})
	it('media : seulement sous cadeaux/, images jpg/png/webp, plafond, dédoublonné', () => {
		expect(parseGiftMedia(['cadeaux/2026/12/24/a.jpeg', 'cadeaux/2026/12/24/a.jpeg'])).toEqual({ ok: true, value: ['cadeaux/2026/12/24/a.jpeg'] })
		for (const bad of [
			['2026/12/24/a.jpg'], ['chat/2026/12/24/a.jpg'], ['cadeaux/2026/12/24/a.svg'],
			['cadeaux/2026/12/24/a.gif'], ['cadeaux/2026/12/24/../a.jpg'], [42], 'nope',
			Array.from({ length: GIFT_MEDIA_MAX + 1 }, (_, i) => `cadeaux/2026/12/24/${i}.jpg`),
		]) expect(parseGiftMedia(bad).ok, JSON.stringify(bad)).toBe(false)
		expect(parseGiftMedia([])).toEqual({ ok: true, value: [] })
	})
	it('les photos cadeaux ne peuvent jamais être indexées comme photos du coffre', () => {
		const r = parseMediaBatch({ items: [{ path: 'cadeaux/2026/12/24/a.jpg' }] })
		expect(r.ok).toBe(false)
	})
})

describe('parsePatchGift', () => {
	it('accepte un patch partiel, y compris remise à null des champs optionnels', () => {
		expect(parsePatchGift({ title: 'Nouveau titre' })).toEqual({ ok: true, value: { title: 'Nouveau titre' } })
		expect(parsePatchGift({ titleKh: null, story: '', media: [] })).toEqual({
			ok: true, value: { titleKh: null, story: null, media: [] },
		})
		expect(parsePatchGift({ giver: 'autres', giverLabel: 'Kevin & Barbara' }).ok).toBe(true)
	})
	it('rejette un patch vide, un champ inconnu, un titre null, une date invalide', () => {
		expect(parsePatchGift({}).ok).toBe(false)
		expect(parsePatchGift({ foo: 1 }).ok).toBe(false)
		expect(parsePatchGift({ title: null }).ok).toBe(false)
		expect(parsePatchGift({ dateStart: 'nope' }).ok).toBe(false)
		expect(parsePatchGift({ media: ['2026/12/24/a.jpg'] }).ok).toBe(false)
	})
})

describe('parseGiftSignUpload', () => {
	it('accepte un chemin cadeaux/ + contentType image + taille plafonnée', () => {
		expect(parseGiftSignUpload({ path: 'cadeaux/2026/12/24/uuid.jpg', contentType: 'image/jpeg', size: 12345 })).toEqual({
			ok: true, value: { path: 'cadeaux/2026/12/24/uuid.jpg', contentType: 'image/jpeg', size: 12345 },
		})
		expect(parseGiftSignUpload({ path: 'cadeaux/2026/12/24/uuid.webp', contentType: 'image/webp' }).ok).toBe(true)
		expect(parseGiftSignUpload({ path: 'cadeaux/2026/12/24/uuid.png', contentType: 'image/png' }).ok).toBe(true)
	})
	it('refuse les chemins hors cadeaux/, hors image, dates impossibles, types non image, tailles invalides', () => {
		for (const body of [
			{ path: '2026/12/24/uuid.jpg', contentType: 'image/jpeg' },
			{ path: 'cadeaux/2026/02/31/uuid.jpg', contentType: 'image/jpeg' },
			{ path: 'cadeaux/2026/12/24/uuid.svg', contentType: 'image/svg+xml' },
			{ path: 'cadeaux/2026/12/24/uuid.txt', contentType: 'text/plain' },
			{ path: 'cadeaux/2026/12/24/uuid.jpg', contentType: 'image/gif' },
			{ path: 'cadeaux/2026/12/24/uuid.jpg', contentType: 'image/jpeg', size: 0 },
			{ path: 'cadeaux/2026/12/24/uuid.jpg', contentType: 'image/jpeg', size: MAX_GIFT_UPLOAD_BYTES + 1 },
			{ path: 'cadeaux/2026/12/24/uuid.jpg', contentType: 'image/jpeg', size: 1.5 },
			{ path: 'cadeaux/2026/12/24/uuid.jpg', contentType: 'image/jpeg', extra: true },
		]) expect(parseGiftSignUpload(body).ok, JSON.stringify(body)).toBe(false)
		expect(parseGiftSignUpload(null).ok).toBe(false)
	})
})

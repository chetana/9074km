// Validation pure des corps de requête des cadeaux (sans zod). Longueurs en points de code (le khmer
// empile des diacritiques : `.length` UTF-16 serait trompeur).
import { isValidGiftPath } from './coffre-path'
import { isValidDate } from './events-validate'

export const GIVERS = ['chetana', 'lys', 'nous', 'autres'] as const
export type Giver = (typeof GIVERS)[number]

export const GIFT_KINDS = ['attention', 'cadeau', 'souvenir'] as const
export type GiftKind = (typeof GIFT_KINDS)[number]

export const GIFT_TITLE_MAX = 100
export const GIFT_TITLE_KH_MAX = 120
export const GIFT_STORY_MAX = 1000
export const GIFT_GIVER_LABEL_MAX = 80
export const GIFT_MEDIA_MAX = 20

const GIFT_IMAGE_EXT = /\.(jpe?g|png|webp)$/i
const INT_MAX = 2147483647

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

export interface CreateGiftInput {
	dateStart: string
	title: string
	titleKh: string | null
	story: string | null
	storyKh: string | null
	giver: Giver
	giverLabel: string | null
	kind: GiftKind
	media: string[]
}

export interface PatchGiftInput {
	dateStart?: string
	title?: string
	titleKh?: string | null
	story?: string | null
	storyKh?: string | null
	giver?: Giver
	giverLabel?: string | null
	kind?: GiftKind
	media?: string[]
}

const cpLen = (s: string) => Array.from(s).length
// eslint-disable-next-line no-control-regex
const CONTROL_LINE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/
// eslint-disable-next-line no-control-regex
const CONTROL_STORY = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/

function isPlainObject(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function noUnknownKeys(body: Record<string, unknown>, allowed: string[]): string | null {
	for (const k of Object.keys(body)) if (!allowed.includes(k)) return `unknown field: ${k}`
	return null
}

/** Texte d'une ligne : NFC, trim, sans caractère de contrôle (donc ni \n ni \t). */
export function cleanLine(v: unknown): string | null {
	if (typeof v !== 'string') return null
	const s = v.normalize('NFC').trim()
	if (CONTROL_LINE.test(s)) return null
	return s
}

/** Texte libre (histoire) : multi-ligne autorisée, fins de ligne normalisées en \n, autres contrôles refusés. */
export function cleanText(v: unknown): string | null {
	if (typeof v !== 'string') return null
	const s = v.replace(/\r\n?/g, '\n').normalize('NFC').trim()
	if (CONTROL_STORY.test(s)) return null
	return s
}

export function parseTitle(v: unknown, field = 'title'): Result<string> {
	const s = cleanLine(v)
	if (s === null) return fail(`${field} must be a single-line string`)
	const n = cpLen(s)
	if (n < 1) return fail(`${field} is required`)
	if (n > GIFT_TITLE_MAX) return fail(`${field} too long (max ${GIFT_TITLE_MAX})`)
	return { ok: true, value: s }
}

export function parseOptionalLine(v: unknown, field: string, max: number): Result<string | null> {
	if (v === null || v === undefined) return { ok: true, value: null }
	const s = cleanLine(v)
	if (s === null) return fail(`${field} must be a single-line string`)
	if (s === '') return { ok: true, value: null }
	if (cpLen(s) > max) return fail(`${field} too long (max ${max})`)
	return { ok: true, value: s }
}

export function parseOptionalStory(v: unknown, field: string): Result<string | null> {
	if (v === null || v === undefined) return { ok: true, value: null }
	const s = cleanText(v)
	if (s === null) return fail(`${field} must be a string`)
	if (s === '') return { ok: true, value: null }
	if (cpLen(s) > GIFT_STORY_MAX) return fail(`${field} too long (max ${GIFT_STORY_MAX})`)
	return { ok: true, value: s }
}

export function parseGiver(v: unknown): Result<Giver> {
	if (typeof v === 'string' && (GIVERS as readonly string[]).includes(v)) return { ok: true, value: v as Giver }
	return fail(`giver must be one of ${GIVERS.join(', ')}`)
}

export function parseKind(v: unknown): Result<GiftKind> {
	if (typeof v === 'string' && (GIFT_KINDS as readonly string[]).includes(v)) return { ok: true, value: v as GiftKind }
	return fail(`kind must be one of ${GIFT_KINDS.join(', ')}`)
}

export function parseGiftDate(v: unknown, field = 'dateStart'): Result<string> {
	if (!isValidDate(v)) return fail(`${field} must be a valid date YYYY-MM-DD`)
	return { ok: true, value: v }
}

/** Chemins de photos cadeaux : dédoublonnés (ordre conservé = 1re = couverture), chacun sous `cadeaux/`. */
export function parseGiftMedia(v: unknown, field = 'media'): Result<string[]> {
	if (!Array.isArray(v)) return fail(`${field} must be an array`)
	if (v.length > GIFT_MEDIA_MAX) return fail(`${field}: max ${GIFT_MEDIA_MAX} paths`)
	const seen = new Set<string>()
	for (const p of v) {
		if (typeof p !== 'string' || p.length > 500) return fail(`${field}: invalid path`)
		if (!isValidGiftPath(p) || !GIFT_IMAGE_EXT.test(p)) return fail(`${field}: invalid path`)
		seen.add(p)
	}
	return { ok: true, value: [...seen] }
}

export function parseGiftId(s: unknown): number | null {
	if (typeof s !== 'string' || !/^[1-9]\d{0,9}$/.test(s)) return null
	const n = Number(s)
	return n <= INT_MAX ? n : null
}

const CREATE_KEYS = ['dateStart', 'title', 'titleKh', 'story', 'storyKh', 'giver', 'giverLabel', 'kind', 'media']

export function parseCreateGift(body: unknown): Result<CreateGiftInput> {
	if (!isPlainObject(body)) return fail('body must be an object')
	const unk = noUnknownKeys(body, CREATE_KEYS)
	if (unk) return fail(unk)

	const date = parseGiftDate(body.dateStart)
	if (!date.ok) return date
	const title = parseTitle(body.title)
	if (!title.ok) return title
	const titleKh = parseOptionalLine(body.titleKh, 'titleKh', GIFT_TITLE_KH_MAX)
	if (!titleKh.ok) return titleKh
	const story = parseOptionalStory(body.story, 'story')
	if (!story.ok) return story
	const storyKh = parseOptionalStory(body.storyKh, 'storyKh')
	if (!storyKh.ok) return storyKh
	const giver = body.giver === undefined ? ({ ok: true, value: 'nous' } as Result<Giver>) : parseGiver(body.giver)
	if (!giver.ok) return giver
	const giverLabel = parseOptionalLine(body.giverLabel, 'giverLabel', GIFT_GIVER_LABEL_MAX)
	if (!giverLabel.ok) return giverLabel
	const kind = body.kind === undefined ? ({ ok: true, value: 'cadeau' } as Result<GiftKind>) : parseKind(body.kind)
	if (!kind.ok) return kind
	let media: string[] = []
	if (body.media !== undefined) {
		const m = parseGiftMedia(body.media)
		if (!m.ok) return m
		media = m.value
	}
	return {
		ok: true,
		value: {
			dateStart: date.value,
			title: title.value,
			titleKh: titleKh.value,
			story: story.value,
			storyKh: storyKh.value,
			giver: giver.value,
			giverLabel: giverLabel.value,
			kind: kind.value,
			media,
		},
	}
}

const PATCH_KEYS = ['dateStart', 'title', 'titleKh', 'story', 'storyKh', 'giver', 'giverLabel', 'kind', 'media']

export function parsePatchGift(body: unknown): Result<PatchGiftInput> {
	if (!isPlainObject(body)) return fail('body must be an object')
	const unk = noUnknownKeys(body, PATCH_KEYS)
	if (unk) return fail(unk)
	const out: PatchGiftInput = {}

	if (body.dateStart !== undefined) {
		const d = parseGiftDate(body.dateStart)
		if (!d.ok) return d
		out.dateStart = d.value
	}
	if (body.title !== undefined) {
		const t = parseTitle(body.title)
		if (!t.ok) return t
		out.title = t.value
	}
	if (body.titleKh !== undefined) {
		const t = parseOptionalLine(body.titleKh, 'titleKh', GIFT_TITLE_KH_MAX)
		if (!t.ok) return t
		out.titleKh = t.value
	}
	if (body.story !== undefined) {
		const s = parseOptionalStory(body.story, 'story')
		if (!s.ok) return s
		out.story = s.value
	}
	if (body.storyKh !== undefined) {
		const s = parseOptionalStory(body.storyKh, 'storyKh')
		if (!s.ok) return s
		out.storyKh = s.value
	}
	if (body.giver !== undefined) {
		const g = parseGiver(body.giver)
		if (!g.ok) return g
		out.giver = g.value
	}
	if (body.giverLabel !== undefined) {
		const g = parseOptionalLine(body.giverLabel, 'giverLabel', GIFT_GIVER_LABEL_MAX)
		if (!g.ok) return g
		out.giverLabel = g.value
	}
	if (body.kind !== undefined) {
		const k = parseKind(body.kind)
		if (!k.ok) return k
		out.kind = k.value
	}
	if (body.media !== undefined) {
		const m = parseGiftMedia(body.media)
		if (!m.ok) return m
		out.media = m.value
	}
	if (Object.keys(out).length === 0) return fail('nothing to update')
	return { ok: true, value: out }
}

/** Corps de POST /api/coffre/gifts/sign-upload : path sous `cadeaux/`, contentType image, taille plafonnée. */
export const GIFT_UPLOAD_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_GIFT_UPLOAD_BYTES = 12_000_000

export interface GiftSignUploadInput {
	path: string
	contentType: (typeof GIFT_UPLOAD_CONTENT_TYPES)[number]
	size: number | null
}

export function parseGiftSignUpload(body: unknown): Result<GiftSignUploadInput> {
	if (!isPlainObject(body)) return fail('body must be an object')
	const unk = noUnknownKeys(body, ['path', 'contentType', 'size'])
	if (unk) return fail(unk)
	if (typeof body.path !== 'string' || !isValidGiftPath(body.path) || !GIFT_IMAGE_EXT.test(body.path)) {
		return fail('path must be a cadeaux/YYYY/MM/DD/image path')
	}
	const [y, m, d] = body.path.split('/').slice(1, 4)
	if (!isValidDate(`${y}-${m}-${d}`)) return fail('path must contain a valid date')
	if (typeof body.contentType !== 'string' || !(GIFT_UPLOAD_CONTENT_TYPES as readonly string[]).includes(body.contentType)) {
		return fail(`contentType must be one of ${GIFT_UPLOAD_CONTENT_TYPES.join(', ')}`)
	}
	let size: number | null = null
	if (body.size !== undefined && body.size !== null) {
		if (typeof body.size !== 'number' || !Number.isInteger(body.size) || body.size < 1) return fail('size must be a positive integer')
		if (body.size > MAX_GIFT_UPLOAD_BYTES) return fail(`size too large (max ${MAX_GIFT_UPLOAD_BYTES} bytes)`)
		size = body.size
	}
	return {
		ok: true,
		value: { path: body.path, contentType: body.contentType as GiftSignUploadInput['contentType'], size },
	}
}

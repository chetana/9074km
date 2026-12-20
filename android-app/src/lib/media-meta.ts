// Extraction EXIF tolérante + construction du lot /api/coffre/media et fusion meta.json.
export interface ParsedExif {
	dateTimeOriginal: string | null
	offset: string | null
	lat: number | null
	lng: number | null
	make: string | null
	model: string | null
}

export interface MediaItemInput {
	path: string
	size: number
	takenAt?: string
	takenOffset?: string
	lat?: number
	lng?: number
	make?: string
	model?: string
}

const INT_MAX = 2147483647

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function pick(obj: Record<string, unknown>, names: string[]): unknown {
	const lower = new Map(Object.keys(obj).map((k) => [k.toLowerCase(), k]))
	for (const name of names) {
		const k = lower.get(name.toLowerCase())
		if (k !== undefined && obj[k] !== undefined && obj[k] !== null) return obj[k]
	}
	return undefined
}

function num(v: unknown): number | null {
	if (typeof v === 'number' && Number.isFinite(v)) return v
	if (typeof v === 'string') {
		const m = /-?\d+(?:\.\d+)?/.exec(v)
		if (m) {
			const n = Number(m[0])
			return Number.isFinite(n) ? n : null
		}
	}
	return null
}

function dmsToDecimal(v: unknown): number | null {
	if (Array.isArray(v) && v.length >= 1) {
		const parts = v.map((x) => {
			if (typeof x === 'number') return x
			if (typeof x === 'string') {
				const [a, b] = x.split('/').map(Number)
				return Number.isFinite(b) && b !== 0 ? a / b : Number(a)
			}
			return NaN
		})
		if (parts.some((x) => !Number.isFinite(x))) return null
		return (parts[0] ?? 0) + (parts[1] ?? 0) / 60 + (parts[2] ?? 0) / 3600
	}
	if (typeof v === 'string' && /[°'\s]/.test(v) && !/^[+-]?\d+(?:\.\d+)?$/.test(v.trim())) {
		const nums = v.match(/\d+(?:\.\d+)?/g)?.map(Number)
		if (nums && nums.length >= 1) return nums[0] + (nums[1] ?? 0) / 60 + (nums[2] ?? 0) / 3600
	}
	return num(v)
}

function ref(v: unknown): string | null {
	return typeof v === 'string' ? v.trim().toUpperCase() : null
}

function validCoord(lat: number | null, lng: number | null): [number | null, number | null] {
	if (lat === null || lng === null) return [null, null]
	if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return [null, null]
	return [lat, lng]
}

function stringShort(v: unknown, max = 64): string | null {
	if (typeof v !== 'string') return null
	const s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim()
	return s ? s.slice(0, max) : null
}

/** Lit une carte EXIF MediaStore/iOS (formes variées) + fallback localisation, sans jamais lever. */
export function parseExifMap(raw: unknown, location?: { latitude?: number; longitude?: number } | null): ParsedExif {
	const out: ParsedExif = { dateTimeOriginal: null, offset: null, lat: null, lng: null, make: null, model: null }
	try {
		const r = isRecord(raw) ? raw : {}
		const nested = isRecord(r.exif) ? r.exif : r
		const tiff = isRecord(r.TIFF) ? r.TIFF : nested
		const gps = isRecord(r.GPS) ? r.GPS : nested
		const dto = pick(tiff, ['DateTimeOriginal', 'DateTime', 'DateTimeDigitized']) ?? pick(r, ['DateTimeOriginal', 'creationTime'])
		if (typeof dto === 'string') out.dateTimeOriginal = dto
		else if (typeof dto === 'number') out.dateTimeOriginal = new Date(dto < 1e11 ? dto * 1000 : dto).toISOString().slice(0, 19).replace('T', ' ')
		out.offset = stringShort(pick(nested, ['OffsetTimeOriginal', 'OffsetTime']), 8)

		out.make = stringShort(pick(r, ['Make']) ?? pick(tiff, ['Make']), 64)
		out.model = stringShort(pick(r, ['Model']) ?? pick(tiff, ['Model']), 64)

		let lat = dmsToDecimal(pick(gps, ['GPSLatitude', 'Latitude']) ?? pick(r, ['latitude']))
		let lng = dmsToDecimal(pick(gps, ['GPSLongitude', 'Longitude']) ?? pick(r, ['longitude']))
		const latRef = ref(pick(gps, ['GPSLatitudeRef']) ?? pick(r, ['latitudeRef']))
		const lngRef = ref(pick(gps, ['GPSLongitudeRef']) ?? pick(r, ['longitudeRef']))
		if (lat !== null && latRef === 'S') lat = -Math.abs(lat)
		if (lng !== null && lngRef === 'W') lng = -Math.abs(lng)
		if (lat === null || lng === null) {
			const locLat = num(location?.latitude)
			const locLng = num(location?.longitude)
			if (locLat !== null && locLng !== null) {
				lat = locLat
				lng = locLng
			}
		}
		;[out.lat, out.lng] = validCoord(lat, lng)
	} catch {
		// EXIF illisible : on garde les champs déjà extraits / null
	}
	return out
}

const TAKEN_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/
const OFFSET_RE = /^[+-](0\d|1[0-4]):[0-5]\d$/

/** Construit un item valide pour POST /api/coffre/media (mêmes règles que parseMediaBatch). */
export function buildMediaItem(input: {
	path: string
	size: number
	takenAt?: string | null
	takenOffset?: string | null
	lat?: number | null
	lng?: number | null
	make?: string | null
	model?: string | null
}): MediaItemInput | null {
	if (typeof input.path !== 'string' || !/^\d{4}\/\d{2}\/\d{2}\/[^/]+$/.test(input.path) || input.path.includes('..')) return null
	if (!Number.isInteger(input.size) || input.size < 1 || input.size > INT_MAX) return null
	const item: MediaItemInput = { path: input.path, size: input.size }
	if (typeof input.takenAt === 'string' && TAKEN_RE.test(input.takenAt)) item.takenAt = input.takenAt
	if (typeof input.takenOffset === 'string' && OFFSET_RE.test(input.takenOffset) && item.takenAt) item.takenOffset = input.takenOffset
	const lat = typeof input.lat === 'number' && Number.isFinite(input.lat) && Math.abs(input.lat) <= 90 ? input.lat : null
	const lng = typeof input.lng === 'number' && Number.isFinite(input.lng) && Math.abs(input.lng) <= 180 ? input.lng : null
	if (lat !== null && lng !== null) {
		item.lat = Math.round(lat * 1e6) / 1e6
		item.lng = Math.round(lng * 1e6) / 1e6
	}
	const make = stringShort(input.make, 64)
	const model = stringShort(input.model, 64)
	if (make) item.make = make
	if (model) item.model = model
	return item
}

/** Fusionne `meta.json` sans écraser les autres fichiers du jour (échec de lecture → objet vide). */
export function mergeMeta(current: unknown, filename: string, author: string): Record<string, string> {
	const out: Record<string, string> = {}
	if (isRecord(current)) {
		for (const [k, v] of Object.entries(current)) {
			if (k !== '__proto__' && typeof v === 'string') out[k] = v
		}
	}
	const key = filename.replace(/[\/\\\u0000-\u001f]/g, '_')
	if (key && key !== '__proto__') out[key] = author.trim() || 'Chet'
	return out
}

/** contentType pour un envoi non compressé. */
export function contentTypeFor(filename: string, fallback: 'photo' | 'video' = 'photo'): string {
	const ext = filename.toLowerCase().split('.').pop() ?? ''
	const map: Record<string, string> = {
		jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
		mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
	}
	return map[ext] ?? (fallback === 'video' ? 'video/mp4' : 'image/jpeg')
}

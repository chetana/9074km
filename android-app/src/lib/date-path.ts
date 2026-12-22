// Dates de prise de vue (EXIF, nom de fichier, création MediaStore) → heure murale locale + dossier YYYY/MM/DD.
export interface ExifDateInfo {
	takenAt: string | null
	offset: string | null
}

export function pad2(n: number): string {
	return String(n).padStart(2, '0')
}

export function localDateTime(ms: number): string {
	const d = new Date(ms)
	return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

export function localDay(ms: number): string {
	return localDateTime(ms).slice(0, 10)
}

/** MediaStore/EXIF peut fournir des secondes ou des millisecondes : normalise en ms. */
export function normalizeTimestampMs(value: number | null | undefined): number | null {
	if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
	return value < 1e11 ? Math.round(value * 1000) : Math.round(value)
}

function validWallParts(y: number, mo: number, d: number, h: number, mi: number, se: number, now: number): string | null {
	if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null
	const t = new Date(Date.UTC(y, mo - 1, d))
	if (t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null
	// Horloge d'appareil manifestement fausse : après demain UTC → ignorée (comme le web).
	if (t.getTime() > Math.floor(now / 86_400_000) * 86_400_000 + 86_400_000) return null
	return `${y}-${pad2(mo)}-${pad2(d)}T${pad2(h)}:${pad2(mi)}:${pad2(se)}`
}

/** EXIF `YYYY:MM:DD HH:MM:SS` (ou variante ISO) → `YYYY-MM-DDTHH:MM:SS` heure murale, sinon null. */
export function parseExifDateTime(raw: unknown, now: number = Date.now()): string | null {
	if (typeof raw !== 'string') return null
	const m = /^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(raw.trim())
	if (!m) return null
	return validWallParts(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]), now)
}

/** Date dans un nom de fichier type IMG_20240315_142233 / VID-2024-03-15-142233 / 20240315_142233. */
export function parseFilenameDateTime(name: string | null | undefined, now: number = Date.now()): string | null {
	if (!name) return null
	const m = /((?:19|20)\d{2})[-_]?(\d{2})[-_]?(\d{2})[-_ T]?(\d{2})(\d{2})(\d{2})/.exec(name)
	if (m) return validWallParts(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]), now)
	const d = /((?:19|20)\d{2})[-_]?(\d{2})[-_]?(\d{2})/.exec(name)
	if (d) return validWallParts(Number(d[1]), Number(d[2]), Number(d[3]), 12, 0, 0, now)
	return null
}

export function timezoneOffsetString(ms: number): string {
	const off = -new Date(ms).getTimezoneOffset()
	const sign = off >= 0 ? '+' : '-'
	const abs = Math.abs(off)
	return `${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`
}

export function isValidOffset(raw: unknown): raw is string {
	return typeof raw === 'string' && /^[+-](0\d|1[0-4]):[0-5]\d$/.test(raw)
}

export interface TakenAtInput {
	exifDateTime?: unknown
	exifOffset?: unknown
	filename?: string | null
	creationTime?: number | null // secondes ou ms (MediaStore)
	now?: number
}

export interface TakenAtResult {
	takenAt: string // AAAA-MM-JJTHH:MM:SS heure murale locale
	offset: string // +HH:MM (EXIF si présent, sinon fuseau de l'appareil)
	day: string // AAAA-MM-JJ
	source: 'exif' | 'filename' | 'creation' | 'now'
}

/**
 * Ordre de priorité : EXIF DateTimeOriginal → nom de fichier → date de création MediaStore → maintenant.
 * L'heure reste murale locale (jamais convertie en UTC), comme le web.
 */
export function deriveTakenAt(input: TakenAtInput): TakenAtResult {
	const now = input.now ?? Date.now()
	const fromExif = parseExifDateTime(input.exifDateTime, now)
	if (fromExif) {
		const offset = isValidOffset(input.exifOffset) ? input.exifOffset : timezoneOffsetString(now)
		return { takenAt: fromExif, offset, day: fromExif.slice(0, 10), source: 'exif' }
	}
	const fromName = parseFilenameDateTime(input.filename, now)
	if (fromName) {
		return { takenAt: fromName, offset: timezoneOffsetString(now), day: fromName.slice(0, 10), source: 'filename' }
	}
	const createdMs = normalizeTimestampMs(input.creationTime)
	if (createdMs && createdMs <= now + 86_400_000) {
		const takenAt = localDateTime(createdMs)
		return { takenAt, offset: timezoneOffsetString(createdMs), day: takenAt.slice(0, 10), source: 'creation' }
	}
	const takenAt = localDateTime(now)
	return { takenAt, offset: timezoneOffsetString(now), day: takenAt.slice(0, 10), source: 'now' }
}

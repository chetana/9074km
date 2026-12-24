import { auth } from './auth'
import { compressImage } from './compressor'
import type { ExifData } from './exif'
import type { GiftDTO, GiftGiver, GiftKind } from './gifts-types'

export class GiftApiError extends Error {
	constructor(public status: number, message: string) {
		super(message)
	}
}

export interface GiftBody {
	dateStart?: string
	title?: string
	titleKh?: string | null
	story?: string | null
	storyKh?: string | null
	giver?: GiftGiver
	giverLabel?: string | null
	kind?: GiftKind
	media?: string[]
}

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false
export const GIFT_REQUEST_TIMEOUT_MS = 15000
export const GIFT_UPLOAD_MAX_BYTES = 12_000_000

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
	if (isOffline()) throw new GiftApiError(0, 'offline')
	const ctrl = new AbortController()
	const timer = setTimeout(() => ctrl.abort(), GIFT_REQUEST_TIMEOUT_MS)
	try {
		let res: Response
		try {
			res = await fetch(path, {
				credentials: 'include',
				signal: ctrl.signal,
				...init,
				headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers as Record<string, string>) },
			})
		} catch {
			throw new GiftApiError(0, 'network')
		}
		if (res.status === 401) {
			auth.signOutSilent()
			throw new GiftApiError(401, 'Session expired')
		}
		if (!res.ok) throw new GiftApiError(res.status, `API error ${res.status}`)
		try {
			return await res.json()
		} catch {
			throw new GiftApiError(0, 'network')
		}
	} finally {
		clearTimeout(timer)
	}
}

export async function fetchGifts(): Promise<GiftDTO[]> {
	return (await call<{ gifts: GiftDTO[] }>('/api/coffre/gifts')).gifts
}

export async function createGift(body: GiftBody): Promise<GiftDTO> {
	return (await call<{ gift: GiftDTO }>('/api/coffre/gifts', { method: 'POST', body: JSON.stringify(body) })).gift
}

export async function patchGift(id: number, body: GiftBody): Promise<GiftDTO> {
	return (await call<{ gift: GiftDTO }>(`/api/coffre/gifts/${id}`, { method: 'PATCH', body: JSON.stringify(body) })).gift
}

export async function deleteGift(id: number): Promise<void> {
	await call(`/api/coffre/gifts/${id}`, { method: 'DELETE' })
}

const EXT_BY_TYPE: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
}

function giftPath(dateStart: string, contentType: string): string {
	const [y, m, d] = dateStart.split('-')
	const ext = EXT_BY_TYPE[contentType] ?? 'jpg'
	const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
		? crypto.randomUUID()
		: `${Date.now()}-${Math.random().toString(36).slice(2)}`
	return `cadeaux/${y}/${m}/${d}/${id}.${ext}`
}

export interface GiftUploadResult {
	paths: string[]
	failed: number
}

/** Compresse chaque photo (JPEG max 1600 px q0.75, EXIF réinjecté si fourni), signe le PUT cadeaux/ puis l'envoie sur S3. */
export async function uploadGiftPhotos(
	files: File[],
	dateStart: string,
	exif?: Map<File, ExifData | null>,
): Promise<GiftUploadResult> {
	const paths: string[] = []
	let failed = 0
	for (const file of files) {
		try {
			const { blob, contentType } = await compressImage(file, exif?.get(file) ?? null)
			const type = EXT_BY_TYPE[contentType] ? contentType : 'image/jpeg'
			if (blob.size > GIFT_UPLOAD_MAX_BYTES) throw new GiftApiError(413, 'too large')
			const path = giftPath(dateStart, type)
			const signedUrl = (await call<{ url: string }>('/api/coffre/gifts/sign-upload', {
				method: 'POST',
				body: JSON.stringify({ path, contentType: type, size: blob.size }),
			})).url
			const put = await fetch(signedUrl, {
				method: 'PUT',
				body: blob,
				headers: { 'Content-Type': type },
			})
			if (!put.ok) throw new GiftApiError(put.status, 'upload failed')
			paths.push(path)
		} catch {
			failed += 1
		}
	}
	return { paths, failed }
}

export const giftImageUrl = (path: string, w = 600) =>
	`/api/coffre/og-image?path=${encodeURIComponent(path)}&w=${w}`

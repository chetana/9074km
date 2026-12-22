import {
	Asset,
	AssetField,
	MediaType,
	PermissionStatus,
	Query,
	getPermissionsAsync,
	requestPermissionsAsync,
} from 'expo-media-library'
import { insertScannedItems, type ScannedAsset } from './db'
import { normalizeTimestampMs } from './lib/date-path'
import { sanitizeFilename } from './lib/crypto-hash'
import { parseExifMap, type ParsedExif } from './lib/media-meta'
import type { MediaKind } from './lib/queue-logic'

const GRANULAR: Array<'photo' | 'video'> = ['photo', 'video']
const PAGE_SIZE = 300

export interface MediaPermission {
	granted: boolean
	limited: boolean
	canAskAgain: boolean
	status: string
}

export async function getMediaPermission(): Promise<MediaPermission> {
	try {
		const res = await getPermissionsAsync(false, GRANULAR)
		return {
			granted: res.status === PermissionStatus.GRANTED || res.granted === true,
			limited: res.accessPrivileges === 'limited',
			canAskAgain: res.canAskAgain !== false,
			status: String(res.status),
		}
	} catch {
		return { granted: false, limited: false, canAskAgain: true, status: 'unknown' }
	}
}

export async function ensureMediaPermission(opts: { request: boolean }): Promise<MediaPermission> {
	const current = await getMediaPermission()
	if (current.granted || !opts.request) return current
	try {
		const res = await requestPermissionsAsync(false, GRANULAR)
		return {
			granted: res.status === PermissionStatus.GRANTED || res.granted === true,
			limited: res.accessPrivileges === 'limited',
			canAskAgain: res.canAskAgain !== false,
			status: String(res.status),
		}
	} catch {
		return current
	}
}

function mediaKind(t: MediaType): MediaKind | null {
	if (t === MediaType.IMAGE) return 'photo'
	if (t === MediaType.VIDEO) return 'video'
	return null
}

/**
 * Scanne la bibliothèque MediaStore (photos + vidéos) via la nouvelle API Query
 * d'expo-media-library v58 et insère les inconnus dans la file SQLite.
 * Anti-doublon : asset_id (content:// sur Android) est clé primaire.
 */
export async function scanMediaIntoQueue(onScanPage?: (count: number) => void): Promise<{ scanned: number; added: number }> {
	let offset = 0
	let scanned = 0
	let added = 0
	while (true) {
		const page = await new Query()
			.within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
			.orderBy({ key: AssetField.CREATION_TIME, ascending: true })
			.limit(PAGE_SIZE)
			.offset(offset)
			.exeForMetadata()
		if (!page.length) break
		const batch: ScannedAsset[] = []
		for (const meta of page) {
			const kind = mediaKind(meta.mediaType)
			if (!kind) continue
			const fallbackExt = kind === 'video' ? '.mp4' : '.jpg'
			const filename = sanitizeFilename(meta.filename, `${kind}-${scanned + batch.length + 1}`, fallbackExt)
			batch.push({
				assetId: meta.id,
				uri: meta.id,
				filename,
				mediaType: kind,
				width: meta.width ?? null,
				height: meta.height ?? null,
				durationMs: typeof meta.duration === 'number' && meta.duration > 0 ? Math.round(meta.duration * 1000) : null,
				creationTime: normalizeTimestampMs(meta.creationTime ?? null),
				originalSize: null,
			})
		}
		added += await insertScannedItems(batch)
		scanned += page.length
		onScanPage?.(scanned)
		if (page.length < PAGE_SIZE) break
		offset += PAGE_SIZE
		// Garde-fou : une bibliothèque qui change pendant la pagination ne boucle pas indéfiniment.
		if (offset > 2_000_000) break
	}
	return { scanned, added }
}

export interface AssetDetails {
	uri: string
	filename: string
	mediaType: MediaKind
	width: number
	height: number
	durationMs: number | null
	creationTime: number | null
	exif: ParsedExif
}

/** Résout l'URI locale + dimensions + EXIF/localisation d'un asset au moment de le traiter. */
export async function loadAssetDetails(assetId: string, fallbackFilename: string, fallbackKind: MediaKind): Promise<AssetDetails> {
	const asset = new Asset(assetId)
	let info: Awaited<ReturnType<Asset['getInfo']>> | null = null
	try {
		info = await asset.getInfo()
	} catch {
		info = null
	}
	const kind = (info && mediaKind(info.mediaType)) || fallbackKind
	let uri = info?.uri || assetId
	try {
		const resolved = await asset.getUri()
		if (resolved) uri = resolved
	} catch {
		// garde l'URI info/id
	}
	let exifRaw: unknown = {}
	if (kind === 'photo') {
		try {
			exifRaw = await asset.getExif()
		} catch {
			exifRaw = {}
		}
	}
	let location: { latitude?: number; longitude?: number } | null = null
	try {
		location = await asset.getLocation()
	} catch {
		location = null
	}
	const exif = parseExifMap(exifRaw, location)
	const width = Number(info?.width ?? 0) || 0
	const height = Number(info?.height ?? 0) || 0
	return {
		uri,
		filename: sanitizeFilename(info?.filename || fallbackFilename, 'media', kind === 'video' ? '.mp4' : '.jpg'),
		mediaType: kind,
		width,
		height,
		durationMs: typeof info?.duration === 'number' && info.duration > 0 ? Math.round(info.duration * 1000) : null,
		creationTime: normalizeTimestampMs(info?.creationTime ?? null),
		exif,
	}
}

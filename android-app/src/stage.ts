import { File } from 'expo-file-system'
import { Image, Video, getFileSize, getRealPath, getVideoMetaData } from 'react-native-compressor'
import { buildImageCompressOptions, buildVideoCompressOptions, shouldSkipImageCompression } from './lib/compression'
import { deriveTakenAt } from './lib/date-path'
import { sanitizeFilename, replaceExtension } from './lib/crypto-hash'
import { contentTypeFor } from './lib/media-meta'
import type { QueueItem } from './lib/queue-logic'
import { loadAssetDetails } from './media'

export interface StagedMedia {
	stagedUri: string
	size: number
	contentType: string
	filename: string
	takenAt: string
	takenOffset: string
	lat: number | null
	lng: number | null
	make: string | null
	model: string | null
}

function ensureFileUri(uri: string): string {
	if (!uri) return uri
	if (uri.startsWith('file://') || uri.startsWith('content://')) return uri
	return `file://${uri.startsWith('/') ? '' : '/'}${uri}`
}

async function sizeOf(uri: string): Promise<number> {
	try {
		const s = new File(uri).size
		if (typeof s === 'number' && s > 0) return Math.round(s)
	} catch {
		// fallback ci-dessous
	}
	try {
		const s = Number(await getFileSize(uri))
		return Number.isFinite(s) && s > 0 ? Math.round(s) : 0
	} catch {
		return 0
	}
}

async function resolveReadableUri(uri: string, kind: 'image' | 'video'): Promise<string> {
	if (uri.startsWith('file://')) return uri
	try {
		// Convertit content:// en copie locale lisible par FileSystem/upload.
		const real = await getRealPath(uri, kind)
		if (real) return ensureFileUri(real)
	} catch {
		// garde l'URI d'origine
	}
	return uri
}

/**
 * Compresse localement (photo : JPEG ≤1600 px q0.75 + EXIF copié par le module natif,
 * skip GIF/<500 Ko comme le web ; vidéo : H.264 480p petit côté, 1 Mbit/s, métadonnées conservées)
 * et retourne un fichier prêt à envoyer. Aucune suppression du fichier original.
 */
export async function stageItem(
	item: QueueItem,
	onProgress: (fraction: number) => void
): Promise<StagedMedia> {
	const details = await loadAssetDetails(item.assetId, item.filename, item.mediaType)
	const taken = deriveTakenAt({
		exifDateTime: details.exif.dateTimeOriginal,
		exifOffset: details.exif.offset,
		filename: details.filename || item.filename,
		creationTime: details.creationTime ?? item.creationTime,
	})
	const common = {
		takenAt: taken.takenAt,
		takenOffset: taken.offset,
		lat: details.exif.lat,
		lng: details.exif.lng,
		make: details.exif.make,
		model: details.exif.model,
	}
	const baseName = sanitizeFilename(details.filename || item.filename, `media-${item.assetId.slice(-6)}`, details.mediaType === 'video' ? '.mp4' : '.jpg')

	if (details.mediaType === 'video') {
		let width = details.width || item.width || 0
		let height = details.height || item.height || 0
		if (!width || !height) {
			try {
				const local = await resolveReadableUri(details.uri, 'video')
				const meta = await getVideoMetaData(local)
				width = Number(meta?.width) || 0
				height = Number(meta?.height) || 0
			} catch {
				// dimensions inconnues : le module utilisera maxSize par défaut
			}
		}
		const opts = buildVideoCompressOptions(width, height)
		onProgress(0)
		const compressedRaw = await Video.compress(details.uri, opts, (p) => {
			if (typeof p === 'number' && Number.isFinite(p)) onProgress(Math.max(0, Math.min(1, p)))
		})
		const stagedUri = ensureFileUri(compressedRaw)
		const size = await sizeOf(stagedUri)
		if (!size) throw new Error('compression vidéo : fichier de sortie introuvable')
		onProgress(1)
		return {
			stagedUri,
			size,
			contentType: 'video/mp4',
			filename: replaceExtension(baseName, '.mp4'),
			...common,
		}
	}

	// Photo
	const originalUri = await resolveReadableUri(details.uri, 'image')
	const originalSize = (await sizeOf(originalUri)) || item.originalSize || 0
	const skip = shouldSkipImageCompression(baseName, originalSize)
	if (!skip) {
		try {
			onProgress(0.1)
			const compressedRaw = await Image.compress(originalUri, buildImageCompressOptions(details.width || item.width || 1, details.height || item.height || 1))
			const compressedUri = ensureFileUri(compressedRaw)
			const compressedSize = await sizeOf(compressedUri)
			// Le module natif renvoie déjà l'original si le JPEG n'est pas plus petit ; on revérifie.
			if (compressedSize > 0 && compressedSize < originalSize) {
				onProgress(1)
				return {
					stagedUri: compressedUri,
					size: compressedSize,
					contentType: 'image/jpeg',
					filename: replaceExtension(baseName, '.jpg'),
					...common,
				}
			}
		} catch (e) {
			console.warn('[stage] compression photo échouée, original envoyé:', e instanceof Error ? e.message : e)
		}
	}
	if (!originalSize) throw new Error('photo : taille du fichier illisible')
	const contentType = contentTypeFor(baseName, 'photo')
	onProgress(1)
	return {
		stagedUri: originalUri,
		size: originalSize,
		contentType,
		filename: baseName,
		...common,
	}
}

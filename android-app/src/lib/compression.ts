// Règles de compression alignées sur le web (src/lib/compressor.ts + scripts/encode-videos.mjs).
export const PHOTO_MAX_DIM = 1600
export const PHOTO_QUALITY = 0.75
export const PHOTO_SKIP_BYTES = 500_000

export const VIDEO_SMALL_SIDE = 480
export const VIDEO_BITRATE = 1_000_000
export const VIDEO_AUDIO_BITRATE = 64_000
export const VIDEO_CRF = 27
export const VIDEO_FPS = 30

/** Le web ne compresse ni les GIF (animation perdue) ni les fichiers < 500 Ko. */
export function shouldSkipImageCompression(filename: string | null | undefined, sizeBytes: number): boolean {
	if ((filename ?? '').toLowerCase().endsWith('.gif')) return true
	return !(typeof sizeBytes === 'number' && sizeBytes >= PHOTO_SKIP_BYTES)
}

/**
 * react-native-compressor borne le côté long par maxWidth (paysage) ou maxHeight (portrait)
 * et agrandit une image plus petite que la borne : on borne chaque côté par min(source, 1600)
 * pour ne jamais agrandir.
 */
export function buildImageCompressOptions(width: number, height: number) {
	const safeW = Math.max(1, Math.round(width || 1))
	const safeH = Math.max(1, Math.round(height || 1))
	return {
		compressionMethod: 'manual' as const,
		maxWidth: Math.min(PHOTO_MAX_DIM, safeW),
		maxHeight: Math.min(PHOTO_MAX_DIM, safeH),
		quality: PHOTO_QUALITY,
		output: 'jpg' as const,
		// react-native-compressor copie les tags EXIF (dont GPS/date) sur le JPEG réduit.
		returnableOutputType: 'uri' as const,
	}
}

/** Côté long à demander pour obtenir ~480 px sur le petit côté, sans jamais agrandir. */
export function computeVideoMaxSize(width: number, height: number): number {
	const w = Math.max(0, Math.round(width))
	const h = Math.max(0, Math.round(height))
	if (!w || !h) return 854
	const short = Math.min(w, h)
	const long = Math.max(w, h)
	if (short <= VIDEO_SMALL_SIDE) return long
	const target = Math.round((VIDEO_SMALL_SIDE * long) / short)
	return Math.max(2, target - (target % 2))
}

/**
 * Options réelles supportées par react-native-compressor (mode manuel Android).
 * Limites assumées vs ffmpeg web : pas de CRF 27, pas de plafond fps 30 (la source est
 * conservée jusqu'à 60 fps), pas de réglage du bitrate audio AAC ni de faststart explicite.
 */
export function buildVideoCompressOptions(width: number, height: number) {
	return {
		compressionMethod: 'manual' as const,
		bitrate: VIDEO_BITRATE,
		maxSize: computeVideoMaxSize(width, height),
		preserveMetadata: true,
		stripAudio: false,
	}
}

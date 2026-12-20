// Générateur de noms pour le coffre : chemins YYYY/MM/DD, noms de fichiers sûrs, unicité en cas de doublon.
const INVALID = /[\/\\\u0000-\u001f\u007f<>:"|?*]/g

export function splitExtension(filename: string): { base: string; ext: string } {
	const dot = filename.lastIndexOf('.')
	if (dot <= 0 || dot === filename.length - 1) return { base: filename, ext: '' }
	return { base: filename.slice(0, dot), ext: filename.slice(dot) }
}

export function replaceExtension(filename: string, ext: string): string {
	const cleanExt = ext.startsWith('.') ? ext : `.${ext}`
	const { base } = splitExtension(filename)
	return `${base || 'media'}${cleanExt}`
}

/** Nom de fichier local sûr, sans chemin ni caractère interdit. Garde l'extension. */
export function sanitizeFilename(input: string | null | undefined, fallbackBase: string, fallbackExt: string): string {
	const raw = (input ?? '').trim().replace(INVALID, '_').replace(/\.+/g, '.')
	const noDots = raw === '.' || raw === '..' ? '' : raw.replace(/^\.+/, '')
	const name = noDots || `${fallbackBase}${fallbackExt.startsWith('.') ? fallbackExt : `.${fallbackExt}`}`
	const dot = name.lastIndexOf('.')
	if (dot <= 0 || dot === name.length - 1) return `${name.slice(0, 120)}${fallbackExt.startsWith('.') ? fallbackExt : `.${fallbackExt}`}`
	const base = name.slice(0, dot).slice(0, 120)
	const ext = name.slice(dot).slice(0, 16)
	return `${base}${ext}`
}

export function isCoffreDay(day: string): boolean {
	return /^\d{4}-\d{2}-\d{2}$/.test(day)
}

function shortId(assetId: string): string {
	const cleaned = (assetId || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
	return cleaned.slice(-6) || 'dup'
}

/**
 * Alloue un chemin coffre unique pour un asset. `usedPaths` = chemins déjà réservés
 * (file d'attente + déjà envoyés). Si le chemin est libre, il est retourné tel quel.
 * En cas de doublon, suffixe `-<id>` avant l'extension (puis -2, -3… si besoin).
 * Ne modifie pas `usedPaths` : l'appelant l'ajoute après réservation en DB.
 */
export function allocateRemotePath(input: {
	day: string
	filename: string
	assetId: string
	usedPaths: ReadonlySet<string>
}): string {
	const day = input.day
	const prefix = isCoffreDay(day) ? day.replace(/-/g, '/') : '1970/01/01'
	const filename = sanitizeFilename(input.filename, 'media', '.jpg')
	const candidate = `${prefix}/${filename}`
	if (!input.usedPaths.has(candidate)) return candidate

	const suffix = shortId(input.assetId)
	const { base, ext } = splitExtension(filename)
	let withSuffix = `${prefix}/${base}-${suffix}${ext}`
	if (!input.usedPaths.has(withSuffix)) return withSuffix
	for (let n = 2; n < 1000; n++) {
		withSuffix = `${prefix}/${base}-${suffix}-${n}${ext}`
		if (!input.usedPaths.has(withSuffix)) return withSuffix
	}
	throw new Error('impossible d’allouer un chemin unique')
}

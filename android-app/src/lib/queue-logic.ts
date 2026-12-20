// Logique pure de la file de sauvegarde (statuts, reprise, progression, conditions arrière-plan).
export type QueueStatus = 'pending' | 'uploading' | 'uploaded' | 'done' | 'failed'
export type MediaKind = 'photo' | 'video'

export interface QueueItem {
	assetId: string
	uri: string
	filename: string
	mediaType: MediaKind
	width: number | null
	height: number | null
	durationMs: number | null
	creationTime: number | null
	originalSize: number | null
	status: QueueStatus
	attempts: number
	lastError: string | null
	remotePath: string | null
	stagedUri: string | null
	stagedSize: number | null
	contentType: string | null
	uploadedSize: number | null
	takenAt: string | null
	takenOffset: string | null
	lat: number | null
	lng: number | null
	make: string | null
	model: string | null
	addedAt: number
	updatedAt: number
}

export interface ProgressStats {
	total: number
	done: number
	failed: number
	remaining: number
	percent: number
	doneBytes: number
}

/** Progression globale : fichiers terminés + fraction du fichier en cours. */
export function progressStats(items: Pick<QueueItem, 'status' | 'uploadedSize' | 'originalSize'>[], currentFraction = 0): ProgressStats {
	const total = items.length
	const done = items.filter((i) => i.status === 'done').length
	const failed = items.filter((i) => i.status === 'failed').length
	const remaining = total - done
	let doneBytes = 0
	for (const i of items) if (i.status === 'done') doneBytes += i.uploadedSize ?? i.originalSize ?? 0
	const frac = Math.max(0, Math.min(1, currentFraction))
	const percent = total === 0 ? 0 : Math.min(100, Math.round(((done + Math.min(frac, remaining > 0 ? 1 : 0)) / total) * 100))
	return { total, done, failed, remaining, percent, doneBytes }
}

/** Fichiers à traiter pour un passage. `manual` réessaie aussi les échecs ; `background` limite les tentatives. */
export function nextItemsForRun(items: QueueItem[], opts: { source: 'manual' | 'background'; maxBackgroundAttempts?: number }): QueueItem[] {
	const maxAttempts = opts.maxBackgroundAttempts ?? 3
	return items
		.filter((i) => {
			if (i.status === 'done') return false
			if (i.status === 'failed') return opts.source === 'manual' || i.attempts < maxAttempts
			return true // pending, uploading, uploaded = reprise
		})
		.sort((a, b) => {
			const ca = a.creationTime ?? a.addedAt
			const cb = b.creationTime ?? b.addedAt
			return ca - cb || a.assetId.localeCompare(b.assetId)
		})
}

/** La sauvegarde arrière-plan ne tourne que sur Wi-Fi connecté et batterie en charge (ou pleine). */
export function backgroundAllowed(input: {
	networkType?: string | null
	isConnected?: boolean | null
	isInternetReachable?: boolean | null
	batteryState: string
}): { allowed: boolean; reason: string } {
	if (!input.isConnected) return { allowed: false, reason: 'hors-ligne' }
	if (input.isInternetReachable === false) return { allowed: false, reason: 'internet-injoignable' }
	if ((input.networkType ?? '').toUpperCase() !== 'WIFI') return { allowed: false, reason: 'pas-en-wifi' }
	const b = input.batteryState.toUpperCase()
	if (b !== 'CHARGING' && b !== 'FULL') return { allowed: false, reason: 'pas-en-charge' }
	return { allowed: true, reason: 'ok' }
}

/** Une erreur HTTP 401/403 ne doit pas brûler les tentatives comme une panne réseau temporaire. */
export function isAuthErrorStatus(status: number): boolean {
	return status === 401 || status === 403
}

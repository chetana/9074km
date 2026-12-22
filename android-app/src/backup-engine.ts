import * as Battery from 'expo-battery'
import * as Network from 'expo-network'
import { File } from 'expo-file-system'
import { HttpError, NotSignedInError, getMeta, recordMedia, saveMeta, signUpload, uploadToSignedUrl } from './api'
import { authorNameFromSession, getSession, getValidIdToken } from './auth'
import {
	getQueueItems,
	getUsedRemotePaths,
	initDb,
	isPaused,
	markDone,
	markFailed,
	markUploaded,
	reserveRemotePath,
	saveStaged,
} from './db'
import { allocateRemotePath } from './lib/crypto-hash'
import { buildMediaItem, mergeMeta } from './lib/media-meta'
import { backgroundAllowed, nextItemsForRun, type QueueItem } from './lib/queue-logic'
import { ensureMediaPermission, scanMediaIntoQueue } from './media'
import { stageItem } from './stage'

export type BackupSource = 'manual' | 'background'
export type BackupPhase = 'checking' | 'scanning' | 'compressing' | 'uploading' | 'indexing' | 'done'

export interface BackupProgress {
	source: BackupSource
	phase: BackupPhase
	currentName: string | null
	currentFraction: number
	processed: number
	failed: number
	totalToProcess: number
	scanned: number
	message: string
}

export interface BackupRunResult {
	source: BackupSource
	completed: boolean
	skipped?: string
	scanned: number
	processed: number
	failed: number
	remaining: number
	error?: string
	authRequired?: boolean
	forbidden?: boolean
	permissionRequired?: boolean
}

const BACKGROUND_BATCH_LIMIT = 25

let activeRun: Promise<BackupRunResult> | null = null

class RunStoppedError extends Error {
	kind: 'auth' | 'forbidden'
	constructor(kind: 'auth' | 'forbidden', message: string) {
		super(message)
		this.kind = kind
	}
}

export function isBackupRunning(): boolean {
	return activeRun !== null
}

/** Lance un passage de sauvegarde. Un seul passage à la fois (premier appel gagne). */
export function runBackup(opts: { source: BackupSource; onProgress?: (p: BackupProgress) => void }): Promise<BackupRunResult> {
	if (activeRun) return activeRun
	activeRun = runInner(opts).finally(() => {
		activeRun = null
	})
	return activeRun
}

async function currentBackgroundGate(): Promise<{ allowed: boolean; reason: string }> {
	try {
		const net = await Network.getNetworkStateAsync()
		const bat = await Battery.getBatteryStateAsync()
		const batteryState =
			bat === Battery.BatteryState.CHARGING
				? 'CHARGING'
				: bat === Battery.BatteryState.FULL
					? 'FULL'
					: bat === Battery.BatteryState.UNPLUGGED
						? 'UNPLUGGED'
						: 'UNKNOWN'
		return backgroundAllowed({
			networkType: String(net.type ?? ''),
			isConnected: net.isConnected,
			isInternetReachable: net.isInternetReachable,
			batteryState,
		})
	} catch {
		return { allowed: false, reason: 'etat-reseau-batterie-inconnu' }
	}
}

async function stagedExists(uri: string): Promise<boolean> {
	try {
		return new File(uri).exists
	} catch {
		return false
	}
}

async function remainingCount(): Promise<number> {
	try {
		const all = await getQueueItems()
		return all.filter((i) => i.status !== 'done').length
	} catch {
		return 0
	}
}

async function runInner(opts: {
	source: BackupSource
	onProgress?: (p: BackupProgress) => void
}): Promise<BackupRunResult> {
	const { source, onProgress } = opts
	const emit = (patch: Omit<BackupProgress, 'source'>) => {
		try {
			onProgress?.({ source, ...patch })
		} catch {
			// un callback UI ne doit jamais casser la sauvegarde
		}
	}
	const base: BackupRunResult = { source, completed: false, scanned: 0, processed: 0, failed: 0, remaining: 0 }
	emit({ phase: 'checking', currentName: null, currentFraction: 0, processed: 0, failed: 0, totalToProcess: 0, scanned: 0, message: 'Préparation…' })

	try {
		if (source === 'background') {
			const gate = await currentBackgroundGate()
			if (!gate.allowed) return { ...base, skipped: gate.reason, completed: true }
		}
		await initDb()
		if (await isPaused()) return { ...base, skipped: 'paused', completed: true }

		const session = await getSession()
		if (!session) return { ...base, authRequired: true, error: 'non connecté' }
		const token = await getValidIdToken()
		if (!token) return { ...base, authRequired: true, error: 'session expirée, reconnecte-toi' }

		const perm = await ensureMediaPermission({ request: source === 'manual' })
		if (!perm.granted) return { ...base, permissionRequired: true, error: 'accès aux photos et vidéos refusé' }

		emit({ phase: 'scanning', currentName: null, currentFraction: 0, processed: 0, failed: 0, totalToProcess: 0, scanned: 0, message: 'Analyse de la galerie…' })
		const scan = await scanMediaIntoQueue((scanned) => {
			emit({ phase: 'scanning', currentName: null, currentFraction: 0, processed: 0, failed: 0, totalToProcess: 0, scanned, message: `Analyse de la galerie… ${scanned}` })
		})
		base.scanned = scan.scanned

		const items = await getQueueItems()
		const candidates = nextItemsForRun(items, { source })
		const work = source === 'background' ? candidates.slice(0, BACKGROUND_BATCH_LIMIT) : candidates
		const usedPaths = await getUsedRemotePaths()
		let processed = 0
		let failed = 0
		const totalToProcess = work.length

		for (const queued of work) {
			if (await isPaused()) {
				emit({ phase: 'done', currentName: null, currentFraction: 0, processed, failed, totalToProcess, scanned: scan.scanned, message: 'Sauvegarde en pause.' })
				return { ...base, completed: true, processed, failed, remaining: await remainingCount(), skipped: 'paused' }
			}
			const result = await processItem(queued, usedPaths, (phase, fraction) => {
				emit({
					phase,
					currentName: queued.filename,
					currentFraction: fraction,
					processed,
					failed,
					totalToProcess,
					scanned: scan.scanned,
					message:
						phase === 'compressing'
							? 'Compression locale…'
							: phase === 'uploading'
								? 'Envoi vers le coffre…'
								: 'Indexation (meta + media)…',
				})
			})
			if (result.ok) processed++
			else failed++
		}

		emit({ phase: 'done', currentName: null, currentFraction: 1, processed, failed, totalToProcess, scanned: scan.scanned, message: 'Terminé.' })
		return { ...base, completed: true, processed, failed, remaining: await remainingCount() }
	} catch (e) {
		if (e instanceof RunStoppedError) {
			const msg = e.kind === 'forbidden' ? 'compte non autorisé (403)' : 'session expirée, reconnecte-toi'
			emit({ phase: 'done', currentName: null, currentFraction: 0, processed: base.processed, failed: base.failed, totalToProcess: 0, scanned: base.scanned, message: msg })
			return {
				...base,
				error: msg,
				authRequired: e.kind === 'auth',
				forbidden: e.kind === 'forbidden',
				remaining: await remainingCount(),
			}
		}
		const msg = e instanceof Error ? e.message : String(e)
		return { ...base, error: msg, remaining: await remainingCount() }
	}
}

async function processItem(
	initial: QueueItem,
	usedPaths: Set<string>,
	onPhase: (phase: 'compressing' | 'uploading' | 'indexing', fraction: number) => void
): Promise<{ ok: true } | { ok: false; error: string }> {
	let item = initial
	let uploaded = item.status === 'uploaded'
	try {
		if (item.status !== 'uploaded') {
			const canReuseStaged =
				!!item.stagedUri &&
				!!item.remotePath &&
				!!item.contentType &&
				!!item.takenAt &&
				!!item.stagedSize &&
				(item.status === 'uploading' || item.status === 'failed') &&
				(await stagedExists(item.stagedUri))

			if (!canReuseStaged) {
				onPhase('compressing', 0)
				const staged = await stageItem(item, (f) => onPhase('compressing', f))
				let remotePath = item.remotePath
				if (!remotePath) {
					remotePath = allocateRemotePath({
						day: staged.takenAt.slice(0, 10),
						filename: staged.filename,
						assetId: item.assetId,
						usedPaths,
					})
					usedPaths.add(remotePath)
					await reserveRemotePath(item.assetId, remotePath)
				}
				await saveStaged(item.assetId, {
					stagedUri: staged.stagedUri,
					stagedSize: staged.size,
					contentType: staged.contentType,
					takenAt: staged.takenAt,
					takenOffset: staged.takenOffset,
					lat: staged.lat,
					lng: staged.lng,
					make: staged.make,
					model: staged.model,
				})
				item = {
					...item,
					status: 'uploading',
					remotePath,
					stagedUri: staged.stagedUri,
					stagedSize: staged.size,
					contentType: staged.contentType,
					takenAt: staged.takenAt,
					takenOffset: staged.takenOffset,
					lat: staged.lat,
					lng: staged.lng,
					make: staged.make,
					model: staged.model,
				}
			}

			if (!item.remotePath || !item.stagedUri || !item.stagedSize || !item.contentType) {
				throw new Error('file locale incomplète pour l’envoi')
			}
			onPhase('uploading', 0)
			const signedUrl = await signUpload(item.remotePath, item.contentType)
			await uploadToSignedUrl(item.stagedUri, signedUrl, item.contentType, (f) => onPhase('uploading', f))
			const size = item.stagedSize
			await markUploaded(item.assetId, size)
			uploaded = true
			item = { ...item, status: 'uploaded', uploadedSize: size }
		}

		if (!item.remotePath) throw new Error('chemin distant absent')
		const m = /^(\d{4})\/(\d{2})\/(\d{2})\/([^/]+)$/.exec(item.remotePath)
		if (!m) throw new Error('chemin distant invalide')
		const [, y, mo, d, basename] = m

		onPhase('indexing', 0)
		const session = await getSession()
		const author = authorNameFromSession(session)
		const existing = await getMeta(y, mo, d)
		await saveMeta(y, mo, d, mergeMeta(existing, basename, author))

		const mediaItem = buildMediaItem({
			path: item.remotePath,
			size: item.uploadedSize ?? item.stagedSize ?? 0,
			takenAt: item.takenAt,
			takenOffset: item.takenOffset,
			lat: item.lat,
			lng: item.lng,
			make: item.make,
			model: item.model,
		})
		if (mediaItem) {
			try {
				await recordMedia([mediaItem])
			} catch (e) {
				if (e instanceof NotSignedInError || (e instanceof HttpError && (e.status === 401 || e.status === 403))) throw e
				// index Postgres best-effort comme le web : un 503 ne bloque pas la sauvegarde
				console.warn('[backup] recordMedia ignoré:', e instanceof Error ? e.message : e)
			}
		}
		await markDone(item.assetId)
		return { ok: true }
	} catch (e) {
		if (e instanceof NotSignedInError || (e instanceof HttpError && e.status === 401)) throw new RunStoppedError('auth', '401')
		if (e instanceof HttpError && e.status === 403) throw new RunStoppedError('forbidden', '403')
		const msg = e instanceof Error ? e.message : String(e)
		await markFailed(initial.assetId, msg, uploaded ? 'uploaded' : 'failed').catch(() => undefined)
		return { ok: false, error: msg }
	}
}

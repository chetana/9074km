import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite'
import type { MediaKind, QueueItem, QueueStatus } from './lib/queue-logic'

let dbPromise: Promise<SQLiteDatabase> | null = null
let schemaReady: Promise<void> | null = null

const SCHEMA = `
CREATE TABLE IF NOT EXISTS media_queue (
	asset_id TEXT PRIMARY KEY NOT NULL,
	uri TEXT NOT NULL,
	filename TEXT NOT NULL,
	media_type TEXT NOT NULL,
	width INTEGER,
	height INTEGER,
	duration_ms INTEGER,
	creation_time INTEGER,
	original_size INTEGER,
	status TEXT NOT NULL DEFAULT 'pending',
	attempts INTEGER NOT NULL DEFAULT 0,
	last_error TEXT,
	remote_path TEXT,
	staged_uri TEXT,
	staged_size INTEGER,
	content_type TEXT,
	uploaded_size INTEGER,
	taken_at TEXT,
	taken_offset TEXT,
	lat REAL,
	lng REAL,
	make TEXT,
	model TEXT,
	added_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_queue_status ON media_queue(status);
CREATE TABLE IF NOT EXISTS settings (
	key TEXT PRIMARY KEY NOT NULL,
	value TEXT NOT NULL
);
`

export async function getDb(): Promise<SQLiteDatabase> {
	if (!dbPromise) {
		dbPromise = openDatabaseAsync('lys-backup.db').catch((e) => {
			dbPromise = null
			throw e
		})
	}
	return dbPromise
}

export async function initDb(): Promise<void> {
	if (!schemaReady) {
		schemaReady = (async () => {
			const db = await getDb()
			await db.execAsync(SCHEMA)
		})().catch((e) => {
			schemaReady = null
			throw e
		})
	}
	return schemaReady
}

interface Row {
	asset_id: string
	uri: string
	filename: string
	media_type: string
	width: number | null
	height: number | null
	duration_ms: number | null
	creation_time: number | null
	original_size: number | null
	status: string
	attempts: number
	last_error: string | null
	remote_path: string | null
	staged_uri: string | null
	staged_size: number | null
	content_type: string | null
	uploaded_size: number | null
	taken_at: string | null
	taken_offset: string | null
	lat: number | null
	lng: number | null
	make: string | null
	model: string | null
	added_at: number
	updated_at: number
}

function mapRow(r: Row): QueueItem {
	return {
		assetId: r.asset_id,
		uri: r.uri,
		filename: r.filename,
		mediaType: r.media_type === 'video' ? 'video' : 'photo',
		width: r.width,
		height: r.height,
		durationMs: r.duration_ms,
		creationTime: r.creation_time,
		originalSize: r.original_size,
		status: r.status as QueueStatus,
		attempts: r.attempts,
		lastError: r.last_error,
		remotePath: r.remote_path,
		stagedUri: r.staged_uri,
		stagedSize: r.staged_size,
		contentType: r.content_type,
		uploadedSize: r.uploaded_size,
		takenAt: r.taken_at,
		takenOffset: r.taken_offset,
		lat: r.lat,
		lng: r.lng,
		make: r.make,
		model: r.model,
		addedAt: r.added_at,
		updatedAt: r.updated_at,
	}
}

export interface ScannedAsset {
	assetId: string
	uri: string
	filename: string
	mediaType: MediaKind
	width: number | null
	height: number | null
	durationMs: number | null
	creationTime: number | null
	originalSize: number | null
}

/** Anti-doublon : asset_id PRIMARY KEY + INSERT OR IGNORE (ne touche jamais un item existant). Retourne le nombre ajouté. */
export async function insertScannedItems(items: ScannedAsset[]): Promise<number> {
	if (!items.length) return 0
	const db = await getDb()
	const now = Date.now()
	let added = 0
	await db.withExclusiveTransactionAsync(async (txn) => {
		for (const a of items) {
			const res = await txn.runAsync(
				`INSERT OR IGNORE INTO media_queue
				(asset_id, uri, filename, media_type, width, height, duration_ms, creation_time, original_size, status, attempts, added_at, updated_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)`,
				a.assetId,
				a.uri,
				a.filename,
				a.mediaType,
				a.width,
				a.height,
				a.durationMs,
				a.creationTime,
				a.originalSize,
				now,
				now
			)
			added += res.changes ?? 0
		}
	})
	return added
}

export async function getQueueItems(): Promise<QueueItem[]> {
	const db = await getDb()
	const rows = await db.getAllAsync<Row>('SELECT * FROM media_queue ORDER BY COALESCE(creation_time, added_at) ASC, asset_id ASC')
	return rows.map(mapRow)
}

export async function getQueueItem(assetId: string): Promise<QueueItem | null> {
	const db = await getDb()
	const row = await db.getFirstAsync<Row>('SELECT * FROM media_queue WHERE asset_id = ?', assetId)
	return row ? mapRow(row) : null
}

export async function getUsedRemotePaths(): Promise<Set<string>> {
	const db = await getDb()
	const rows = await db.getAllAsync<{ remote_path: string | null }>('SELECT remote_path FROM media_queue WHERE remote_path IS NOT NULL')
	return new Set(rows.map((r) => r.remote_path).filter((p): p is string => !!p))
}

export async function setItemResolvedUri(assetId: string, uri: string, width: number | null, height: number | null, creationTime: number | null): Promise<void> {
	const db = await getDb()
	await db.runAsync(
		'UPDATE media_queue SET uri = ?, width = COALESCE(?, width), height = COALESCE(?, height), creation_time = COALESCE(?, creation_time), updated_at = ? WHERE asset_id = ?',
		uri,
		width,
		height,
		creationTime,
		Date.now(),
		assetId
	)
}

export async function reserveRemotePath(assetId: string, remotePath: string): Promise<void> {
	const db = await getDb()
	await db.runAsync('UPDATE media_queue SET remote_path = ?, updated_at = ? WHERE asset_id = ?', remotePath, Date.now(), assetId)
}

export interface StagedPatch {
	stagedUri: string
	stagedSize: number
	contentType: string
	takenAt: string
	takenOffset: string
	lat: number | null
	lng: number | null
	make: string | null
	model: string | null
}

export async function saveStaged(assetId: string, p: StagedPatch): Promise<void> {
	const db = await getDb()
	await db.runAsync(
		`UPDATE media_queue SET staged_uri = ?, staged_size = ?, content_type = ?, taken_at = ?, taken_offset = ?,
		lat = ?, lng = ?, make = ?, model = ?, status = 'uploading', updated_at = ? WHERE asset_id = ?`,
		p.stagedUri,
		p.stagedSize,
		p.contentType,
		p.takenAt,
		p.takenOffset,
		p.lat,
		p.lng,
		p.make,
		p.model,
		Date.now(),
		assetId
	)
}

export async function markUploaded(assetId: string, size: number): Promise<void> {
	const db = await getDb()
	await db.runAsync("UPDATE media_queue SET status = 'uploaded', uploaded_size = ?, last_error = NULL, updated_at = ? WHERE asset_id = ?", size, Date.now(), assetId)
}

export async function markDone(assetId: string): Promise<void> {
	const db = await getDb()
	await db.runAsync("UPDATE media_queue SET status = 'done', last_error = NULL, updated_at = ? WHERE asset_id = ?", Date.now(), assetId)
}

export async function markFailed(assetId: string, error: string, keepStatus: 'failed' | 'uploaded' = 'failed'): Promise<void> {
	const db = await getDb()
	await db.runAsync(
		'UPDATE media_queue SET status = ?, attempts = attempts + 1, last_error = ?, updated_at = ? WHERE asset_id = ?',
		keepStatus,
		error.slice(0, 300),
		Date.now(),
		assetId
	)
}

export async function setSetting(key: string, value: string): Promise<void> {
	const db = await getDb()
	await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value)
}

export async function getSetting(key: string): Promise<string | null> {
	const db = await getDb()
	const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)
	return row?.value ?? null
}

export async function isPaused(): Promise<boolean> {
	return (await getSetting('paused')) === '1'
}

export async function setPaused(paused: boolean): Promise<void> {
	await setSetting('paused', paused ? '1' : '0')
}

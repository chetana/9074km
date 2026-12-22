import { File, UploadType } from 'expo-file-system'
import { appConfig } from './config'
import { getValidIdToken, refreshSession } from './auth'

export class HttpError extends Error {
	status: number
	body: string
	constructor(status: number, body: string) {
		super(`HTTP ${status}${body ? ` — ${body.slice(0, 160)}` : ''}`)
		this.name = 'HttpError'
		this.status = status
		this.body = body
	}
}

export class NotSignedInError extends Error {
	constructor() {
		super('Non connecté à Logto')
		this.name = 'NotSignedInError'
	}
}

async function readError(res: Response): Promise<string> {
	try {
		const text = await res.text()
		return text.slice(0, 300)
	} catch {
		return ''
	}
}

/** Fetch JSON authentifié Bearer ID token ; sur 401, tente un refresh unique puis rejoue. */
export async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
	const url = `${appConfig.apiUrl}${path}`
	const doFetch = async (forceRefresh: boolean): Promise<Response> => {
		const token = await getValidIdToken({ forceRefresh })
		if (!token) throw new NotSignedInError()
		const headers = new Headers(init.headers)
		headers.set('Authorization', `Bearer ${token}`)
		headers.set('Accept', 'application/json')
		return fetch(url, { ...init, headers })
	}
	let res = await doFetch(false)
	if (res.status === 401) {
		const refreshed = await refreshSession()
		if (!refreshed) throw new HttpError(401, 'session expirée')
		res = await doFetch(true)
	}
	return res
}

export async function signUpload(path: string, contentType: string): Promise<string> {
	const res = await authedFetch('/api/coffre/sign-upload', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ path, contentType }),
	})
	if (!res.ok) throw new HttpError(res.status, await readError(res))
	const json = (await res.json()) as { url?: unknown }
	if (typeof json.url !== 'string' || !json.url) throw new HttpError(500, 'URL signée absente')
	return json.url
}

/** PUT direct vers S3 via le module natif expo-file-system (flux fichier, progression). */
export async function uploadToSignedUrl(
	localUri: string,
	signedUrl: string,
	contentType: string,
	onProgress?: (fraction: number) => void
): Promise<void> {
	const file = new File(localUri)
	const result = await file.upload(signedUrl, {
		httpMethod: 'PUT',
		uploadType: UploadType.BINARY_CONTENT,
		mimeType: contentType,
		headers: { 'Content-Type': contentType },
		onProgress: ({ bytesSent, totalBytes }) => {
			if (totalBytes > 0) onProgress?.(Math.max(0, Math.min(1, bytesSent / totalBytes)))
		},
	})
	// Erreur S3 (URL signée expirée, réseau) = erreur générique réessayable, pas un 403 de compte.
	if (result.status < 200 || result.status >= 300) {
		throw new Error(`PUT S3 ${result.status}${result.body ? ` — ${String(result.body).slice(0, 120)}` : ''}`)
	}
	onProgress?.(1)
}

export async function getMeta(y: string, m: string, d: string): Promise<Record<string, string>> {
	const res = await authedFetch(`/api/coffre/meta?y=${encodeURIComponent(y)}&m=${encodeURIComponent(m)}&d=${encodeURIComponent(d)}`)
	if (!res.ok) throw new HttpError(res.status, await readError(res))
	const json: unknown = await res.json()
	if (!json || typeof json !== 'object' || Array.isArray(json)) return {}
	const out: Record<string, string> = {}
	for (const [k, v] of Object.entries(json as Record<string, unknown>)) if (typeof v === 'string') out[k] = v
	return out
}

export async function saveMeta(y: string, m: string, d: string, meta: Record<string, string>): Promise<void> {
	const res = await authedFetch(`/api/coffre/meta?y=${encodeURIComponent(y)}&m=${encodeURIComponent(m)}&d=${encodeURIComponent(d)}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(meta),
	})
	if (!res.ok) throw new HttpError(res.status, await readError(res))
}

export async function recordMedia(items: import('./lib/media-meta').MediaItemInput[]): Promise<void> {
	if (!items.length) return
	const res = await authedFetch('/api/coffre/media', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ items }),
	})
	if (!res.ok) throw new HttpError(res.status, await readError(res))
	const json = (await res.json().catch(() => null)) as { ok?: boolean } | null
	if (json && json.ok === false) throw new HttpError(503, 'index media indisponible')
}

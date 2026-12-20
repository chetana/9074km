// PKCE/OIDC pur : encodage base64url, décodage ID token, validation des réponses token.
export interface UserClaims {
	sub: string
	email: string
	name: string
	picture: string
	exp: number | null
}

export interface StoredSession {
	idToken: string
	accessToken: string
	refreshToken: string | null
	expiresAt: number // ms
	user: UserClaims
}

export interface TokenEndpointResponse {
	id_token?: unknown
	access_token?: unknown
	refresh_token?: unknown
	expires_in?: unknown
	token_type?: unknown
}

export function bytesToBase64(bytes: Uint8Array): string {
	let s = ''
	for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
	return btoa(s)
}

export function base64ToBase64Url(b64: string): string {
	return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlDecodeBytes(input: string): Uint8Array {
	const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4)
	const bin = atob(padded)
	const out = new Uint8Array(bin.length)
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
	return out
}

export function decodeJwtPayload(token: string | null | undefined): Record<string, unknown> | null {
	try {
		const parts = (token ?? '').trim().split('.')
		if (parts.length !== 3) return null
		const bytes = base64UrlDecodeBytes(parts[1])
		let text: string
		if (typeof TextDecoder !== 'undefined') text = new TextDecoder().decode(bytes)
		else text = decodeURIComponent(escape(Array.from(bytes, (b) => String.fromCharCode(b)).join('')))
		const obj = JSON.parse(text)
		return obj && typeof obj === 'object' && !Array.isArray(obj) ? (obj as Record<string, unknown>) : null
	} catch {
		return null
	}
}

export function parseUserClaims(idToken: string): UserClaims {
	const p = decodeJwtPayload(idToken) ?? {}
	return {
		sub: typeof p.sub === 'string' ? p.sub : '',
		email: typeof p.email === 'string' ? p.email : '',
		name: typeof p.name === 'string' ? p.name : '',
		picture: typeof p.picture === 'string' ? p.picture : '',
		exp: typeof p.exp === 'number' && Number.isFinite(p.exp) ? p.exp : null,
	}
}

/** Vrai si le jeton est absent, illisible, ou expire dans moins de `skewSec` secondes. */
export function isIdTokenExpiring(idToken: string | null | undefined, nowMs: number = Date.now(), skewSec = 60): boolean {
	if (!idToken) return true
	const claims = parseUserClaims(idToken)
	if (claims.exp === null) return true
	return claims.exp * 1000 <= nowMs + skewSec * 1000
}

/** Fait correspondre une réponse /oidc/token à une session stockable, ou null si incomplète. */
export function sessionFromTokenResponse(raw: TokenEndpointResponse, nowMs: number = Date.now()): StoredSession | null {
	if (typeof raw.id_token !== 'string' || !raw.id_token) return null
	const idToken = raw.id_token
	const claims = parseUserClaims(idToken)
	if (!claims.sub || !claims.email) return null
	const accessToken = typeof raw.access_token === 'string' ? raw.access_token : ''
	const refreshToken = typeof raw.refresh_token === 'string' && raw.refresh_token ? raw.refresh_token : null
	const expiresIn = typeof raw.expires_in === 'number' && Number.isFinite(raw.expires_in) && raw.expires_in > 0 ? raw.expires_in : 3600
	const expiresAt = claims.exp !== null ? claims.exp * 1000 : nowMs + expiresIn * 1000
	return { idToken, accessToken, refreshToken, expiresAt, user: claims }
}

export function buildTokenRequestBody(input: {
	grantType: 'authorization_code' | 'refresh_token'
	clientId: string
	code?: string
	codeVerifier?: string
	redirectUri?: string
	refreshToken?: string
}): string {
	const params: Record<string, string> = { grant_type: input.grantType, client_id: input.clientId }
	if (input.grantType === 'authorization_code') {
		if (input.code) params.code = input.code
		if (input.codeVerifier) params.code_verifier = input.codeVerifier
		if (input.redirectUri) params.redirect_uri = input.redirectUri
	} else if (input.refreshToken) {
		params.refresh_token = input.refreshToken
	}
	return Object.entries(params)
		.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
		.join('&')
}

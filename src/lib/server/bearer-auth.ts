// Vérification des jetons Logto natifs pour l'app Android : Authorization: Bearer <id_token>.
// Uniquement côté serveur. L'ID token (JWT Logto RS256 ou ECDSA ES256/ES384, selon le JWKS du tenant)
// est vérifié signature, issuer, audience (app IDs autorisés), expiration et claims utilisateur.
// Aucun paquet JWT ajouté : WebCrypto (Node 22) suffit et évite une dépendance serveur.

export interface LogtoJwtClaims {
	sub: string
	email: string
	name: string
	picture: string
	[key: string]: unknown
}

export type VerifyResult =
	| { ok: true; claims: LogtoJwtClaims }
	| { ok: false; reason: string }

export interface VerifyOptions {
	endpoint: string | undefined | null
	appIds: Array<string | undefined | null>
	now?: number
	fetchImpl?: typeof fetch
}

type Jwk = {
	kty?: string
	kid?: string
	n?: string
	e?: string
	crv?: string
	x?: string
	y?: string
	alg?: string
	use?: string
}
type JwksResponse = { keys?: unknown }

const JWKS_TTL_MS = 60 * 60 * 1000
const CLOCK_SKEW_S = 30
// Logto self-hosted (auth.chetana.fr) publie une clé EC P-384 / ES384 ; le cloud peut signer RS256 ou ES256.
const SUPPORTED_ALGS = new Set(['RS256', 'ES256', 'ES384'])

let jwksCache: { uri: string; keys: Jwk[]; fetchedAt: number } | null = null

/** Vide le cache JWKS (tests, rotation de tenant). */
export function clearBearerJwksCache(): void {
	jwksCache = null
}

/** Extrait le jeton d'un en-tête Authorization. Retourne null si l'en-tête n'est pas Bearer. */
export function extractBearerToken(header: string | null): string | null | undefined {
	if (!header) return undefined
	const m = /^Bearer(?:\s+(.*))?$/i.exec(header.trim())
	if (!m) return undefined
	const token = (m[1] ?? '').trim()
	return token ? token : null
}

/** Base OIDC Logto sans slash final ni suffixe /oidc (accepte les deux formes d'endpoint). */
export function logtoOidcBase(endpoint: string | undefined | null): string {
	return (endpoint ?? '').trim().replace(/\/+$/, '').replace(/\/oidc$/i, '').replace(/\/+$/, '')
}

function decodeJsonPart(part: string): unknown {
	if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new Error('invalid base64url')
	const padded = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4)
	const bytes = Buffer.from(padded, 'base64')
	return JSON.parse(bytes.toString('utf8'))
}

function decodeBytes(part: string): Uint8Array {
	if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new Error('invalid base64url')
	const padded = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4)
	return new Uint8Array(Buffer.from(padded, 'base64'))
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v)
}

async function fetchJwks(uri: string, fetchImpl: typeof fetch, now: number, force: boolean): Promise<Jwk[]> {
	if (!force && jwksCache && jwksCache.uri === uri && now - jwksCache.fetchedAt < JWKS_TTL_MS) {
		return jwksCache.keys
	}
	const res = await fetchImpl(uri, { headers: { accept: 'application/json' } })
	if (!res.ok) throw new Error(`jwks http ${res.status}`)
	const body = (await res.json()) as JwksResponse
	const keys = Array.isArray(body?.keys)
		? body.keys.filter((k): k is Jwk => {
				if (!isRecord(k)) return false
				const rsa = typeof k.n === 'string' && typeof k.e === 'string'
				const ec = typeof k.crv === 'string' && typeof k.x === 'string' && typeof k.y === 'string'
				return k.kty === 'RSA' ? rsa : k.kty === 'EC' ? ec : false
			})
		: []
	if (!keys.length) throw new Error('jwks empty')
	jwksCache = { uri, keys, fetchedAt: now }
	return keys
}

function keySupportsAlg(jwk: Jwk, alg: string): boolean {
	if (jwk.alg && jwk.alg !== alg) return false
	if (alg === 'RS256') return jwk.kty === 'RSA' && typeof jwk.n === 'string' && typeof jwk.e === 'string'
	if (alg === 'ES256') return jwk.kty === 'EC' && jwk.crv === 'P-256' && typeof jwk.x === 'string' && typeof jwk.y === 'string'
	if (alg === 'ES384') return jwk.kty === 'EC' && jwk.crv === 'P-384' && typeof jwk.x === 'string' && typeof jwk.y === 'string'
	return false
}

function selectKey(keys: Jwk[], kid: string | undefined, alg: string): Jwk | undefined {
	const compatible = keys.filter((k) => keySupportsAlg(k, alg))
	if (kid) return compatible.find((k) => k.kid === kid)
	return compatible.length === 1 ? compatible[0] : undefined
}

function claimsOf(payload: Record<string, unknown>, nowMs: number, appIds: string[], issuer: string): VerifyResult {
	const nowS = Math.floor(nowMs / 1000)
	if (payload.iss !== issuer) return { ok: false, reason: 'issuer' }
	const aud = typeof payload.aud === 'string' ? [payload.aud] : Array.isArray(payload.aud) ? payload.aud : []
	if (!aud.some((a) => typeof a === 'string' && appIds.includes(a))) return { ok: false, reason: 'audience' }
	if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return { ok: false, reason: 'exp' }
	if (payload.exp + CLOCK_SKEW_S <= nowS) return { ok: false, reason: 'expired' }
	if (payload.nbf !== undefined) {
		if (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf)) return { ok: false, reason: 'nbf' }
		if (payload.nbf - CLOCK_SKEW_S > nowS) return { ok: false, reason: 'not-before' }
	}
	if (payload.iat !== undefined) {
		if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat)) return { ok: false, reason: 'iat' }
		if (payload.iat - CLOCK_SKEW_S > nowS) return { ok: false, reason: 'iat-future' }
	}
	if (typeof payload.sub !== 'string' || !payload.sub.trim()) return { ok: false, reason: 'sub' }
	if (typeof payload.email !== 'string' || !payload.email.includes('@')) return { ok: false, reason: 'email' }
	if (payload.name !== undefined && typeof payload.name !== 'string') return { ok: false, reason: 'name' }
	if (payload.picture !== undefined && typeof payload.picture !== 'string') return { ok: false, reason: 'picture' }

	return {
		ok: true,
		claims: {
			...payload,
			sub: payload.sub.trim(),
			email: payload.email.trim(),
			name: typeof payload.name === 'string' ? payload.name : '',
			picture: typeof payload.picture === 'string' ? payload.picture : '',
		},
	}
}

/**
 * Vérifie un JWT Logto (ID token d'une app native Logto, RS256/ES256/ES384) et retourne ses claims utilisateur.
 * Échoue toujours proprement (`{ok:false}`), ne lève jamais pour un jeton invalide.
 */
export async function verifyLogtoBearerToken(token: string, opts: VerifyOptions): Promise<VerifyResult> {
	try {
		const base = logtoOidcBase(opts.endpoint)
		if (!base) return { ok: false, reason: 'config-endpoint' }
		const issuer = `${base}/oidc`
		const appIds = [...new Set(opts.appIds.map((x) => (x ?? '').trim()).filter(Boolean))]
		if (!appIds.length) return { ok: false, reason: 'config-app-id' }

		const parts = token.trim().split('.')
		if (parts.length !== 3 || parts.some((p) => !p)) return { ok: false, reason: 'malformed' }
		const [headerB64, payloadB64, signatureB64] = parts

		let header: unknown
		let payload: unknown
		try {
			header = decodeJsonPart(headerB64)
			payload = decodeJsonPart(payloadB64)
		} catch {
			return { ok: false, reason: 'malformed' }
		}
		if (!isRecord(header) || !isRecord(payload)) return { ok: false, reason: 'malformed' }
		const alg = typeof header.alg === 'string' ? header.alg : ''
		if (!SUPPORTED_ALGS.has(alg)) return { ok: false, reason: 'alg' }
		if (header.kid !== undefined && typeof header.kid !== 'string') return { ok: false, reason: 'kid' }

		const now = opts.now ?? Date.now()
		const claims = claimsOf(payload, now, appIds, issuer)
		if (!claims.ok) return claims

		const fetchImpl = opts.fetchImpl ?? globalThis.fetch
		const uri = `${base}/oidc/jwks`
		const hadCache = Boolean(jwksCache && jwksCache.uri === uri)
		let keys = await fetchJwks(uri, fetchImpl, now, false)
		let jwk = selectKey(keys, header.kid as string | undefined, alg)
		if (!jwk && hadCache) {
			// Rotation possible d'une clé absente du cache : un seul refresh forcé.
			keys = await fetchJwks(uri, fetchImpl, now, true)
			jwk = selectKey(keys, header.kid as string | undefined, alg)
		}
		if (!jwk) return { ok: false, reason: 'kid' }

		const subtle = globalThis.crypto?.subtle
		if (!subtle) return { ok: false, reason: 'subtle-unavailable' }
		const signature = decodeBytes(signatureB64)
		const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`)
		let valid: boolean
		if (alg === 'RS256') {
			const key = await subtle.importKey(
				'jwk',
				{ kty: 'RSA', n: jwk.n!, e: jwk.e!, alg: 'RS256', ext: true },
				{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
				false,
				['verify']
			)
			valid = await subtle.verify('RSASSA-PKCS1-v1_5', key, signature as BufferSource, signingInput)
		} else {
			const namedCurve = alg === 'ES384' ? 'P-384' : 'P-256'
			const hash = alg === 'ES384' ? 'SHA-384' : 'SHA-256'
			const key = await subtle.importKey(
				'jwk',
				{ kty: 'EC', crv: jwk.crv!, x: jwk.x!, y: jwk.y!, alg, ext: true },
				{ name: 'ECDSA', namedCurve },
				false,
				['verify']
			)
			valid = await subtle.verify({ name: 'ECDSA', hash }, key, signature as BufferSource, signingInput)
		}
		if (!valid) return { ok: false, reason: 'signature' }

		return claims
	} catch (e) {
		return { ok: false, reason: `error: ${(e as Error)?.message ?? 'unknown'}` }
	}
}

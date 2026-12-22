import * as AuthSession from 'expo-auth-session'
import * as SecureStore from 'expo-secure-store'
import { appConfig } from './config'
import {
	buildTokenRequestBody,
	isIdTokenExpiring,
	sessionFromTokenResponse,
	type StoredSession,
	type TokenEndpointResponse,
} from './lib/auth-pkce'

export type { StoredSession } from './lib/auth-pkce'

const SESSION_KEY = 'lys_session_v1'

let cached: StoredSession | null | undefined
let refreshInFlight: Promise<StoredSession | null> | null = null

function isStoredSession(v: unknown): v is StoredSession {
	if (!v || typeof v !== 'object') return false
	const s = v as Partial<StoredSession>
	return (
		typeof s.idToken === 'string' &&
		typeof s.accessToken === 'string' &&
		typeof s.expiresAt === 'number' &&
		!!s.user &&
		typeof s.user.sub === 'string' &&
		typeof s.user.email === 'string'
	)
}

async function persist(session: StoredSession | null): Promise<void> {
	cached = session
	if (session) await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session))
	else await SecureStore.deleteItemAsync(SESSION_KEY)
}

export async function getSession(): Promise<StoredSession | null> {
	if (cached !== undefined) return cached
	try {
		const raw = await SecureStore.getItemAsync(SESSION_KEY)
		if (!raw) {
			cached = null
			return null
		}
		const parsed: unknown = JSON.parse(raw)
		if (isStoredSession(parsed)) {
			cached = parsed
			return parsed
		}
	} catch {
		// stockage corrompu/indisponible : on repart d'une session vide
	}
	await persist(null).catch(() => undefined)
	return null
}

function requireConfig(): void {
	if (!appConfig.valid) throw new Error(`Configuration incomplète : ${appConfig.errors.join(' ; ')}`)
}

async function fetchToken(discoveryTokenEndpoint: string, body: string): Promise<TokenEndpointResponse> {
	const res = await fetch(discoveryTokenEndpoint, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
		body,
	})
	let json: unknown = null
	try {
		json = await res.json()
	} catch {
		// réponse non JSON
	}
	if (!res.ok) {
		const err = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>
		const code = typeof err.error === 'string' ? err.error : `http_${res.status}`
		const desc = typeof err.error_description === 'string' ? ` — ${err.error_description}` : ''
		throw new Error(`Logto token ${res.status} : ${code}${desc}`)
	}
	return (json ?? {}) as TokenEndpointResponse
}

export interface SignInResult {
	session: StoredSession
	redirectUri: string
}

/** Connexion Logto native PKCE (pas de client secret, pas de @logto/rn). */
export async function signIn(): Promise<SignInResult> {
	requireConfig()
	const discovery = await AuthSession.fetchDiscoveryAsync(appConfig.issuer)
	if (!discovery.authorizationEndpoint || !discovery.tokenEndpoint) {
		throw new Error('Découverte OIDC Logto incomplète (authorization/token endpoint absents)')
	}
	const request = new AuthSession.AuthRequest({
		clientId: appConfig.logtoAppId,
		redirectUri: appConfig.redirectUri,
		scopes: ['openid', 'profile', 'email', 'offline_access'],
		responseType: AuthSession.ResponseType.Code,
		usePKCE: true,
		codeChallengeMethod: AuthSession.CodeChallengeMethod.S256,
		prompt: AuthSession.Prompt.Consent,
	})
	const result = await request.promptAsync({ authorizationEndpoint: discovery.authorizationEndpoint })
	if (result.type !== 'success') {
		const detail =
			result.type === 'error'
				? result.error?.description || result.error?.params?.error || result.error?.params?.error_description || 'erreur Logto'
				: result.type
		throw new Error(`Connexion annulée ou refusée (${detail})`)
	}
	const code = result.params?.code
	const codeVerifier = request.codeVerifier
	if (!code || !codeVerifier) throw new Error('Réponse Logto sans code d’autorisation')
	const raw = await fetchToken(
		discovery.tokenEndpoint,
		buildTokenRequestBody({
			grantType: 'authorization_code',
			clientId: appConfig.logtoAppId,
			code,
			codeVerifier,
			redirectUri: appConfig.redirectUri,
		})
	)
	const session = sessionFromTokenResponse(raw)
	if (!session) throw new Error('Réponse token Logto incomplète (id_token/email/sub absents)')
	await persist(session)
	return { session, redirectUri: appConfig.redirectUri }
}

/** Force le renouvellement via refresh_token ; null si impossible (session expirée/révoquée). */
export async function refreshSession(): Promise<StoredSession | null> {
	if (refreshInFlight) return refreshInFlight
	refreshInFlight = (async () => {
		requireConfig()
		const current = await getSession()
		if (!current?.refreshToken) return null
		try {
			const discovery = await AuthSession.fetchDiscoveryAsync(appConfig.issuer)
			if (!discovery.tokenEndpoint) return null
			const raw = await fetchToken(
				discovery.tokenEndpoint,
				buildTokenRequestBody({ grantType: 'refresh_token', clientId: appConfig.logtoAppId, refreshToken: current.refreshToken })
			)
			// Logto peut ne pas renvoyer de nouveau refresh_token (rotation non systématique) : on garde l'ancien.
			const merged: TokenEndpointResponse = {
				...raw,
				refresh_token: typeof raw.refresh_token === 'string' && raw.refresh_token ? raw.refresh_token : current.refreshToken,
			}
			const next = sessionFromTokenResponse(merged)
			if (!next) {
				await persist(null).catch(() => undefined)
				return null
			}
			await persist(next)
			return next
		} catch (e) {
			// 400/401 = refresh token invalide/révoqué : session morte. Erreur réseau : on garde la session pour réessayer.
			const msg = e instanceof Error ? e.message : String(e)
			if (/Logto token 4\d\d/.test(msg)) await persist(null).catch(() => undefined)
			else console.warn('[auth] refresh échoué:', msg)
			return null
		}
	})()
	try {
		return await refreshInFlight
	} finally {
		refreshInFlight = null
	}
}

/** ID token valide pour Authorization: Bearer, renouvelé automatiquement si proche de l'expiration. */
export async function getValidIdToken(opts: { forceRefresh?: boolean } = {}): Promise<string | null> {
	let session = await getSession()
	if (!session) return null
	if (opts.forceRefresh || isIdTokenExpiring(session.idToken)) {
		const refreshed = await refreshSession()
		if (refreshed) session = refreshed
	}
	if (!session || isIdTokenExpiring(session.idToken, Date.now(), 0)) return null
	return session.idToken
}

export async function signOut(): Promise<void> {
	const current = await getSession()
	// Best-effort : révoquer le refresh token côté Logto, puis toujours nettoyer le stockage local.
	if (current?.refreshToken && appConfig.valid) {
		try {
			const discovery = await AuthSession.fetchDiscoveryAsync(appConfig.issuer)
			const revocation = discovery.revocationEndpoint
			if (revocation) {
				const body =
					`token=${encodeURIComponent(current.refreshToken)}` +
					`&token_type_hint=refresh_token&client_id=${encodeURIComponent(appConfig.logtoAppId)}`
				await fetch(revocation, {
					method: 'POST',
					headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
					body,
				})
			}
		} catch {
			// déconnexion locale garantie même hors ligne
		}
	}
	await persist(null)
}

export function authorNameFromSession(session: StoredSession | null): string {
	const first = (session?.user.name ?? '').trim().split(/\s+/)[0]
	return first || 'Chet'
}

export { getSession as loadSession }

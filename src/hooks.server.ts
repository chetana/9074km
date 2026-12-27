import { handleLogto, UserScope } from '@logto/sveltekit'
import { env } from '$env/dynamic/private'
import { eq } from 'drizzle-orm'
import { sequence } from '@sveltejs/kit/hooks'
import type { Handle } from '@sveltejs/kit'
import { getDB } from '$lib/server/db'
import { users } from '$lib/server/schema'
import { rateLimitDecision } from '$lib/server/rate-limit'
import { createDevAuthHandle } from '$lib/server/dev-auth'
import { extractBearerToken, verifyLogtoBearerToken } from '$lib/server/bearer-auth'
import { parseAllowedEmails, isEmailAllowed, isAccessExemptPath, forbiddenResponse } from '$lib/server/access'
import { dev } from '$app/environment'

const LOGTO_COOKIE = 'logtoCookies'

// Rate-limit par IP, réservé aux visiteurs ANONYMES : un utilisateur connecté (autorisé) n'est jamais compté,
// sinon un évènement de plusieurs centaines de photos (une miniature chacune) déclenche des 429.
const RL_WINDOW_MS = 60_000
const RL_MAX_ANON = 120
// Partage public : une page puis une vignette par photo. Seaux séparés pour ne pas bloquer une grande galerie,
// tout en restant limités par IP (les pages, plus sévèrement : essais de jetons).
const RL_MAX_SHARE_MEDIA = 600
const RL_MAX_SHARE_PAGE = 60
const SHARE_MEDIA = /^\/partage\/[^/]+\/m\//
const rlHits = new Map<string, number[]>()
const rateLimit: Handle = ({ event, resolve }) => {
	if (event.url.pathname.startsWith('/_app/')) return resolve(event) // assets statiques immuables
	if (event.locals.dbUser) return resolve(event)

	const xff = event.request.headers.get('x-forwarded-for')
	if (!xff) return resolve(event) // pas de XFF = appel interne, non concerné
	const ip = xff.split(',')[0].trim() || 'unknown'
	const path = event.url.pathname
	const [bucket, max] = !path.startsWith('/partage/') ? ['', RL_MAX_ANON]
		: SHARE_MEDIA.test(path) ? ['m|', RL_MAX_SHARE_MEDIA] : ['p|', RL_MAX_SHARE_PAGE]
	const key = bucket + ip

	const now = Date.now()
	const { limited, hits } = rateLimitDecision(rlHits.get(key) ?? [], now, RL_WINDOW_MS, max)
	rlHits.set(key, hits)
	if (limited) {
		return new Response('Too many requests', { status: 429 })
	}
	if (rlHits.size > 3000) {
		for (const [k, v] of rlHits) if (!v.some((t) => now - t < RL_WINDOW_MS)) rlHits.delete(k)
	}
	return resolve(event)
}

// Quand un cookie est stale (encryption key ayant changé, token expiré non-refreshable...),
// on le nettoie avant que handleLogto ne tente de le lire.
const clearStaleCookie: Handle = async ({ event, resolve }) => {
	const response = await resolve(event)
	if (response.status === 500) {
		const text = await response.clone().text().catch(() => '')
		if (text.includes('invalid_token') || text.includes('Invalid token')) {
			// Renvoie une réponse 200 vide qui clear le cookie — évite la boucle de redirect
			return new Response(
				'<html><body><script>location.href="/"</script></body></html>',
				{
					status: 200,
					headers: {
						'Content-Type': 'text/html',
						'Set-Cookie': `${LOGTO_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`,
					},
				}
			)
		}
	}
	return response
}

const logtoHandler = handleLogto(
	{
		endpoint: env.LOGTO_ENDPOINT!,
		appId: env.LOGTO_APP_ID!,
		appSecret: env.LOGTO_APP_SECRET!,
		scopes: [UserScope.Email, UserScope.Profile],
	},
	{ encryptionKey: env.LOGTO_COOKIE_ENCRYPTION_KEY! },
	// fetchUserInfo: false (défaut) — les claims sub/email/name/picture viennent du JWT local
	// Évite un appel réseau à logto-core sur chaque requête (cold start en cascade)
)

// AI-DEV: Fast-path cold start — skip Logto si pas de cookie de session.
// Sans cette guard, chaque requête sans cookie appelait logto-core → +3-5s au cold start.
// Ne pas retirer ce check : logto-core est un service séparé sur Cloud Run,
// l'appeler systématiquement recréerait la cascade cold start (lys → logto-core → Supabase).
// EXCEPTION : /api/auth/ doit toujours passer par logto (locals.logtoClient requis pour signIn/callback/sign-out).
const logto: Handle = ({ event, resolve }) => {
	if (!event.cookies.get(LOGTO_COOKIE) && !event.url.pathname.startsWith('/api/auth/')) {
		return resolve(event)
	}
	return logtoHandler({ event, resolve })
}

// AI-DEV: Cache mémoire du mapping logtoId → user (id/name/picture stable, jamais changeant).
// AVANT : chaque requête faisait SELECT + UPDATE users (lastLoginAt=now()). Le chat poll toutes
// les 8s → 1 write/8s sur la Serverless SQL chetana-portfolio → base maintenue chaude 24/7 dès
// qu'un onglet est ouvert. La table users n'a que 2-3 lignes : pas d'éviction nécessaire.
// APRÈS : cache-hit < 1h = ZÉRO accès DB (le poll ne réveille plus la base). L'écriture de
// lastLoginAt est throttlée à 1×/h. Cache perdu au cold-start → 1 upsert au 1er accès (négligeable).
const userCache = new Map<string, { id: number; name: string; picture: string; lastWriteMs: number }>()
const WRITE_THROTTLE_MS = 60 * 60 * 1000 // 1 h

let lastDeniedLog = 0
const dbUser: Handle = async ({ event, resolve }) => {
	if (event.locals.user) {
		const userInfo = event.locals.user
		const logtoId = userInfo.sub
		const email = userInfo.email
		const name = userInfo.name ?? ''
		const picture = userInfo.picture ?? ''

		if (logtoId && email) {
			if (!isEmailAllowed(email, parseAllowedEmails(env.ALLOWED_EMAILS), { dev })) {
				if (Date.now() - lastDeniedLog > 300_000) { lastDeniedLog = Date.now(); console.warn('[access] compte non autorisé refusé') }
				if (isAccessExemptPath(event.url.pathname)) return resolve(event)
				return forbiddenResponse(event.url.pathname)
			}
			const now = Date.now()
			let cached = userCache.get(logtoId)

			if (!cached) {
				// Cache-miss (cold-start ou 1er accès) : un seul aller-retour DB, puis on mémorise.
				const db = getDB()
				let dbRow = (await db.select().from(users).where(eq(users.logtoId, logtoId)))[0]
				if (dbRow) {
					await db.update(users)
						.set({ lastLoginAt: new Date(), name: name || dbRow.name, picture: picture || dbRow.picture, email })
						.where(eq(users.id, dbRow.id))
				} else {
					dbRow = (await db.select().from(users).where(eq(users.email, email)))[0]
					if (dbRow) {
						await db.update(users)
							.set({ logtoId, lastLoginAt: new Date(), name: name || dbRow.name, picture: picture || dbRow.picture })
							.where(eq(users.id, dbRow.id))
					} else {
						const inserted = await db.insert(users).values({ email, name, picture, logtoId }).returning()
						dbRow = inserted[0]
					}
				}
				cached = { id: dbRow.id, name: dbRow.name ?? '', picture: dbRow.picture ?? '', lastWriteMs: now }
				userCache.set(logtoId, cached)
			} else if (now - cached.lastWriteMs > WRITE_THROTTLE_MS) {
				// Cache-hit mais lastLoginAt périmé (>1h) : une seule écriture throttlée.
				cached.lastWriteMs = now
				const db = getDB()
				await db.update(users)
					.set({ lastLoginAt: new Date(), name: name || cached.name, picture: picture || cached.picture, email })
					.where(eq(users.id, cached.id))
			}
			// Sinon (cache-hit, <1h) : AUCUN accès DB — le poll 8s ne réveille plus la base.

			event.locals.dbUser = {
				id: cached.id,
				email,
				name: name || cached.name || '',
				picture: picture || cached.picture || '',
			}
		}
	}

	return resolve(event)
}

// App Android native : Authorization: Bearer <id_token Logto> sur les routes /api/*.
// Vérifie le JWT RS256 contre le JWKS Logto, puis pose locals.user comme le ferait le cookie.
// dbUser applique ensuite la même allowlist ALLOWED_EMAILS et le même upsert users que le web.
const bearerUnauthorized = () =>
	new Response(JSON.stringify({ error: 'unauthorized' }), {
		status: 401,
		headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
	})

let lastBearerDeniedLog = 0
const bearerAuth: Handle = async ({ event, resolve }) => {
	if (!event.url.pathname.startsWith('/api/')) return resolve(event)
	const header = event.request.headers.get('authorization')
	if (!header) return resolve(event)
	const token = extractBearerToken(header)
	if (token === undefined) return resolve(event) // pas un schéma Bearer : comportement web inchangé
	if (token === null) return bearerUnauthorized()

	const result = await verifyLogtoBearerToken(token, {
		endpoint: env.LOGTO_ENDPOINT,
		appIds: [env.LOGTO_APP_ID, env.LOGTO_NATIVE_APP_ID],
	})
	if (!result.ok) {
		if (Date.now() - lastBearerDeniedLog > 300_000) {
			lastBearerDeniedLog = Date.now()
			console.warn('[auth] jeton Bearer refusé:', result.reason)
		}
		return bearerUnauthorized()
	}
	event.locals.user = {
		sub: result.claims.sub,
		email: result.claims.email,
		name: result.claims.name,
		picture: result.claims.picture,
	} as App.Locals['user']
	return resolve(event)
}

// DEV-ONLY (e2e) : E2E_AUTH_USER n'est lu que hors production, voir $lib/server/dev-auth.ts.
// Placé AVANT dbUser : une vraie session Logto (locals.user) garde la priorité côté dbUser.
const devAuth = createDevAuthHandle(() => ({ dev, nodeEnv: process.env.NODE_ENV, raw: env.E2E_AUTH_USER }))

export const handle = sequence(clearStaleCookie, bearerAuth, logto, devAuth, dbUser, rateLimit)

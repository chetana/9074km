import { describe, it, expect, beforeEach } from 'vitest'
import { generateKeyPairSync, sign } from 'node:crypto'
import {
	clearBearerJwksCache,
	extractBearerToken,
	logtoOidcBase,
	verifyLogtoBearerToken,
} from './bearer-auth'

const ENDPOINT = 'https://auth.example.test'
const APP_ID = 'native-app-id'
const NOW = Date.parse('2026-12-20T12:00:00Z')

function makeKey(kid: string) {
	const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
	const jwk = publicKey.export({ format: 'jwk' }) as { kty: string; n: string; e: string }
	return { kid, privateKey, jwk: { ...jwk, kid, alg: 'RS256', use: 'sig' } }
}

function makeEcKey(kid: string) {
	const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-384' })
	const jwk = publicKey.export({ format: 'jwk' }) as { kty: string; crv: string; x: string; y: string }
	return { kid, privateKey, jwk: { ...jwk, kid, alg: 'ES384', use: 'sig' } }
}

const b64url = (v: string | Buffer) => Buffer.from(v).toString('base64url')

function makeToken(
	key: ReturnType<typeof makeKey>,
	payload: Record<string, unknown> = {},
	header: Record<string, unknown> = {},
	signingKey = key.privateKey
): string {
	const h = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: key.kid, ...header }))
	const p = b64url(
		JSON.stringify({
			iss: `${ENDPOINT}/oidc`,
			aud: APP_ID,
			sub: 'user-1',
			email: 'chetana.yin@gmail.com',
			name: 'Chet',
			picture: 'https://x/p.png',
			iat: Math.floor(NOW / 1000) - 10,
			exp: Math.floor(NOW / 1000) + 3600,
			...payload,
		})
	)
	const sig = sign('RSA-SHA256', Buffer.from(`${h}.${p}`), signingKey)
	return `${h}.${p}.${b64url(sig)}`
}

// Jeton ES384 (format réel du Logto self-hosted auth.chetana.fr : clé EC P-384, signature JWS r||s).
function makeEcToken(
	key: ReturnType<typeof makeEcKey>,
	payload: Record<string, unknown> = {},
	header: Record<string, unknown> = {},
	signingKey = key.privateKey
): string {
	const h = b64url(JSON.stringify({ alg: 'ES384', typ: 'JWT', kid: key.kid, ...header }))
	const p = b64url(
		JSON.stringify({
			iss: `${ENDPOINT}/oidc`,
			aud: APP_ID,
			sub: 'user-1',
			email: 'chetana.yin@gmail.com',
			name: 'Chet',
			iat: Math.floor(NOW / 1000) - 10,
			exp: Math.floor(NOW / 1000) + 3600,
			...payload,
		})
	)
	const sig = sign('sha384', Buffer.from(`${h}.${p}`), { key: signingKey, dsaEncoding: 'ieee-p1363' })
	return `${h}.${p}.${b64url(sig)}`
}

function fetchJwks(keys: unknown[], state?: { calls: number }) {
	return (async () => {
		if (state) state.calls++
		return new Response(JSON.stringify({ keys }), { status: 200, headers: { 'content-type': 'application/json' } })
	}) as unknown as typeof fetch
}

describe('extractBearerToken / logtoOidcBase', () => {
	it('reconnaît Bearer (casse, espaces), refuse le reste', () => {
		expect(extractBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi')
		expect(extractBearerToken('bearer   abc')).toBe('abc')
		expect(extractBearerToken('Bearer ')).toBeNull()
		expect(extractBearerToken('Basic abc')).toBeUndefined()
		expect(extractBearerToken(null)).toBeUndefined()
	})
	it('normalise endpoint avec ou sans /oidc et slash final', () => {
		expect(logtoOidcBase('https://a.test')).toBe('https://a.test')
		expect(logtoOidcBase('https://a.test/')).toBe('https://a.test')
		expect(logtoOidcBase('https://a.test/oidc')).toBe('https://a.test')
		expect(logtoOidcBase('https://a.test/oidc/')).toBe('https://a.test')
		expect(logtoOidcBase('  ')).toBe('')
	})
})

describe('verifyLogtoBearerToken (RS256 + JWKS)', () => {
	const key = makeKey('kid-1')
	beforeEach(() => clearBearerJwksCache())

	const verify = (token: string, extra: Partial<Parameters<typeof verifyLogtoBearerToken>[1]> = {}) =>
		verifyLogtoBearerToken(token, {
			endpoint: ENDPOINT,
			appIds: [APP_ID],
			now: NOW,
			fetchImpl: fetchJwks([key.jwk]),
			...extra,
		})

	it('accepte un ID token valide et extrait sub/email/name/picture', async () => {
		const res = await verify(makeToken(key))
		expect(res).toEqual({
			ok: true,
			claims: expect.objectContaining({
				sub: 'user-1',
				email: 'chetana.yin@gmail.com',
				name: 'Chet',
				picture: 'https://x/p.png',
			}),
		})
	})

	it('accepte un ID token ES384 signé par une clé EC P-384 du JWKS (Logto self-hosted)', async () => {
		const ec = makeEcKey('ec-kid-1')
		const res = await verifyLogtoBearerToken(makeEcToken(ec), {
			endpoint: ENDPOINT,
			appIds: [APP_ID],
			now: NOW,
			fetchImpl: fetchJwks([{ ...ec.jwk, use: 'sig' }]),
		})
		expect(res).toEqual({
			ok: true,
			claims: expect.objectContaining({ sub: 'user-1', email: 'chetana.yin@gmail.com' }),
		})
	})

	it('refuse une signature ES384 falsifiée ou une clé EC sans rapport', async () => {
		const ec = makeEcKey('ec-kid-1')
		const other = makeEcKey('ec-kid-1')
		const res1 = await verifyLogtoBearerToken(makeEcToken(ec, {}, {}, other.privateKey), {
			endpoint: ENDPOINT,
			appIds: [APP_ID],
			now: NOW,
			fetchImpl: fetchJwks([ec.jwk]),
		})
		expect(res1).toEqual({ ok: false, reason: 'signature' })
		// Jeton ES384 annoncé avec une clé RSA dans le JWKS : aucune clé compatible → kid
		clearBearerJwksCache()
		const res2 = await verifyLogtoBearerToken(makeEcToken(ec), {
			endpoint: ENDPOINT,
			appIds: [APP_ID],
			now: NOW,
			fetchImpl: fetchJwks([key.jwk]),
		})
		expect(res2).toEqual({ ok: false, reason: 'kid' })
	})

	it('accepte un endpoint fourni avec /oidc et un aud en tableau', async () => {
		const res = await verify(makeToken(key, { aud: ['autre', APP_ID] }), { endpoint: `${ENDPOINT}/oidc/` })
		expect(res.ok).toBe(true)
	})

	it('accepte le second app ID (app native distincte de l\'app web)', async () => {
		const res = await verify(makeToken(key, { aud: 'other-native' }), { appIds: [APP_ID, 'other-native'] })
		expect(res.ok).toBe(true)
	})

	it('refuse une signature falsifiée', async () => {
		const other = makeKey('kid-1')
		const res = await verify(makeToken(key, {}, {}, other.privateKey))
		expect(res).toEqual({ ok: false, reason: 'signature' })
	})

	it('refuse un jeton expiré, un aud/iss incorrect, un alg non RS256', async () => {
		expect((await verify(makeToken(key, { exp: Math.floor(NOW / 1000) - 60 }))).ok).toBe(false)
		expect(await verify(makeToken(key, { exp: Math.floor(NOW / 1000) - 60 }))).toEqual({ ok: false, reason: 'expired' })
		expect(await verify(makeToken(key, { aud: 'web-app' }))).toEqual({ ok: false, reason: 'audience' })
		expect(await verify(makeToken(key, { iss: 'https://evil.test/oidc' }))).toEqual({ ok: false, reason: 'issuer' })
		expect(await verify(makeToken(key, {}, { alg: 'none' }))).toEqual({ ok: false, reason: 'alg' })
		expect(await verify(makeToken(key, {}, { alg: 'HS256' }))).toEqual({ ok: false, reason: 'alg' })
	})

	it('refuse un jeton malformé ou sans email', async () => {
		expect(await verify('pas.un.jwt')).toEqual({ ok: false, reason: 'malformed' })
		expect(await verify('a.b')).toEqual({ ok: false, reason: 'malformed' })
		expect(await verify(makeToken(key, { email: undefined }))).toEqual({ ok: false, reason: 'email' })
		expect(await verify(makeToken(key, { sub: '' }))).toEqual({ ok: false, reason: 'sub' })
	})

	it('refuse si endpoint ou appIds manquent (échec fermé)', async () => {
		expect(await verify(makeToken(key), { endpoint: '' })).toEqual({ ok: false, reason: 'config-endpoint' })
		expect(await verify(makeToken(key), { appIds: [] })).toEqual({ ok: false, reason: 'config-app-id' })
	})

	it('refuse un kid inconnu sans clé correspondante', async () => {
		const res = await verify(makeToken(key, {}, { kid: 'inconnu' }))
		expect(res).toEqual({ ok: false, reason: 'kid' })
	})

	it('met le JWKS en cache puis le rafraîchit si le kid a tourné', async () => {
		const state = { calls: 0 }
		const key2 = makeKey('kid-2')
		let keys: unknown[] = [key.jwk]
		const fetchImpl = (async () => {
			state.calls++
			return new Response(JSON.stringify({ keys }), { status: 200 })
		}) as unknown as typeof fetch

		expect((await verify(makeToken(key), { fetchImpl })).ok).toBe(true)
		expect((await verify(makeToken(key), { fetchImpl })).ok).toBe(true)
		expect(state.calls).toBe(1)

		keys = [key.jwk, key2.jwk]
		expect((await verify(makeToken(key2), { fetchImpl })).ok).toBe(true)
		expect(state.calls).toBe(2)
	})

	it('ne lève jamais si le JWKS est indisponible ou invalide', async () => {
		const bad = (async () => new Response('nope', { status: 503 })) as unknown as typeof fetch
		expect(await verify(makeToken(key), { fetchImpl: bad })).toMatchObject({ ok: false })
		const garbage = (async () => new Response('{"keys":[]}', { status: 200 })) as unknown as typeof fetch
		expect(await verify(makeToken(key), { fetchImpl: garbage })).toMatchObject({ ok: false })
		const throws = (async () => { throw new Error('offline') }) as unknown as typeof fetch
		expect(await verify(makeToken(key), { fetchImpl: throws })).toMatchObject({ ok: false })
	})
})

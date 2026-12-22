import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { generateKeyPairSync, sign } from 'node:crypto'
import { clearBearerJwksCache } from './bearer-auth'

const state: {
	env: Record<string, string | undefined>
	logtoUser: any
	dbRows: any[]
	inserted: any[]
} = {
	env: {},
	logtoUser: undefined,
	dbRows: [],
	inserted: [],
}

vi.mock('$env/dynamic/private', () => ({ env: new Proxy({}, { get: (_t, k: string) => state.env[k] }) }))
vi.mock('$app/environment', () => ({ dev: false }))
vi.mock('@logto/sveltekit', () => ({
	handleLogto: () => ({ event, resolve }: any) => {
		if (state.logtoUser) event.locals.user = state.logtoUser
		return resolve(event)
	},
	UserScope: { Email: 'email', Profile: 'profile' },
}))
vi.mock('@sveltejs/kit/hooks', () => ({
	sequence: (...hs: any[]) => async ({ event, resolve }: any) => {
		const run = (i: number, ev: any): any =>
			i === hs.length ? resolve(ev) : hs[i]({ event: ev, resolve: (e: any) => run(i + 1, e) })
		return run(0, event)
	},
}))
vi.mock('$lib/server/db', () => ({
	getDB: () => ({
		select: () => ({ from: () => ({ where: async () => state.dbRows }) }),
		update: () => ({ set: () => ({ where: async () => undefined }) }),
		insert: () => ({
			values: (v: any) => ({
				returning: async () => {
					state.inserted.push(v)
					return [{ id: 99, name: v.name, picture: v.picture }]
				},
			}),
		}),
	}),
}))

const ENDPOINT = 'https://auth.example.test'
const APP_ID = 'native-app-id'
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...(publicKey.export({ format: 'jwk' }) as object), kid: 'kid-1', alg: 'RS256', use: 'sig' }

function makeToken(payload: Record<string, unknown> = {}): string {
	const now = Math.floor(Date.now() / 1000)
	const h = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'kid-1' })).toString('base64url')
	const p = Buffer.from(
		JSON.stringify({
			iss: `${ENDPOINT}/oidc`,
			aud: APP_ID,
			sub: 'user-1',
			email: 'chetana.yin@gmail.com',
			name: 'Chet',
			iat: now - 5,
			exp: now + 3600,
			...payload,
		})
	).toString('base64url')
	const sig = sign('RSA-SHA256', Buffer.from(`${h}.${p}`), privateKey)
	return `${h}.${p}.${sig.toString('base64url')}`
}

const mkEvent = (path: string, headers: Record<string, string> = {}) => ({
	url: new URL('http://x' + path),
	request: new Request('http://x' + path, { headers }),
	cookies: { get: () => undefined },
	locals: {} as any,
})

const run = async (path: string, headers: Record<string, string> = {}) => {
	const { handle } = await import('../../hooks.server')
	const ev = mkEvent(path, headers)
	const res: Response = await (handle as any)({
		event: ev,
		resolve: async () => new Response('ok', { status: 200 }),
	})
	return { res, ev }
}

beforeEach(() => {
	vi.resetModules()
	clearBearerJwksCache()
	state.env = {
		ALLOWED_EMAILS: 'chetana.yin@gmail.com,vornsoklyly28@gmail.com',
		LOGTO_ENDPOINT: ENDPOINT,
		LOGTO_APP_ID: 'web-app-id',
		LOGTO_NATIVE_APP_ID: APP_ID,
		LOGTO_APP_SECRET: 'x',
		LOGTO_COOKIE_ENCRYPTION_KEY: 'x',
	}
	state.logtoUser = undefined
	state.dbRows = [{ id: 1, name: 'Chet', picture: '', email: 'chetana.yin@gmail.com' }]
	state.inserted = []
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 }))
	)
})
afterEach(() => {
	vi.unstubAllGlobals()
})

describe('hooks.server.ts — jeton Bearer Logto natif', () => {
	it('un ID token valide authentifie /api/* et pose locals.dbUser', async () => {
		const { res, ev } = await run('/api/coffre/events', { authorization: `Bearer ${makeToken()}` })
		expect(res.status).toBe(200)
		expect(ev.locals.dbUser).toMatchObject({ id: 1, email: 'chetana.yin@gmail.com', name: 'Chet' })
	})

	it('un compte hors ALLOWED_EMAILS est refusé en 403 sans ligne créée', async () => {
		state.dbRows = []
		const { res, ev } = await run('/api/coffre/events', {
			authorization: `Bearer ${makeToken({ sub: 'pirate', email: 'pirate@example.test' })}`,
		})
		expect(res.status).toBe(403)
		expect(ev.locals.dbUser).toBeUndefined()
		expect(state.inserted).toHaveLength(0)
	})

	it('jeton invalide ou falsifié : 401 JSON, aucun dbUser', async () => {
		state.dbRows = []
		const { res, ev } = await run('/api/coffre/sign-upload', { authorization: 'Bearer pas.un.jwt' })
		expect(res.status).toBe(401)
		expect(res.headers.get('content-type')).toContain('application/json')
		expect(await res.json()).toEqual({ error: 'unauthorized' })
		expect(ev.locals.dbUser).toBeUndefined()
		expect(state.inserted).toHaveLength(0)
	})

	it('Bearer vide : 401 ; Basic ou absence d\'en-tête : comportement inchangé', async () => {
		expect((await run('/api/coffre/events', { authorization: 'Bearer ' })).res.status).toBe(401)
		expect((await run('/api/coffre/events', { authorization: 'Basic abc' })).res.status).toBe(200)
		expect((await run('/api/coffre/events')).res.status).toBe(200)
	})

	it('ignore un Authorization sur une page non-/api (pas de 401 HTML parasite)', async () => {
		const { res, ev } = await run('/coffre', { authorization: 'Bearer invalide' })
		expect(res.status).toBe(200)
		expect(ev.locals.dbUser).toBeUndefined()
	})

	it('le Bearer est exempté du rate-limit anonyme comme une session connectée', async () => {
		const { handle } = await import('../../hooks.server')
		const token = makeToken()
		let blocked = 0
		for (let i = 0; i < 130; i++) {
			const ev = mkEvent('/api/coffre/events', { authorization: `Bearer ${token}`, 'x-forwarded-for': '7.7.7.7' })
			const r = (await (handle as any)({ event: ev, resolve: async () => new Response('ok') })) as Response
			if (r.status === 429) blocked++
		}
		expect(blocked).toBe(0)
	})

	it('accepte l\'app web (LOGTO_APP_ID) en plus de l\'app native', async () => {
		const { res } = await run('/api/coffre/events', {
			authorization: `Bearer ${makeToken({ aud: 'web-app-id' })}`,
		})
		expect(res.status).toBe(200)
	})
})

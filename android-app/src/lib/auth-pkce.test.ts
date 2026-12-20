import { test } from 'node:test'
import assert from 'node:assert/strict'
import { base64ToBase64Url, bytesToBase64, buildTokenRequestBody, decodeJwtPayload, isIdTokenExpiring, parseUserClaims, sessionFromTokenResponse } from './auth-pkce.ts'

function makeIdToken(payload: Record<string, unknown>): string {
	const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
	return `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc(payload)}.sig`
}

const NOW = Date.parse('2026-12-20T12:00:00Z')
const NOW_S = Math.floor(NOW / 1000)

test('base64url et décodage payload JWT', () => {
	assert.equal(base64ToBase64Url('YWJj+/=='), 'YWJj-_')
	assert.equal(bytesToBase64(new Uint8Array([97, 98, 99])), 'YWJj')
	const token = makeIdToken({ sub: 'u1', email: 'c@example.test', name: 'Chétana', exp: NOW_S + 3600 })
	const p = decodeJwtPayload(token)
	assert.equal(p?.sub, 'u1')
	assert.equal(p?.name, 'Chétana')
	assert.deepEqual(parseUserClaims(token), { sub: 'u1', email: 'c@example.test', name: 'Chétana', picture: '', exp: NOW_S + 3600 })
	assert.equal(decodeJwtPayload('bad'), null)
	assert.equal(decodeJwtPayload('a.b.c'), null)
})

test('isIdTokenExpiring : absent/illisible/expiré proche → true', () => {
	const valid = makeIdToken({ sub: 'u', email: 'c@x.test', exp: NOW_S + 3600 })
	assert.equal(isIdTokenExpiring(valid, NOW), false)
	const soon = makeIdToken({ sub: 'u', email: 'c@x.test', exp: NOW_S + 30 })
	assert.equal(isIdTokenExpiring(soon, NOW), true)
	assert.equal(isIdTokenExpiring('bad', NOW), true)
	assert.equal(isIdTokenExpiring(null, NOW), true)
	const noExp = makeIdToken({ sub: 'u', email: 'c@x.test' })
	assert.equal(isIdTokenExpiring(noExp, NOW), true)
})

test('sessionFromTokenResponse refuse les réponses incomplètes', () => {
	const idToken = makeIdToken({ sub: 'u1', email: 'c@example.test', exp: NOW_S + 3600 })
	const s = sessionFromTokenResponse({ id_token: idToken, access_token: 'at', refresh_token: 'rt', expires_in: 3600 }, NOW)
	assert.ok(s)
	assert.equal(s?.idToken, idToken)
	assert.equal(s?.refreshToken, 'rt')
	assert.equal(s?.expiresAt, (NOW_S + 3600) * 1000)
	assert.equal(sessionFromTokenResponse({ access_token: 'at' }, NOW), null)
	assert.equal(sessionFromTokenResponse({ id_token: makeIdToken({ sub: 'u1' }) }, NOW), null) // pas d'email
	assert.equal(sessionFromTokenResponse({ id_token: makeIdToken({ email: 'c@x.test' }) }, NOW), null) // pas de sub
})

test('buildTokenRequestBody encode authorization_code et refresh_token', () => {
	const a = buildTokenRequestBody({ grantType: 'authorization_code', clientId: 'app', code: 'c+1', codeVerifier: 'v/2', redirectUri: 'lyssave://callback' })
	assert.equal(a, 'grant_type=authorization_code&client_id=app&code=c%2B1&code_verifier=v%2F2&redirect_uri=lyssave%3A%2F%2Fcallback')
	const r = buildTokenRequestBody({ grantType: 'refresh_token', clientId: 'app', refreshToken: 'r t' })
	assert.equal(r, 'grant_type=refresh_token&client_id=app&refresh_token=r%20t')
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backgroundAllowed, isAuthErrorStatus, nextItemsForRun, progressStats } from './queue-logic.ts'
import { resolveAppConfig } from './config-core.ts'

const item = (over: Record<string, unknown> = {}) => ({
	assetId: 'a',
	uri: 'content://x',
	filename: 'a.jpg',
	mediaType: 'photo' as const,
	width: 100,
	height: 100,
	durationMs: null,
	creationTime: 1,
	originalSize: 1000,
	status: 'pending' as const,
	attempts: 0,
	lastError: null,
	remotePath: null,
	stagedUri: null,
	stagedSize: null,
	contentType: null,
	uploadedSize: null,
	takenAt: null,
	takenOffset: null,
	lat: null,
	lng: null,
	make: null,
	model: null,
	addedAt: 1,
	updatedAt: 1,
	...over,
})

test('nextItemsForRun : ordre chronologique, reprise uploading/uploaded, échecs selon la source', () => {
	const items = [
		item({ assetId: 'c', status: 'pending', creationTime: 300 }),
		item({ assetId: 'a', status: 'pending', creationTime: 100 }),
		item({ assetId: 'b', status: 'uploaded', creationTime: 200 }),
		item({ assetId: 'd', status: 'done', creationTime: 50 }),
		item({ assetId: 'e', status: 'failed', creationTime: 400, attempts: 1 }),
		item({ assetId: 'f', status: 'failed', creationTime: 500, attempts: 3 }),
	]
	assert.deepEqual(nextItemsForRun(items, { source: 'background' }).map((i) => i.assetId), ['a', 'b', 'c', 'e'])
	assert.deepEqual(nextItemsForRun(items, { source: 'manual' }).map((i) => i.assetId), ['a', 'b', 'c', 'e', 'f'])
})

test('progressStats calcule done/failed/percent', () => {
	const items = [item({ status: 'done', uploadedSize: 500 }), item({ status: 'pending' }), item({ status: 'failed' }), item({ status: 'done' })]
	const p = progressStats(items, 0.5)
	assert.equal(p.total, 4)
	assert.equal(p.done, 2)
	assert.equal(p.failed, 1)
	assert.equal(p.remaining, 2)
	assert.equal(p.percent, 63) // (2 + 0.5) / 4 = 62.5 → 63
	assert.equal(p.doneBytes, 1500)
	assert.equal(progressStats([], 0).percent, 0)
})

test('backgroundAllowed : Wi-Fi + connecté + en charge uniquement', () => {
	const ok = { networkType: 'WIFI', isConnected: true, isInternetReachable: true, batteryState: 'CHARGING' }
	assert.equal(backgroundAllowed(ok).allowed, true)
	assert.equal(backgroundAllowed({ ...ok, batteryState: 'FULL' }).allowed, true)
	assert.equal(backgroundAllowed({ ...ok, networkType: 'CELLULAR' }).reason, 'pas-en-wifi')
	assert.equal(backgroundAllowed({ ...ok, batteryState: 'UNPLUGGED' }).reason, 'pas-en-charge')
	assert.equal(backgroundAllowed({ ...ok, isConnected: false }).reason, 'hors-ligne')
})

test('resolveAppConfig valide et normalise les URLs', () => {
	const ok = resolveAppConfig({ apiUrl: 'https://lys.chetana.fr/', logtoEndpoint: 'https://auth.chetana.fr/oidc/', logtoAppId: 'app123', redirectUri: 'lyssave://callback' })
	assert.equal(ok.valid, true)
	assert.equal(ok.apiUrl, 'https://lys.chetana.fr')
	assert.equal(ok.logtoBase, 'https://auth.chetana.fr')
	assert.equal(ok.issuer, 'https://auth.chetana.fr/oidc')
	assert.equal(ok.discoveryUrl, 'https://auth.chetana.fr/oidc/.well-known/openid-configuration')
	const missing = resolveAppConfig({})
	assert.equal(missing.valid, false)
	assert.ok(missing.errors.length >= 2)
	assert.equal(isAuthErrorStatus(401), true)
	assert.equal(isAuthErrorStatus(500), false)
})

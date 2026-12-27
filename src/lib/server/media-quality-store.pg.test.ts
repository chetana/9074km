// Intégration sur Postgres local JETABLE (voir events-store.pg.test.ts) : TEST_PG_URL=… npx vitest run media-quality-store.pg
import { describe, it, expect, vi, beforeAll } from 'vitest'

const isLocal = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.TEST_PG_URL ?? '')
vi.mock('$env/dynamic/private', () => ({ env: { DATABASE_URL: process.env.TEST_PG_URL } }))

import { sql } from 'drizzle-orm'
import { getDB } from './db'
import { ensureCoffreSchema } from './coffre-db'
import { readQuality, saveQuality, clearQuality } from './media-quality-store'
import { forgetMediaPath } from './events-store'

const metrics = { dhash: '0f0f0f0f0f0f0f0f', sharpness: 12.5, brightness: 100, width: 1600, height: 1200, bytes: 3_000_000_000 }

describe.skipIf(!isLocal)('media-quality-store (Postgres local jetable)', () => {
	const a = "2026/10/11/l'a.jpg", b = '2026/10/11/b.jpg'
	beforeAll(async () => {
		await getDB().execute(sql`CREATE TABLE IF NOT EXISTS users (id serial PRIMARY KEY, email text NOT NULL UNIQUE, name text, picture text, google_id text UNIQUE, logto_id text UNIQUE, created_at timestamp DEFAULT now(), last_login_at timestamp DEFAULT now())`)
		await ensureCoffreSchema()
		await clearQuality([a, b])
	})

	it('écrit, relit, remplace (upsert), mémorise une erreur, efface', async () => {
		await saveQuality({ path: a, ...metrics, error: null })
		await saveQuality({ path: a, ...metrics, sharpness: 40, error: null })
		await saveQuality({ path: b, error: 'unsupported' })
		const got = await readQuality([a, b, 'absent'])
		expect(got.find((r) => r.path === a)).toEqual({ path: a, ...metrics, sharpness: 40, error: null })
		expect(got.find((r) => r.path === b)).toMatchObject({ error: 'unsupported', sharpness: 0 })
		expect(await readQuality([])).toEqual([])
		await forgetMediaPath(a)
		await clearQuality([b])
		expect(await readQuality([a, b])).toEqual([])
	})
})

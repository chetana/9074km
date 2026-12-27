// Intégration sur Postgres JETABLE local uniquement (TEST_PG_URL) : migration 006 et cache du résumé.
import { describe, it, expect, vi, beforeAll } from 'vitest'

const URL_ = process.env.TEST_PG_URL ?? ''
const isLocal = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)(:\d+)?\//.test(URL_)

vi.mock('$env/dynamic/private', () => ({ env: { DATABASE_URL: process.env.TEST_PG_URL } }))

import { sql } from 'drizzle-orm'
import { getDB } from './db'
import { ensureCoffreSchema, resetCoffreSchemaForTests } from './coffre-db'
import { getSummaryRow, saveSummaryRow } from './event-summary-store'

describe.skipIf(!isLocal)('event-summary-store (Postgres local jetable)', () => {
	let id = 0
	beforeAll(async () => {
		const db = getDB()
		await db.execute(sql`CREATE TABLE IF NOT EXISTS users (id serial PRIMARY KEY, email text NOT NULL UNIQUE, name text, picture text, google_id text UNIQUE, logto_id text UNIQUE, created_at timestamp DEFAULT now(), last_login_at timestamp DEFAULT now())`)
		const u: any = await db.execute(sql`INSERT INTO users (email) VALUES ('s@t') ON CONFLICT (email) DO UPDATE SET name = 'x' RETURNING id`)
		await ensureCoffreSchema()
		resetCoffreSchemaForTests()
		await ensureCoffreSchema() // idempotente
		const e: any = await db.execute(sql`INSERT INTO events (name_fr, name_en, name_kh, name_src_lang, date_start, date_end, created_by)
			VALUES ('a', 'a', 'a', 'fr', '2026-12-26', '2026-12-26', ${(u.rows ?? u)[0].id}) RETURNING id`)
		id = (e.rows ?? e)[0].id
	})

	it('écrit, relit, remplace (un seul par évènement) et suit la suppression', async () => {
		expect(await getSummaryRow(id)).toBeNull()
		await saveSummaryRow(id, { hash: 'h1', source: 'template', frText: 'f', khText: 'ក' })
		await saveSummaryRow(id, { hash: 'h2', source: 'ai', frText: 'f2', khText: 'ខ', model: 'm' })
		const row = (await getSummaryRow(id))!
		expect(row).toMatchObject({ hash: 'h2', source: 'ai', frText: 'f2', khText: 'ខ' })
		expect(row.ageMs).toBeGreaterThanOrEqual(0)
		expect(row.ageMs).toBeLessThan(60_000)
		await getDB().execute(sql`DELETE FROM events WHERE id = ${id}`)
		expect(await getSummaryRow(id)).toBeNull()
	})
})

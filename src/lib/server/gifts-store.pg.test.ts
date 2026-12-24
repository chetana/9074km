// Test d'intégration sur un Postgres JETABLE : lancé seulement si TEST_PG_URL pointe vers localhost.
// Ex : docker run --rm -e POSTGRES_PASSWORD=t -e POSTGRES_DB=t -p 54329:5432 postgres:16-alpine
// puis TEST_PG_URL=postgres://postgres:t@127.0.0.1:54329/t npx vitest run gifts-store.pg
import { describe, it, expect, vi, beforeAll } from 'vitest'

const URL_ = process.env.TEST_PG_URL ?? ''
const isLocal = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)(:\d+)?\//.test(URL_)

vi.mock('$env/dynamic/private', () => ({ env: { DATABASE_URL: process.env.TEST_PG_URL } }))

import { getDB } from './db'
import { sql } from 'drizzle-orm'
import { ensureCoffreSchema } from './coffre-db'
import { listGifts, getGift, createGift, patchGift, softDeleteGift } from './gifts-store'
import type { CreateGiftInput } from './gifts-validate'

const input = (o: Partial<CreateGiftInput> = {}): CreateGiftInput => ({
	dateStart: '2026-12-24', title: 'Les tasses de Noël', titleKh: 'ពែងបុណ្យណូអែល',
	story: 'Choisies ensemble.', storyKh: null, giver: 'nous', giverLabel: null, kind: 'cadeau',
	media: ['cadeaux/2026/12/24/a.jpg'], ...o,
})

describe.skipIf(!isLocal)('gifts-store (Postgres local jetable)', () => {
	beforeAll(async () => {
		await getDB().execute(sql`CREATE TABLE IF NOT EXISTS users (id serial PRIMARY KEY, email text NOT NULL UNIQUE, name text, picture text, google_id text UNIQUE, logto_id text UNIQUE, created_at timestamp DEFAULT now(), last_login_at timestamp DEFAULT now())`)
		await ensureCoffreSchema()
		await getDB().execute(sql`TRUNCATE gifts RESTART IDENTITY CASCADE`)
	})

	it('crée, relit et liste en ordre chronologique date ASC puis id ASC', async () => {
		const b = await createGift(input({ dateStart: '2026-12-03', title: 'Bracelet' }))
		const a = await createGift(input({ dateStart: '2026-10-29', title: 'Disneyland', kind: 'cadeau' }))
		const c = await createGift(input({ dateStart: '2026-12-03', title: 'Manteau' }))
		expect(b.id).toBeGreaterThan(0)
		expect(await getGift(a.id)).toEqual(a)
		expect(a.media).toEqual(['cadeaux/2026/12/24/a.jpg'])
		expect((await listGifts()).map((g) => g.title)).toEqual(['Disneyland', 'Bracelet', 'Manteau'])
		expect((await listGifts()).map((g) => g.id)).toEqual([a.id, b.id, c.id])
	})

	it('patch partiel (y compris null), soft delete retire de la liste et get renvoie null', async () => {
		const g = await createGift(input({ title: 'À corriger' }))
		const p = await patchGift(g.id, { title: 'Corrigé', titleKh: null, giver: 'autres', giverLabel: 'Kevin & Barbara', kind: 'souvenir', media: [] })
		expect(p).toMatchObject({ title: 'Corrigé', titleKh: null, giver: 'autres', giverLabel: 'Kevin & Barbara', kind: 'souvenir', media: [] })
		expect(await softDeleteGift(g.id)).toBe(true)
		expect(await softDeleteGift(g.id)).toBe(false)
		expect(await getGift(g.id)).toBeNull()
		expect(await patchGift(g.id, { title: 'x' })).toBeNull()
		expect((await listGifts()).some((x) => x.id === g.id)).toBe(false)
	})

	it('contraintes SQL : giver et kind invalides refusés', async () => {
		await expect(getDB().execute(sql`INSERT INTO gifts (date_start, title, giver) VALUES ('2026-12-24', 'x', 'nope')`)).rejects.toBeTruthy()
		await expect(getDB().execute(sql`INSERT INTO gifts (date_start, title, kind) VALUES ('2026-12-24', 'x', 'nope')`)).rejects.toBeTruthy()
	})
})

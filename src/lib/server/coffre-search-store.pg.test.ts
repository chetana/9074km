// Recherche SQL sur un Postgres JETABLE (voir events-store.pg.test.ts) : TEST_PG_URL en localhost uniquement.
import { describe, it, expect, vi, beforeAll } from 'vitest'

const URL_ = process.env.TEST_PG_URL ?? ''
const isLocal = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)(:\d+)?\//.test(URL_)

vi.mock('$env/dynamic/private', () => ({ env: { DATABASE_URL: process.env.TEST_PG_URL } }))

import { sql } from 'drizzle-orm'
import { getDB } from './db'
import { ensureCoffreSchema } from './coffre-db'
import { searchMedia } from './coffre-search-store'
import { parseQuery } from '../coffre-search'

const run = (q: string, kind: 'all' | 'image' | 'video' = 'all', sort: 'asc' | 'desc' = 'asc', limit = 60) =>
	searchMedia(parseQuery(q), kind, sort, limit)
const paths = async (...a: Parameters<typeof run>) => (await run(...a)).items.map((i) => i.path)

const XMAS = '2025/12/25/Noe\u0308l_sapin.jpg' // nom décomposé (NFD), comme envoyé par un Mac
const DEF = '2026/12/26/defense.jpg'
const VID = '2026/12/26/clip.mp4'
const OLD = '2026/10/10/100%_ok.jpg'
const ONLY_EVENT = '2024/03/02/ancienne.jpg' // rattachée à un évènement mais absente de l'index media
const GONE = '2026/12/26/supprimee.jpg'
const DEAD_EVENT = '2023/01/01/fantome.jpg'

describe.skipIf(!isLocal)('searchMedia (Postgres local jetable)', () => {
	beforeAll(async () => {
		const db = getDB()
		await db.execute(sql`CREATE TABLE IF NOT EXISTS users (id serial PRIMARY KEY, email text NOT NULL UNIQUE, name text, picture text, google_id text UNIQUE, logto_id text UNIQUE, created_at timestamp DEFAULT now(), last_login_at timestamp DEFAULT now())`)
		const r: any = await db.execute(sql`INSERT INTO users (email) VALUES ('s@s') ON CONFLICT (email) DO UPDATE SET name = 'x' RETURNING id`)
		const uid = (r.rows ?? r)[0].id
		await ensureCoffreSchema()
		await db.execute(sql`TRUNCATE media, event_media, events RESTART IDENTITY CASCADE`) // base jetable locale uniquement
		for (const p of [XMAS, DEF, VID, OLD, GONE]) {
			await db.execute(sql`INSERT INTO media (path, day, kind) VALUES (${p}, ${p.slice(0, 10).replaceAll('/', '-')}::date, ${p.endsWith('.mp4') ? 'video' : 'image'})`)
		}
		await db.execute(sql`UPDATE media SET deleted_at = now() WHERE path = ${GONE}`)
		for (const [p, deleted] of [[ONLY_EVENT, false], [DEAD_EVENT, true]] as const) {
			const e: any = await db.execute(sql`INSERT INTO events (name_fr, name_en, name_kh, name_src_lang, date_start, date_end, created_by, deleted_at)
				VALUES ('a', 'a', 'a', 'fr', '2024-03-02', '2024-03-02', ${uid}, ${deleted ? sql`now()` : sql`NULL`}) RETURNING id`)
			await db.execute(sql`INSERT INTO event_media (media_path, event_id) VALUES (${p}, ${(e.rows ?? e)[0].id})`)
		}
	})

	it('par nom de fichier sans accents ni casse, même décomposé', async () => {
		expect(await paths('NOEL')).toEqual([XMAS])
		expect(await paths('noël sapin')).toEqual([XMAS])
		expect(await paths('defense')).toEqual([DEF])
	})
	it('par date : jour, mois, année, formats', async () => {
		for (const q of ['26', 'decembre 2026', '2026-12-26', '26/12/2026', '26/12']) expect(await paths(q), q).toEqual([VID, DEF])
		expect(await paths('décembre')).toEqual([XMAS, VID, DEF])
		expect(await paths('2024')).toEqual([ONLY_EVENT])
	})
	it('ignore les supprimées et les photos d’un évènement supprimé', async () => {
		expect(await paths('supprimee')).toEqual([])
		expect(await paths('fantome')).toEqual([])
		expect(await paths('ancienne')).toEqual([ONLY_EVENT])
	})
	it('type, tri, limite et total', async () => {
		expect(await paths('2026-12-26', 'video')).toEqual([VID])
		expect(await paths('2026-12-26', 'image')).toEqual([DEF])
		const r = await run('2026', 'all', 'desc', 2)
		expect(r.items.map((i) => i.path)).toEqual([DEF, VID])
		expect(r.total).toBe(3)
		expect(r.items[1]).toEqual({ path: VID, day: '2026-12-26', kind: 'video' })
	})
	it('les jokers et les quotes sont du texte', async () => {
		expect(await paths('100%')).toEqual([OLD])
		expect(await paths('%')).toEqual([OLD])
		expect(await paths("'; DROP TABLE media; --")).toEqual([])
		expect(await paths('ancienne')).toEqual([ONLY_EVENT])
	})
})

// Test d'intégration sur un Postgres JETABLE : lancé seulement si TEST_PG_URL pointe vers localhost.
// Ex : docker run --rm -e POSTGRES_PASSWORD=t -e POSTGRES_DB=t -p 54329:5432 postgres:16-alpine
// puis TEST_PG_URL=postgres://postgres:t@127.0.0.1:54329/t npx vitest run events-store.pg
import { describe, it, expect, vi, beforeAll } from 'vitest'

const URL_ = process.env.TEST_PG_URL ?? ''
const isLocal = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)(:\d+)?\//.test(URL_)

vi.mock('$env/dynamic/private', () => ({ env: { DATABASE_URL: process.env.TEST_PG_URL } }))

import { getDB } from './db'
import { sql } from 'drizzle-orm'
import { ensureCoffreSchema, resetCoffreSchemaForTests } from './coffre-db'
import {
	createEvent, getEvent, listEvents, patchEvent, softDeleteEvent, applyTranslations,
	addEventMedia, removeEventMedia, listEventMedia, eventsForDate, forgetMediaPath,
} from './events-store'

const TODAY = '2026-10-20'
const input = (o: Record<string, unknown> = {}) => ({
	name: 'Disneyland Paris', nameLang: null, dateStart: '2026-11-30', dateEnd: '2026-11-30', place: 'Marne-la-Vallée',
	emoji: '🎢', color: 'accent' as const, autoAttach: true, mediaPaths: [] as string[], ...o,
})
const names = (n: string, pending = false) => ({ fr: n, en: n, kh: n, srcLang: 'fr' as const, pending })

describe.skipIf(!isLocal)('events-store (Postgres local jetable)', () => {
	let uid = 0
	beforeAll(async () => {
		const db = getDB()
		await db.execute(sql`CREATE TABLE IF NOT EXISTS users (id serial PRIMARY KEY, email text NOT NULL UNIQUE, name text, picture text, google_id text UNIQUE, logto_id text UNIQUE, created_at timestamp DEFAULT now(), last_login_at timestamp DEFAULT now())`)
		const r: any = await db.execute(sql`INSERT INTO users (email) VALUES ('t@t') ON CONFLICT (email) DO UPDATE SET name = 'x' RETURNING id`)
		uid = (r.rows ?? r)[0].id
		await ensureCoffreSchema()
		await db.execute(sql`TRUNCATE event_media, events RESTART IDENTITY CASCADE`) // base jetable locale uniquement (garde isLocal)
	})

	it('ensureCoffreSchema est idempotent (2 exécutions, mémoïsé, et rejouable à froid)', async () => {
		await ensureCoffreSchema()
		await ensureCoffreSchema()
		resetCoffreSchemaForTests()
		await ensureCoffreSchema() // 2e vraie exécution du SQL : ne doit rien casser
		const t: any = await getDB().execute(sql`SELECT table_name FROM information_schema.tables WHERE table_name IN ('events','event_media') ORDER BY 1`)
		expect((t.rows ?? t).map((x: any) => x.table_name)).toEqual(['event_media', 'events'])
	})

	it('création, lecture, dates en chaîne, upcoming, couverture auto = dernière image', async () => {
		const ev = await createEvent(uid, input({ mediaPaths: ['2026/11/30/a.jpg', '2026/11/30/b.jpg', '2026/11/30/z.mp4'] }), names('Disney'), TODAY)
		expect(ev.dates).toEqual({ start: '2026-11-30', end: '2026-11-30' })
		expect(ev.upcoming).toBe(true)
		expect(ev.count).toBe(3)
		expect(ev.cover).toBe('2026/11/30/b.jpg')
		expect(ev.version).toBe(1)
		expect((await getEvent(ev.id, '2026-12-05'))!.upcoming).toBe(false)
	})

	it('PATCH : version incrémentée, 409 avec current, 404, plage invalide', async () => {
		const ev = await createEvent(uid, input(), names('P'), TODAY)
		const ok = await patchEvent(ev.id, { ifVersion: 1, place: 'Paris' }, {}, TODAY)
		expect(ok.kind === 'ok' && ok.event.version).toBe(2)
		const conflict = await patchEvent(ev.id, { ifVersion: 1, place: 'X' }, {}, TODAY)
		expect(conflict.kind === 'conflict' && conflict.current.place).toBe('Paris')
		expect((await patchEvent(999999, { ifVersion: 1, place: 'X' }, {}, TODAY)).kind).toBe('not_found')
		expect((await patchEvent(ev.id, { ifVersion: 2, dateEnd: '2026-01-01' }, {}, TODAY)).kind).toBe('invalid')
		const e2 = await patchEvent(ev.id, { ifVersion: 2, place: null }, {}, TODAY)
		expect(e2.kind === 'ok' && e2.event.place).toBeNull()
	})

	it('media : déplacement ON CONFLICT, retrait, couverture reset, couverture doit appartenir à l\'évènement', async () => {
		const a = await createEvent(uid, input({ name: 'A', mediaPaths: ['2027/01/01/x.jpg', '2027/01/01/y.jpg'] }), names('A'), TODAY)
		const b = await createEvent(uid, input({ name: 'B' }), names('B'), TODAY)
		const setCover = await patchEvent(a.id, { ifVersion: 1, coverPath: '2027/01/01/x.jpg' }, {}, TODAY)
		expect(setCover.kind === 'ok' && setCover.event.cover).toBe('2027/01/01/x.jpg')
		expect((await patchEvent(b.id, { ifVersion: 1, coverPath: '2027/01/01/x.jpg' }, {}, TODAY)).kind).toBe('invalid')
		expect(await addEventMedia(b.id, uid, ['2027/01/01/x.jpg'])).toEqual({ added: ['2027/01/01/x.jpg'], skipped: [] })
		expect(await listEventMedia(a.id)).toEqual(['2027/01/01/y.jpg'])
		expect(await listEventMedia(b.id)).toEqual(['2027/01/01/x.jpg'])
		expect((await getEvent(a.id, TODAY))!.cover).toBe('2027/01/01/y.jpg')
		// la couverture choisie qu'on retire est rendue (« Annuler » la remet), sinon null
		expect((await patchEvent(b.id, { ifVersion: 1, coverPath: '2027/01/01/x.jpg' }, {}, TODAY)).kind).toBe('ok')
		expect(await removeEventMedia(b.id, ['2027/01/01/x.jpg', '2027/01/01/inconnu.jpg'])).toEqual({ removed: 1, cover: '2027/01/01/x.jpg' })
		expect(await removeEventMedia(b.id, ['2027/01/01/x.jpg'])).toEqual({ removed: 0, cover: null })
		expect(await addEventMedia(424242, uid, ['2027/01/01/x.jpg'])).toBe(false)
		expect(await listEventMedia(424242)).toBeNull()
	})

	it('deux appareils, même nom de fichier : en mode keep la photo déjà rangée ailleurs n\'est PAS déplacée, seule la photo libre est rattachée', async () => {
		const a = await createEvent(uid, input({ name: 'A2', mediaPaths: ['2034/04/04/IMG_0001.jpg'] }), names('A2'), TODAY)
		const b = await createEvent(uid, input({ name: 'B2' }), names('B2'), TODAY)
		const res = await addEventMedia(b.id, uid, ['2034/04/04/IMG_0001.jpg', '2034/04/04/IMG_0002.jpg'], 'keep')
		expect(res).toEqual({ added: ['2034/04/04/IMG_0002.jpg'], skipped: [{ path: '2034/04/04/IMG_0001.jpg', eventId: a.id }] })
		expect(await listEventMedia(a.id)).toEqual(['2034/04/04/IMG_0001.jpg'])
		expect(await listEventMedia(b.id)).toEqual(['2034/04/04/IMG_0002.jpg'])
		// décision explicite de l'utilisateur (« Déplacer ici ») : mode move
		const moved = await addEventMedia(b.id, uid, ['2034/04/04/IMG_0001.jpg'], 'move')
		expect(moved).toEqual({ added: ['2034/04/04/IMG_0001.jpg'], skipped: [] })
		expect(await listEventMedia(a.id)).toEqual([])
	})

	it('mode keep : même évènement = idempotent ; propriétaire supprimé = la photo est reprise ; couverture de l\'ancien évènement non touchée si rien n\'a bougé', async () => {
		const a = await createEvent(uid, input({ name: 'A3', mediaPaths: ['2035/05/05/a.jpg', '2035/05/05/b.jpg'] }), names('A3'), TODAY)
		const cov = await patchEvent(a.id, { ifVersion: 1, coverPath: '2035/05/05/a.jpg' }, {}, TODAY)
		expect(cov.kind).toBe('ok')
		const b = await createEvent(uid, input({ name: 'B3' }), names('B3'), TODAY)
		expect(await addEventMedia(a.id, uid, ['2035/05/05/a.jpg'], 'keep')).toEqual({ added: ['2035/05/05/a.jpg'], skipped: [] })
		const blocked = await addEventMedia(b.id, uid, ['2035/05/05/a.jpg'], 'keep')
		expect(blocked).toEqual({ added: [], skipped: [{ path: '2035/05/05/a.jpg', eventId: a.id }] })
		expect((await getEvent(a.id, TODAY))!.cover).toBe('2035/05/05/a.jpg')
		await softDeleteEvent(a.id)
		expect(await addEventMedia(b.id, uid, ['2035/05/05/a.jpg', '2035/05/05/b.jpg'], 'keep')).toEqual({ added: ['2035/05/05/a.jpg', '2035/05/05/b.jpg'], skipped: [] })
	})

	it('soft delete : la ligne subsiste avec deleted_at, plus listée ; les photos restent rattachées (event_media conservé)', async () => {
		const ev = await createEvent(uid, input({ name: 'Zap', dateStart: '2030-05-05', dateEnd: '2030-05-05', mediaPaths: ['2030/05/05/z.jpg'] }), names('Zap'), TODAY)
		expect(await softDeleteEvent(ev.id)).toBe(true)
		expect(await softDeleteEvent(ev.id)).toBe(false)
		const row: any = await getDB().execute(sql`SELECT deleted_at FROM events WHERE id = ${ev.id}`)
		const rows = row.rows ?? row
		expect(rows).toHaveLength(1)
		expect(rows[0].deleted_at).not.toBeNull()
		const media: any = await getDB().execute(sql`SELECT count(*)::int AS n FROM event_media WHERE event_id = ${ev.id}`)
		expect((media.rows ?? media)[0].n).toBe(1)
		expect((await listEvents({ today: TODAY })).some((e) => e.id === ev.id)).toBe(false)
		expect(await getEvent(ev.id, TODAY)).toBeNull()
		expect(await listEventMedia(ev.id)).toBeNull()
		expect(await addEventMedia(ev.id, uid, ['2030/05/05/y.jpg'])).toBe(false)
		expect((await eventsForDate('2030-05-05', TODAY)).tags).toEqual({})
	})

	it('forgetMediaPath : retire la photo de son évènement et remet la couverture à zéro', async () => {
		const ev = await createEvent(uid, input({ name: 'Forget', mediaPaths: ['2033/03/03/a.jpg', '2033/03/03/b.jpg'] }), names('Forget'), TODAY)
		const cov = await patchEvent(ev.id, { ifVersion: 1, coverPath: '2033/03/03/b.jpg' }, {}, TODAY)
		expect(cov.kind).toBe('ok')
		await forgetMediaPath('2033/03/03/b.jpg')
		expect(await listEventMedia(ev.id)).toEqual(['2033/03/03/a.jpg'])
		expect((await getEvent(ev.id, TODAY))!.cover).toBe('2033/03/03/a.jpg')
		await forgetMediaPath('2033/03/03/inconnu.jpg')
	})

	it('liste : filtres année / lieu', async () => {
		await createEvent(uid, input({ name: 'Y', dateStart: '2031-03-01', dateEnd: '2031-03-02', place: 'Siem Reap' }), names('Y'), TODAY)
		expect((await listEvents({ year: '2031', today: TODAY })).map((e) => e.names.fr)).toEqual(['Y'])
		expect((await listEvents({ place: 'siem reap', today: TODAY })).length).toBeGreaterThanOrEqual(1)
		expect(await listEvents({ year: '2099', today: TODAY })).toEqual([])
	})

	it('traductions tardives : appliquées seulement si le nom source n\'a pas changé', async () => {
		const ev = await createEvent(uid, input({ name: 'T' }), names('Gâteau', true), TODAY)
		expect(await applyTranslations(ev.id, 'fr', 'Autre', { fr: 'a', en: 'b', kh: 'c' })).toBe(false)
		expect(await applyTranslations(ev.id, 'fr', 'Gâteau', { fr: 'Gâteau', en: 'Cake', kh: 'នំ' })).toBe(true)
		const after = (await getEvent(ev.id, TODAY))!
		expect(after.names).toEqual({ fr: 'Gâteau', en: 'Cake', kh: 'នំ' })
		expect(after.namesPending).toBe(false)
		expect(after.version).toBe(1)
		expect(await applyTranslations(ev.id, 'fr', 'Gâteau', { fr: 'x', en: 'x', kh: 'x' })).toBe(false)
	})

	it('for-date : évènements couvrant (auto_attach d\'abord) et étiquettes du jour', async () => {
		const x = await createEvent(uid, input({ name: 'Manuel', dateStart: '2032-08-10', dateEnd: '2032-08-12', autoAttach: false }), names('Manuel'), TODAY)
		const y = await createEvent(uid, input({ name: 'Auto', dateStart: '2032-08-11', dateEnd: '2032-08-11', mediaPaths: ['2032/08/11/p.jpg'] }), names('Auto'), TODAY)
		const r = await eventsForDate('2032-08-11', TODAY)
		expect(r.events.map((e) => e.id)).toEqual([y.id, x.id])
		expect(r.tags).toEqual({ '2032/08/11/p.jpg': y.id })
		const none = await eventsForDate('2032-09-01', TODAY)
		expect(none.events).toEqual([])
	})
})

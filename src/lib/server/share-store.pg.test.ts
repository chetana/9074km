// Intégration sur un Postgres JETABLE (voir events-store.pg.test.ts) : routes réelles, S3 simulé.
import { describe, it, expect, vi, beforeAll } from 'vitest'

const URL_ = process.env.TEST_PG_URL ?? ''
const isLocal = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)(:\d+)?\//.test(URL_)

vi.mock('$env/dynamic/private', () => ({ env: { DATABASE_URL: process.env.TEST_PG_URL } }))
vi.mock('./gcs', () => ({
  signedGetUrl: async (p: string, ttl: number) => `https://s3.test/${p}?X-Amz-Expires=${ttl}`,
  getGcsBucket: () => ({
    getFiles: async ({ prefix }: { prefix: string }) => [['a.jpg', 'b.mp4'].map((f) => ({ name: `${prefix}${f}`, metadata: { size: 3 } }))],
    file: () => ({ stream: async () => [Buffer.from('abc')], download: async () => [Buffer.from('x')] }),
  }),
}))

import { sql } from 'drizzle-orm'
import { getDB } from './db'
import { ensureCoffreSchema, resetCoffreSchemaForTests } from './coffre-db'
import { createEvent, softDeleteEvent } from './events-store'
import { findSharedEvent } from './share-store'
import * as shareRoute from '../../routes/api/coffre/events/[id]/share/+server'
import { GET as zipGet } from '../../routes/api/coffre/events/[id]/zip/+server'
import { load } from '../../routes/partage/[token]/+page.server'
import { GET as mediaGet } from '../../routes/partage/[token]/m/[mid]/+server'

describe.skipIf(!isLocal)('partage et ZIP (Postgres local jetable)', () => {
  let uid = 0
  let id = 0
  let other = 0
  const paths = ['2026/10/10/a.jpg', '2026/10/11/b.mp4']

  const call = (handler: any, o: { user?: boolean; method?: string; body?: unknown; id?: number; query?: string } = {}) =>
    handler({
      locals: { dbUser: o.user === false ? undefined : { id: uid, email: 't@t', name: 't', picture: '' } },
      params: { id: String(o.id ?? id) },
      url: new URL(`https://lys.test/x${o.query ?? ''}`),
      request: new Request('https://lys.test/x', { method: o.method ?? 'GET', body: o.body ? JSON.stringify(o.body) : undefined }),
      setHeaders: () => {},
    } as any) as Promise<Response>
  const page = (token: string) => (load as any)({ params: { token }, setHeaders: () => {} })
  const tokenOf = (url: string) => url.split('/').pop()!
  const create = async (body: unknown = {}) => {
    const r = await call(shareRoute.POST, { method: 'POST', body })
    return { status: r.status, share: (await r.json()).share }
  }

  beforeAll(async () => {
    const db = getDB()
    await db.execute(sql`CREATE TABLE IF NOT EXISTS users (id serial PRIMARY KEY, email text NOT NULL UNIQUE, name text, picture text, google_id text UNIQUE, logto_id text UNIQUE, created_at timestamp DEFAULT now(), last_login_at timestamp DEFAULT now())`)
    const r: any = await db.execute(sql`INSERT INTO users (email) VALUES ('t@t') ON CONFLICT (email) DO UPDATE SET name = 'x' RETURNING id`)
    uid = (r.rows ?? r)[0].id
    resetCoffreSchemaForTests()
    await ensureCoffreSchema()
    await db.execute(sql`TRUNCATE event_shares, event_media, events, media RESTART IDENTITY CASCADE`) // base jetable (garde isLocal)
    const mk = async (name: string, mediaPaths: string[]) =>
      (await createEvent(uid, { name, nameLang: null, dateStart: '2026-10-10', dateEnd: '2026-10-11', place: 'Lyon', emoji: null, color: 'accent', autoAttach: true, mediaPaths },
        { fr: name, en: name, kh: name, srcLang: 'fr', pending: false }, '2026-12-27')).id
    id = await mk('Lyon', paths)
    other = await mk('Secret', ['2026/10/10/secret.jpg'])
  })

  it('401 sans session pour lire, créer, révoquer et télécharger', async () => {
    for (const h of [shareRoute.GET, shareRoute.POST, shareRoute.DELETE, zipGet]) {
      await expect(call(h, { user: false, method: h === shareRoute.GET || h === zipGet ? 'GET' : 'POST', body: h === shareRoute.POST ? {} : undefined })).rejects.toMatchObject({ status: 401 })
    }
  })

  it('création (30 jours par défaut), un seul lien actif, renouvellement explicite', async () => {
    const a = await create()
    expect(a.status).toBe(201)
    const days = (Date.parse(a.share.expiresAt) - Date.parse(a.share.createdAt)) / 86_400_000
    expect(Math.round(days)).toBe(30)
    const b = await create({ expiry: '7d' })
    expect(b.status).toBe(409)
    expect(b.share.url).toBe(a.share.url)
    const c = await create({ expiry: 'never', replace: true })
    expect(c.share.expiresAt).toBeNull()
    await expect(page(tokenOf(a.share.url))).rejects.toMatchObject({ status: 404 })
    expect((await page(tokenOf(c.share.url))).media).toHaveLength(2)
  })

  it('page publique : cet évènement seulement, sans chemin, identifiant ni auteur', async () => {
    const token = tokenOf((await create({ replace: true })).share.url)
    const data = await page(token)
    const flat = JSON.stringify(data)
    for (const leak of ['2026/10', 'a.jpg', 'secret', 'Secret', '"id":1', 't@t']) expect(flat).not.toContain(leak)
    expect(data.media.map((m: any) => m.video)).toEqual([false, true])

    const video = data.media[1].id
    const res = await (mediaGet as any)({ params: { token, mid: video }, url: new URL('https://lys.test/x') })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toContain('X-Amz-Expires=900')
    // Un média d'un AUTRE évènement n'est pas servi, même avec son identifiant calculé avec ce jeton.
    const { mediaId } = await import('./share-token')
    await expect((mediaGet as any)({ params: { token, mid: mediaId(token, '2026/10/10/secret.jpg') }, url: new URL('https://lys.test/x') })).rejects.toMatchObject({ status: 404 })

    await call(shareRoute.DELETE, { method: 'DELETE' })
    await expect(page(token)).rejects.toMatchObject({ status: 404 })
    await expect((mediaGet as any)({ params: { token, mid: video }, url: new URL('https://lys.test/x') })).rejects.toMatchObject({ status: 404 })
  })

  it('lien expiré, jeton inconnu, évènement supprimé : 404', async () => {
    const token = tokenOf((await create({ replace: true })).share.url)
    await getDB().execute(sql`UPDATE event_shares SET expires_at = now() - interval '1 second' WHERE revoked_at IS NULL`)
    expect(await findSharedEvent(token)).toBeNull()
    expect((await (await call(shareRoute.GET)).json()).share).toBeNull()
    expect(await findSharedEvent('z'.repeat(32))).toBeNull()

    const t2 = tokenOf(((await (await call(shareRoute.POST, { method: 'POST', body: {}, id: other })).json()).share.url))
    expect(await findSharedEvent(t2)).not.toBeNull()
    await softDeleteEvent(other)
    expect(await findSharedEvent(t2)).toBeNull()
    await expect(call(shareRoute.POST, { method: 'POST', body: {}, id: other })).rejects.toMatchObject({ status: 404 })
  })

  it('ZIP : vérification puis archive (PK, pièce jointe) ; évènement inconnu 404', async () => {
    expect(await (await call(zipGet, { query: '?check=1' })).json()).toEqual({ count: 2, bytes: 6 })
    const r = await call(zipGet)
    expect(r.headers.get('content-disposition')).toBe('attachment; filename="2026-10-10-lyon.zip"')
    const zip = Buffer.from(await r.arrayBuffer())
    expect(zip.subarray(0, 2).toString()).toBe('PK')
    for (const n of ['LISEZMOI.txt', '2026-10-10_000000_001.jpg', '2026-10-11_000000_002.mp4']) expect(zip.includes(n)).toBe(true)
    await expect(call(zipGet, { id: 99999 })).rejects.toMatchObject({ status: 404 })
  })
})

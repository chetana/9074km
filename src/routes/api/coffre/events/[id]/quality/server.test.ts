import { describe, it, expect, vi, beforeEach } from 'vitest'
import { error } from '@sveltejs/kit'

const h = vi.hoisted(() => ({
  auth: vi.fn(), paths: vi.fn(), rows: new Map<string, any>(), download: vi.fn(), active: 0, peak: 0,
}))
vi.mock('$lib/server/auth', () => ({ requireAuth: h.auth }))
vi.mock('$lib/server/coffre-db', () => ({ ensureCoffreSchema: vi.fn() }))
vi.mock('$lib/server/events-store', () => ({ listEventMedia: h.paths }))
vi.mock('$lib/server/media-quality-store', () => ({
  readQuality: async (paths: string[]) => paths.filter((p) => h.rows.has(p)).map((p) => h.rows.get(p)),
  saveQuality: async (row: any) => void h.rows.set(row.path, row),
  clearQuality: async (paths: string[]) => paths.forEach((p) => h.rows.delete(p)),
}))
vi.mock('$lib/server/gcs', () => ({ getGcsBucket: () => ({ file: (p: string) => ({ download: () => h.download(p) }) }) }))
vi.mock('$lib/server/media-quality', () => ({
  analyzeImage: async (buf: Buffer) => {
    if (buf.toString() === 'corrompu') throw new Error('unsupported image format')
    return { dhash: '0f0f0f0f0f0f0f0f', sharpness: 100, brightness: 120, width: 10, height: 10, bytes: buf.length }
  },
}))

import { GET } from './+server'
import { POST } from './analyze/+server'

const call = (fn: any, body?: unknown, id = '5') => fn({ params: { id }, setHeaders: () => {}, request: new Request('http://x', { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }) })
const photos = (n: number) => Array.from({ length: n }, (_, i) => `2026/10/11/p${String(i).padStart(2, '0')}.jpg`)

beforeEach(() => {
  h.rows.clear(); h.active = 0; h.peak = 0
  h.auth.mockReset().mockResolvedValue({ id: 1 })
  h.paths.mockReset().mockResolvedValue([...photos(25), '2026/10/11/clip.mp4'])
  h.download.mockReset().mockImplementation(async () => {
    h.peak = Math.max(h.peak, ++h.active)
    await new Promise((r) => setTimeout(r, 1))
    h.active--
    return [Buffer.from('ok')]
  })
})

describe('GET /quality et POST /quality/analyze', () => {
  it('401 sans session, sur les deux routes, sans rien lire', async () => {
    h.auth.mockImplementation(async () => { throw error(401, 'Unauthorized') })
    await expect(call(GET)).rejects.toMatchObject({ status: 401 })
    await expect(call(POST, {})).rejects.toMatchObject({ status: 401 })
    expect(h.download).not.toHaveBeenCalled()
  })
  it('400 id invalide, 404 évènement inconnu', async () => {
    await expect(call(GET, undefined, 'abc')).rejects.toMatchObject({ status: 400 })
    h.paths.mockResolvedValue(null)
    await expect(call(GET)).rejects.toMatchObject({ status: 404 })
    await expect(call(POST, {})).rejects.toMatchObject({ status: 404 })
  })
  it('lots de 20 au plus, vidéos ignorées, concurrence bornée, puis cache', async () => {
    const first = await (await call(POST, { limit: 500 })).json()
    expect(first).toMatchObject({ total: 25, analyzed: 20, processed: 20, remaining: 5 })
    expect(h.peak).toBeLessThanOrEqual(4)
    const second = await (await call(POST, {})).json()
    expect(second).toMatchObject({ analyzed: 25, processed: 5, remaining: 0 })
    const third = await (await call(POST, {})).json()
    expect(third).toMatchObject({ processed: 0, remaining: 0 })
    expect(h.download).toHaveBeenCalledTimes(25)
    expect(h.download.mock.calls.flat().some((p: string) => p.endsWith('.mp4'))).toBe(false)
  })
  it('reset : réanalyse tout', async () => {
    h.paths.mockResolvedValue(photos(3))
    await call(POST, {})
    await call(POST, { reset: true })
    expect(h.download).toHaveBeenCalledTimes(6)
  })
  it('image illisible ou absente : mémorisée en erreur ; panne passagère : retentée', async () => {
    h.paths.mockResolvedValue(photos(3))
    const [bad, gone, flaky] = photos(3)
    h.download.mockImplementation(async (p: string) => {
      if (p === gone) throw Object.assign(new Error('Not Found'), { code: 404 })
      if (p === flaky) throw new Error('ECONNRESET')
      return [Buffer.from(p === bad ? 'corrompu' : 'ok')]
    })
    const r = await (await call(POST, {})).json()
    expect(r).toMatchObject({ processed: 2, remaining: 1 })
    expect(h.rows.get(bad).error).toBeTruthy()
    expect(h.rows.has(flaky)).toBe(false)
  })
  it('GET : état et regroupements, erreurs exclues des groupes', async () => {
    h.paths.mockResolvedValue([...photos(3), '2026/10/11/clip.mp4'])
    h.download.mockImplementation(async (p: string) => [Buffer.from(p.endsWith('p02.jpg') ? 'corrompu' : 'ok')])
    expect(await (await call(GET)).json()).toMatchObject({ total: 3, analyzed: 0, errors: 0, duplicates: [], covers: [] })
    await call(POST, {})
    const r = await (await call(GET)).json()
    expect(r).toMatchObject({ total: 3, analyzed: 3, errors: 1 })
    expect(r.duplicates[0].paths).toHaveLength(2)
    expect(r.covers).toHaveLength(1)
  })
})

// /api/coffre/list : les préfixes et clés des cadeaux (cadeaux/) ne sortent jamais de la vue Dates.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('$lib/server/auth', () => ({ requireAuth: vi.fn(async () => ({ id: 1 })) }))
const getFiles = vi.fn()
vi.mock('$lib/server/gcs', () => ({ getGcsBucket: () => ({ getFiles: (...a: unknown[]) => getFiles(...a) }) }))

import { GET } from './+server'

beforeEach(() => getFiles.mockReset())

const ev = (prefix: string) => ({
  request: {},
  url: new URL(`http://t.local/api/coffre/list?prefix=${encodeURIComponent(prefix)}`),
}) as any

describe('GET /api/coffre/list — exclusion des cadeaux', () => {
  it('à la racine : cadeaux/ et les autres features disparaissent des préfixes', async () => {
    const file = (name: string) => ({ name, metadata: { size: 1, contentType: 'image/jpeg', updated: '' } })
    getFiles.mockResolvedValue([
      [file('cadeaux'), file('2026')],
      null,
      { prefixes: ['2026/', 'cadeaux/', 'chat/', 'apprendre/'] },
    ])
    const res = await GET(ev(''))
    expect((await res.json()).prefixes).toEqual(['2026/'])
  })
  it('un préfixe cadeaux/ est refusé (400)', async () => {
    await expect(GET(ev('cadeaux/'))).rejects.toMatchObject({ status: 400 })
  })
  it('dans un dossier, une clé cadeaux/ ne remonte jamais dans items', async () => {
    const file = (name: string) => ({ name, metadata: { size: 1, contentType: 'image/jpeg', updated: '' } })
    getFiles.mockResolvedValue([
      [file('2026/a.jpg'), file('cadeaux/2026/12/24/x.jpg')],
      null,
      { prefixes: [] },
    ])
    const res = await GET(ev('2026/'))
    expect((await res.json()).items.map((i: { name: string }) => i.name)).toEqual(['2026/a.jpg'])
  })
})

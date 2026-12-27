import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ auth: vi.fn(), get: vi.fn(), regen: vi.fn() }))
vi.mock('$lib/server/auth', () => ({ requireAuth: h.auth }))
vi.mock('$lib/server/coffre-db', () => ({ ensureCoffreSchema: vi.fn() }))
vi.mock('$lib/server/event-summary-service', () => ({ getSummary: h.get, regenerateSummary: h.regen }))

import { error } from '@sveltejs/kit'
import { GET } from './+server'
import { POST } from './regenerate/+server'

const call = (fn: any, id = '31', qs = '') => fn({ params: { id }, url: new URL(`http://x/s${qs}`), setHeaders: () => {} })
const RES = { summary: { fr: 'a', kh: 'b', source: 'ai' }, pending: false }

beforeEach(() => { vi.clearAllMocks(); h.auth.mockResolvedValue({ id: 7 }); h.get.mockResolvedValue(RES); h.regen.mockResolvedValue(RES) })

describe('/api/coffre/events/[id]/summary', () => {
  it('401 sans session, aucun calcul', async () => {
    h.auth.mockImplementation(async () => { throw error(401, 'Unauthorized') })
    await expect(call(GET)).rejects.toMatchObject({ status: 401 })
    await expect(call(POST)).rejects.toMatchObject({ status: 401 })
    expect(h.get).not.toHaveBeenCalled()
    expect(h.regen).not.toHaveBeenCalled()
  })
  it('GET transmet wait, POST régénère', async () => {
    expect(await (await call(GET)).json()).toEqual(RES)
    expect(h.get).toHaveBeenLastCalledWith(31, 7, false)
    await call(GET, '31', '?wait=1')
    expect(h.get).toHaveBeenLastCalledWith(31, 7, true)
    await call(POST)
    expect(h.regen).toHaveBeenCalledWith(31, 7)
  })
  it('400 et 404', async () => {
    await expect(call(GET, 'abc')).rejects.toMatchObject({ status: 400 })
    h.get.mockResolvedValue(null); h.regen.mockResolvedValue(null)
    await expect(call(GET)).rejects.toMatchObject({ status: 404 })
    await expect(call(POST)).rejects.toMatchObject({ status: 404 })
  })
})

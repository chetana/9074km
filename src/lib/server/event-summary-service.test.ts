import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  chatGo: vi.fn(), translate: vi.fn(), glmEnabled: vi.fn(() => true), media: vi.fn(),
  rows: new Map<number, any>(),
}))
vi.mock('./glm', () => ({ chatGo: h.chatGo, glmEnabled: h.glmEnabled }))
vi.mock('./translate-batch', () => ({ translateNamesBatch: h.translate }))
vi.mock('./share-store', () => ({ eventMediaChrono: h.media }))
vi.mock('./event-summary-store', () => ({
  getSummaryRow: vi.fn(async (id: number) => h.rows.get(id) ?? null),
  saveSummaryRow: vi.fn(async (id: number, r: any) => { h.rows.set(id, { ...r, ageMs: 0 }) }),
}))

import { getSummary, regenerateSummary, publicSummary, resetSummaryForTests, WAIT_MS } from './event-summary-service'
import { resetEventLimitsForTests, takeTranslation } from './events-limits'
import { templateSummary } from './event-summary'
import { EVENT } from './event-summary.fixture'

const FR = 'Le samedi 26 décembre 2026, une balade à La Défense. On en garde 2 photos et 1 vidéo.'
const KH = 'ថ្ងៃសៅរ៍ ទី26 ខែធ្នូ ឆ្នាំ2026 មានការដើរលេងនៅ La Défense។ យើងរក្សាទុករូបភាព 2 និងវីដេអូ 1។'
const TEMPLATE = { ...templateSummary(EVENT), source: 'template' }
const AI = { fr: FR, kh: KH, source: 'ai' }
const ai = () => {
  h.chatGo.mockResolvedValue(JSON.stringify({ resume: FR }))
  h.translate.mockResolvedValue([{ fr: FR, en: 'x', kh: KH, lang: 'fr' }])
}

beforeEach(() => {
  vi.clearAllMocks(); h.rows.clear(); resetSummaryForTests(); resetEventLimitsForTests()
  h.media.mockResolvedValue(EVENT); h.glmEnabled.mockReturnValue(true); ai()
})
afterEach(() => vi.useRealTimers())

describe('getSummary', () => {
  it('sans cache : repli immédiat, puis le texte IA avec wait ; un seul appel IA', async () => {
    expect(await getSummary(31, 1)).toEqual({ summary: TEMPLATE, pending: true })
    expect(await getSummary(31, 1, true)).toEqual({ summary: AI, pending: false })
    expect(await getSummary(31, 1)).toEqual({ summary: AI, pending: false })
    expect(h.chatGo).toHaveBeenCalledTimes(1)
    expect(h.translate).toHaveBeenCalledWith([FR])
  })
  it('le prompt porte les métadonnées exactes', async () => {
    await getSummary(31, 1, true)
    const user = h.chatGo.mock.calls[0][1] as string
    for (const s of ['Balade', 'La Défense', 'samedi 26 décembre 2026', '"photos":2', '"videos":1']) expect(user).toContain(s)
    expect(user).not.toContain('.jpg')
  })
  it.each([
    ['erreur GLM', () => h.chatGo.mockRejectedValue(new Error('quota'))],
    ['sortie inventée', () => h.chatGo.mockResolvedValue(JSON.stringify({ resume: 'Soleil et 99 photos. Belle journée.' }))],
    ['traduction khmère rejetée', () => h.translate.mockResolvedValue([null])],
  ])('%s : repli mémorisé, pas de relance immédiate', async (_l, arrange) => {
    arrange()
    expect(await getSummary(31, 1, true)).toEqual({ summary: TEMPLATE, pending: false })
    expect(await getSummary(31, 1)).toEqual({ summary: TEMPLATE, pending: false })
    expect(h.chatGo).toHaveBeenCalledTimes(1)
  })
  it('un repli mémorisé est retenté après une heure', async () => {
    h.chatGo.mockRejectedValueOnce(new Error('x'))
    await getSummary(31, 1, true)
    h.rows.get(31).ageMs = 3_600_001
    resetSummaryForTests()
    expect(await getSummary(31, 1, true)).toEqual({ summary: AI, pending: false })
  })
  it('timeout : repli rendu après 8 s, la génération continue et remplit le cache', async () => {
    vi.useFakeTimers()
    let release!: (s: string) => void
    h.chatGo.mockReturnValue(new Promise<string>((r) => { release = r }))
    const p = getSummary(31, 1, true)
    await vi.advanceTimersByTimeAsync(WAIT_MS)
    expect(await p).toEqual({ summary: TEMPLATE, pending: false })
    release(JSON.stringify({ resume: FR }))
    await vi.advanceTimersByTimeAsync(0)
    expect(h.rows.get(31)).toMatchObject({ source: 'ai', frText: FR, khText: KH })
  })
  it('IA désactivée ou quota épuisé : repli sans appel ni mise en cache', async () => {
    h.glmEnabled.mockReturnValue(false)
    expect(await getSummary(31, 1)).toEqual({ summary: TEMPLATE, pending: false })
    h.glmEnabled.mockReturnValue(true)
    while (takeTranslation(1)) { /* épuise la minute */ }
    expect(await getSummary(31, 1)).toEqual({ summary: TEMPLATE, pending: false })
    expect(h.chatGo).not.toHaveBeenCalled()
    expect(h.rows.size).toBe(0)
  })
  it('entrées modifiées : nouveau calcul', async () => {
    await getSummary(31, 1, true)
    resetSummaryForTests()
    h.media.mockResolvedValue({ ...EVENT, place: 'Paris' })
    expect((await getSummary(31, 1))!.pending).toBe(true)
  })
  it('évènement introuvable ou vide', async () => {
    h.media.mockResolvedValue(null)
    expect(await getSummary(31, 1)).toBeNull()
    h.media.mockResolvedValue({ ...EVENT, media: [] })
    expect(await getSummary(31, 1)).toEqual({ summary: null, pending: false })
  })
})

describe('regenerateSummary', () => {
  it('force un nouvel appel, au plus un par évènement et par minute', async () => {
    h.rows.set(31, { hash: 'vieux', source: 'template', frText: 'a', khText: 'b', ageMs: 0 })
    expect(await regenerateSummary(31, 1)).toEqual({ summary: AI, pending: false, limited: false })
    expect(await regenerateSummary(31, 1)).toEqual({ summary: AI, pending: false, limited: true })
    expect(h.chatGo).toHaveBeenCalledTimes(1)
  })
  it('un échec ne remplace pas un texte IA encore valable', async () => {
    await getSummary(31, 1, true)
    resetSummaryForTests()
    h.chatGo.mockRejectedValue(new Error('x'))
    expect((await regenerateSummary(31, 1))!.summary).toEqual(AI)
    expect(h.rows.get(31).source).toBe('ai')
  })
})

describe('publicSummary (page de partage)', () => {
  it('lit le cache valable, sinon repli, sans jamais appeler l’IA', async () => {
    expect(await publicSummary(EVENT)).toEqual(TEMPLATE)
    await getSummary(31, 1, true)
    h.chatGo.mockClear()
    expect(await publicSummary(EVENT)).toEqual(AI)
    expect(await publicSummary({ ...EVENT, place: 'Paris' })).toMatchObject({ source: 'template' })
    expect(h.chatGo).not.toHaveBeenCalled()
  })
})

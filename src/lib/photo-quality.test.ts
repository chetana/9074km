import { describe, it, expect } from 'vitest'
import sharp from 'sharp'
import { dHash, hamming, laplacianVariance, duplicateGroups, scorePhoto, findBlurry, coverPicks, qualityReport, type PhotoMetrics } from './photo-quality'
import { analyzeImage } from './server/media-quality'

// Images synthétiques déterministes : damier + disques, donc de vrais contours.
function scene(seed: number, w = 640, h = 480) {
  let s = seed
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  let shapes = ''
  for (let i = 0; i < 60; i++) {
    const c = Math.floor(rnd() * 256).toString(16).padStart(2, '0')
    shapes += `<rect x="${rnd() * w}" y="${rnd() * h}" width="${20 + rnd() * 140}" height="${20 + rnd() * 140}" fill="#${c}${c}${c}"/>`
  }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#888"/>${shapes}</svg>`)
}
const jpg = (img: ReturnType<typeof sharp>, q = 90) => img.jpeg({ quality: q }).toBuffer()
const metrics = async (path: string, buf: Buffer): Promise<PhotoMetrics> => ({ path, ...(await analyzeImage(buf)) })

describe('dHash et Hamming', () => {
  it('dégradé croissant = 0 bit, décroissant = 64 bits', () => {
    const up = Uint8Array.from({ length: 72 }, (_, i) => (i % 9) * 20)
    const down = up.map((v) => 200 - v)
    expect(dHash(up)).toBe('0000000000000000')
    expect(dHash(down)).toBe('ffffffffffffffff')
    expect(hamming(dHash(up), dHash(down))).toBe(64)
    expect(hamming('00000000000000f0', '0000000000000000')).toBe(4)
  })
  it('variance du laplacien : image unie = 0, damier > 0', () => {
    expect(laplacianVariance(new Uint8Array(100).fill(128), 10, 10)).toBe(0)
    expect(laplacianVariance(Uint8Array.from({ length: 100 }, (_, i) => ((i + Math.floor(i / 10)) % 2) * 255), 10, 10)).toBeGreaterThan(1000)
  })
})

describe('images réelles (sharp)', () => {
  it('quasi-doubles (recompression, retaille) dans le même groupe, autre scène à part', async () => {
    const a = await metrics('a', await jpg(sharp(scene(1))))
    const b = await metrics('b', await jpg(sharp(scene(1)).resize(400).modulate({ brightness: 1.05 }), 50))
    const c = await metrics('c', await jpg(sharp(scene(999))))
    expect(hamming(a.dhash, b.dhash)).toBeLessThanOrEqual(10)
    expect(hamming(a.dhash, c.dhash)).toBeGreaterThan(10)
    expect(duplicateGroups([c, b, a])).toEqual([['a', 'b']])
  })
  it('1 nette + 1 floue : la floue est signalée, la nette passe devant (score et couverture)', async () => {
    const sharpOne = await metrics('nette', await jpg(sharp(scene(3))))
    const blurred = await metrics('floue', await jpg(sharp(scene(3)).blur(8)))
    expect(findBlurry([sharpOne, blurred])).toEqual(['floue'])
    const r = qualityReport([blurred, sharpOne])
    expect(r.duplicates[0].best).toBe('nette')
    expect(r.scores.nette).toBeGreaterThan(r.scores.floue)
    expect(r.covers.map((c) => c.path)).toEqual(['nette'])
    expect(r.covers[0].reasons).toContain('sharp')
  })
  it('doublon : l\'original 1600 px bat sa copie réduite et recompressée', async () => {
    const original = await metrics('original', await jpg(sharp(scene(2, 1600, 1200)), 75))
    const copy = await metrics('copie', await jpg(sharp(scene(2, 1600, 1200)).resize(1000), 50))
    const r = qualityReport([copy, original])
    expect(r.duplicates).toEqual([{ best: 'original', paths: ['original', 'copie'] }])
  })
  it('luminosité moyenne et dimensions après orientation EXIF', async () => {
    const black = await analyzeImage(await jpg(sharp({ create: { width: 64, height: 64, channels: 3, background: '#000' } })))
    const white = await analyzeImage(await jpg(sharp({ create: { width: 64, height: 64, channels: 3, background: '#fff' } })))
    expect(black.brightness).toBeLessThan(5)
    expect(white.brightness).toBeGreaterThan(250)
    const rotated = await analyzeImage(await sharp(scene(1)).jpeg().withMetadata({ orientation: 6 }).toBuffer())
    expect([rotated.width, rotated.height]).toEqual([480, 640])
    expect(rotated.bytes).toBeGreaterThan(1000)
  })
})

const m = (path: string, over: Partial<PhotoMetrics> = {}): PhotoMetrics => ({ path, dhash: '0f0f0f0f0f0f0f0f', sharpness: 500, brightness: 120, width: 1600, height: 1200, bytes: 300_000, ...over })

describe('règles de classement', () => {
  it('regroupement par transitivité, groupes de 2 et plus seulement', () => {
    const items = [m('a', { dhash: '00000000000000ff' }), m('b', { dhash: '000000000000ffff' }), m('c', { dhash: '0000000000ffffff' }), m('seul', { dhash: 'ffffffff00000000' })]
    expect(duplicateGroups(items)).toEqual([['a', 'b', 'c']])
  })
  it('empreinte sans relief (image unie) ou luminosité très différente : jamais des doublons', () => {
    expect(duplicateGroups([m('a', { dhash: '0000000000000000' }), m('b', { dhash: '0000000000000000' })])).toEqual([])
    expect(duplicateGroups([m('jour', { brightness: 180 }), m('nuit', { brightness: 40 })])).toEqual([])
  })
  it('flou = sous 35 % de la médiane ; photo sombre tolérée davantage', () => {
    const base = [m('a'), m('b'), m('c')]
    expect(findBlurry([...base, m('mou', { sharpness: 100 }), m('limite', { sharpness: 200 })])).toEqual(['mou'])
    expect(findBlurry([...base, m('nuit', { sharpness: 100, brightness: 25 })])).toEqual([])
    expect(findBlurry([...base, m('nuit-floue', { sharpness: 40, brightness: 25 })])).toEqual(['nuit-floue'])
    expect(findBlurry([m('pire', { sharpness: 10 }), ...base, m('mou', { sharpness: 100 })])).toEqual(['pire', 'mou'])
    expect(findBlurry([m('a', { sharpness: 1 })])).toEqual([])
  })
  it('brûlée ou trop sombre : score plus bas', () => {
    expect(scorePhoto(m('ok'), 500)).toBeGreaterThan(scorePhoto(m('brulee', { brightness: 250 }), 500))
    expect(scorePhoto(m('ok'), 500)).toBeGreaterThan(scorePhoto(m('noire', { brightness: 10 }), 500))
  })
  it('couvertures : 3 au plus, une seule par groupe de doublons, sans les floues', () => {
    const items = [
      m('d1', { sharpness: 900 }), m('d2', { sharpness: 890 }),
      m('x', { dhash: 'ffffffff00000000' }), m('y', { dhash: '00ff00ff00ff00ff' }), m('z', { dhash: '3333333333333333' }),
      m('flou', { dhash: 'aaaaaaaaaaaaaaaa', sharpness: 5 }),
    ]
    const covers = coverPicks(items).map((c) => c.path)
    expect(covers).toHaveLength(3)
    expect(covers[0]).toBe('d1')
    expect(covers).not.toContain('d2')
    expect(covers).not.toContain('flou')
  })
})

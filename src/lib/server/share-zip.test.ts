import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expiresAt, hashToken, isShareToken, mediaId, newShareToken, parseExpiry, sameToken } from './share-token'
import { entryName, readme, zipFileName } from './event-zip'
import { zipChunks, type ZipEntry } from './zip-stream'
import type { SharedEvent } from './share-store'

const ev: SharedEvent = {
  id: 1, names: { fr: 'Été à Lyon', en: 'Summer', kh: 'រដូវក្តៅ' }, dates: { start: '2026-10-10', end: '2026-10-12' },
  place: 'Lyon', emoji: null, color: 'peach', coverPath: null, media: [],
}

describe('jetons de partage', () => {
  it('192 bits, uniques, format strict', () => {
    const a = newShareToken()
    expect(a).not.toBe(newShareToken())
    expect(Buffer.from(a, 'base64url')).toHaveLength(24)
    expect(isShareToken(a)).toBe(true)
    for (const bad of ['', 'x'.repeat(31), 'x'.repeat(33), `${'x'.repeat(31)}/`]) expect(isShareToken(bad)).toBe(false)
    expect(sameToken(a, a)).toBe(true)
    expect(sameToken(a, `${a}x`)).toBe(false)
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/)
  })
  it('expiration : 30 jours par défaut, jamais = null, autre valeur refusée', () => {
    expect(parseExpiry(undefined)).toBe('30d')
    expect(parseExpiry('90d')).toBeNull()
    expect(expiresAt('never')).toBeNull()
    expect(expiresAt('7d', 0)!.getTime()).toBe(7 * 86_400_000)
  })
  it('identifiant de média : ni chemin ni nom, extension gardée, propre à chaque jeton', () => {
    const id = mediaId('t1', '2026/10/10/secret-nom.JPG')
    expect(id).toMatch(/^[A-Za-z0-9_-]{16}\.jpg$/)
    expect(id).not.toContain('secret')
    expect(mediaId('t2', '2026/10/10/secret-nom.JPG')).not.toBe(id)
  })
})

describe('archive ZIP', () => {
  it('noms chronologiques', () => {
    expect(entryName({ path: '2026/10/10/a.JPG', day: '2026-10-10', takenAt: '2026-10-10T14:05:09' }, 2, 3)).toBe('2026-10-10_140509_002.jpg')
    expect(entryName({ path: '2026/10/11/b.mp4', day: '2026-10-11', takenAt: null }, 12, 3)).toBe('2026-10-11_000000_012.mp4')
    expect(zipFileName(ev)).toBe('2026-10-10-ete-a-lyon.zip')
  })

  it('en-tête PK, entrées, contenu (dont LISEZMOI) relus par un vrai dézippeur', async () => {
    const big = Buffer.alloc(300_000, 7)
    const text = readme(ev, 2, 0)
    const entries: ZipEntry[] = [
      { name: 'LISEZMOI.txt', date: new Date(0), open: async () => [Buffer.from(text)] },
      { name: '2026-10-10_140509_001.jpg', date: new Date('2026-10-10T14:05:09Z'), open: async () => [big.subarray(0, 100_000), big.subarray(100_000)] },
      { name: '2026-10-11_000000_002.mp4', date: new Date('2026-10-11T00:00:00Z'), open: async () => [] },
    ]
    const parts: Buffer[] = []
    for await (const c of zipChunks(entries)) parts.push(c)
    const zip = Buffer.concat(parts)
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304')
    const file = join(mkdtempSync(join(tmpdir(), 'lys-zip-')), 'a.zip')
    writeFileSync(file, zip)
    // zipfile de Python vérifie les CRC et les descripteurs.
    const out = execFileSync('python3', ['-I', '-c', `
import zipfile,sys,json
z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
print(json.dumps({"names":z.namelist(),"sizes":[i.file_size for i in z.infolist()],"readme":z.read("LISEZMOI.txt").decode("utf-8-sig")}))`, file]).toString()
    const got = JSON.parse(out)
    expect(got.names).toEqual(entries.map((e) => e.name))
    expect(got.sizes).toEqual([Buffer.byteLength(text), 300_000, 0])
    for (const s of ['Été à Lyon', 'រដូវក្តៅ', '2026-10-10 → 2026-10-12', 'Lyon', 'Fichiers · ឯកសារ : 2']) expect(got.readme).toContain(s)
  })

  it('une lecture S3 qui casse fait échouer le flux (pas d’archive faussement complète)', async () => {
    const boom = async function* () { yield Buffer.from('a'); throw new Error('s3') }
    const run = async () => { for await (const _ of zipChunks([{ name: 'a', date: new Date(0), open: async () => boom() }])) { /* consomme */ } }
    await expect(run()).rejects.toThrow('s3')
  })
})

// Jetons de partage public : pur (node:crypto), testé sans base.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export type ShareExpiry = '7d' | '30d' | 'never'
const DAYS: Record<ShareExpiry, number | null> = { '7d': 7, '30d': 30, never: null }

/** 192 bits aléatoires, 32 caractères base64url. */
export const newShareToken = () => randomBytes(24).toString('base64url')
export const isShareToken = (t: string) => /^[A-Za-z0-9_-]{32}$/.test(t)
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')

export function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function parseExpiry(v: unknown): ShareExpiry | null {
  if (v === undefined || v === null) return '30d'
  return v === '7d' || v === '30d' || v === 'never' ? v : null
}

export function expiresAt(e: ShareExpiry, now = Date.now()): Date | null {
  const d = DAYS[e]
  return d === null ? null : new Date(now + d * 86_400_000)
}

/** Identifiant opaque d'un média DANS un partage : ni le chemin S3 ni le nom du fichier, seulement l'extension. */
export function mediaId(token: string, path: string): string {
  const ext = (/\.([a-z0-9]{2,4})$/i.exec(path)?.[1] ?? 'bin').toLowerCase()
  return `${createHmac('sha256', token).update(path).digest('base64url').slice(0, 16)}.${ext}`
}

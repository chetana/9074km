import { sql } from 'drizzle-orm'
import { getDB } from './db'
import { hashToken, isShareToken, newShareToken, sameToken } from './share-token'

export interface ShareInfo { token: string; createdAt: string; expiresAt: string | null }
export interface EventMediaItem { path: string; day: string; takenAt: string | null }
export interface SharedEvent {
  id: number
  names: { fr: string; en: string; kh: string }
  dates: { start: string; end: string }
  place: string | null
  emoji: string | null
  color: string
  coverPath: string | null
  media: EventMediaItem[]
}

type Row = Record<string, any>
const rows = (res: any): Row[] => res.rows ?? res
const iso = (col: string) => sql.raw(`to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`)
const toInfo = (r: Row): ShareInfo => ({ token: r.token, createdAt: r.created, expiresAt: r.expires ?? null })

const liveShare = (eventId: number) => sql`
  SELECT s.token, ${iso('s.created_at')} AS created, ${iso('s.expires_at')} AS expires FROM event_shares s
  WHERE s.event_id = ${eventId} AND s.revoked_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > now())`

async function eventExists(db: { execute: (q: any) => any }, id: number, lock = false) {
  return rows(await db.execute(sql`SELECT 1 FROM events WHERE id = ${id} AND deleted_at IS NULL ${lock ? sql`FOR UPDATE` : sql``}`)).length > 0
}

/** undefined = évènement introuvable ; null = pas de lien actif. */
export async function getActiveShare(eventId: number): Promise<ShareInfo | null | undefined> {
  const db = getDB()
  if (!(await eventExists(db, eventId))) return undefined
  const r = rows(await db.execute(liveShare(eventId)))[0]
  return r ? toInfo(r) : null
}

export type CreateShare = { kind: 'ok'; share: ShareInfo } | { kind: 'exists'; share: ShareInfo } | { kind: 'not_found' }

/** Un seul lien actif par évènement : sans `replace`, un lien existant n'est jamais remplacé. */
export async function createShare(eventId: number, userId: number, expires: Date | null, replace: boolean): Promise<CreateShare> {
  return getDB().transaction(async (tx) => {
    if (!(await eventExists(tx, eventId, true))) return { kind: 'not_found' as const }
    const cur = rows(await tx.execute(liveShare(eventId)))[0]
    if (cur && !replace) return { kind: 'exists' as const, share: toInfo(cur) }
    await tx.execute(sql`UPDATE event_shares SET revoked_at = now() WHERE event_id = ${eventId} AND revoked_at IS NULL`)
    const token = newShareToken()
    const ins = rows(await tx.execute(sql`
      INSERT INTO event_shares (event_id, token, token_hash, created_by, expires_at)
      VALUES (${eventId}, ${token}, ${hashToken(token)}, ${userId}, ${expires ? expires.toISOString() : null}::timestamptz)
      RETURNING token, ${iso('created_at')} AS created, ${iso('expires_at')} AS expires`))[0]
    return { kind: 'ok' as const, share: toInfo(ins) }
  })
}

export async function revokeShare(eventId: number): Promise<boolean> {
  const r = rows(await getDB().execute(sql`UPDATE event_shares SET revoked_at = now() WHERE event_id = ${eventId} AND revoked_at IS NULL RETURNING id`))
  return r.length > 0
}

/** Médias d'un évènement vivant, triés par prise de vue (à défaut : jour du chemin puis nom). null = introuvable. */
export async function eventMediaChrono(eventId: number): Promise<SharedEvent | null> {
  const db = getDB()
  const e = rows(await db.execute(sql`
    SELECT id, name_fr, name_en, name_kh, to_char(date_start, 'YYYY-MM-DD') AS s, to_char(date_end, 'YYYY-MM-DD') AS e, place, emoji, color, cover_path
    FROM events WHERE id = ${eventId} AND deleted_at IS NULL`))[0]
  if (!e) return null
  const media = rows(await db.execute(sql`
    SELECT em.media_path AS path, to_char(m.taken_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS taken
    FROM event_media em LEFT JOIN media m ON m.path = em.media_path
    WHERE em.event_id = ${eventId} AND m.deleted_at IS NULL`))
    .map((r) => {
      const path = r.path as string
      return { path, day: path.split('/').slice(0, 3).join('-'), takenAt: (r.taken as string | null) ?? null }
    })
  const key = (m: EventMediaItem) => `${m.takenAt ?? `${m.day}T00:00:00`} ${m.path}`
  media.sort((a, b) => (key(a) < key(b) ? -1 : 1))
  return {
    id: e.id, names: { fr: e.name_fr, en: e.name_en, kh: e.name_kh }, dates: { start: e.s, end: e.e },
    place: e.place ?? null, emoji: e.emoji ?? null, color: e.color, coverPath: e.cover_path ?? null, media,
  }
}

/** Évènement visible par ce jeton, ou null (inconnu, expiré, révoqué, évènement supprimé). */
export async function findSharedEvent(token: string): Promise<SharedEvent | null> {
  if (!isShareToken(token)) return null
  let r: Row | undefined
  try {
    r = rows(await getDB().execute(sql`
      SELECT event_id, token FROM event_shares
      WHERE token_hash = ${hashToken(token)} AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())`))[0]
  } catch (e: any) {
    // Route publique : elle ne crée jamais le schéma. Table absente = aucun lien n'a jamais été créé.
    if ((e?.code ?? e?.cause?.code) === '42P01') return null
    throw e
  }
  if (!r || !sameToken(r.token, token)) return null
  return eventMediaChrono(r.event_id)
}

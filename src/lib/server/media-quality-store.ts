import { sql } from 'drizzle-orm'
import { getDB } from './db'
import type { PhotoMetrics } from '$lib/photo-quality'

/** `error` renseigné = photo illisible (mesures nulles) : on ne la retente pas. */
export type QualityRow = PhotoMetrics & { error: string | null }

const rows = (r: any): any[] => r.rows ?? r
const textArray = (a: string[]) => sql`ARRAY[${sql.join(a.map((v) => sql`${v}`), sql`, `)}]::text[]`

export async function readQuality(paths: string[]): Promise<QualityRow[]> {
  if (!paths.length) return []
  const res = rows(await getDB().execute(sql`SELECT media_path, dhash, sharpness, brightness, width, height, bytes, error
    FROM media_quality WHERE media_path = ANY(${textArray(paths)})`))
  return res.map((r) => ({
    path: r.media_path, dhash: r.dhash ?? '', sharpness: r.sharpness ?? 0, brightness: r.brightness ?? 0,
    width: r.width ?? 0, height: r.height ?? 0, bytes: Number(r.bytes ?? 0), error: r.error,
  }))
}

export async function saveQuality(row: { path: string; error: string | null } & Partial<PhotoMetrics>): Promise<void> {
  await getDB().execute(sql`INSERT INTO media_quality (media_path, dhash, sharpness, brightness, width, height, bytes, error)
    VALUES (${row.path}, ${row.dhash ?? null}, ${row.sharpness ?? null}, ${row.brightness ?? null}, ${row.width ?? null}, ${row.height ?? null}, ${row.bytes ?? null}, ${row.error})
    ON CONFLICT (media_path) DO UPDATE SET dhash = EXCLUDED.dhash, sharpness = EXCLUDED.sharpness, brightness = EXCLUDED.brightness,
      width = EXCLUDED.width, height = EXCLUDED.height, bytes = EXCLUDED.bytes, error = EXCLUDED.error, analyzed_at = now()`)
}

export async function clearQuality(paths: string[]): Promise<void> {
  if (paths.length) await getDB().execute(sql`DELETE FROM media_quality WHERE media_path = ANY(${textArray(paths)})`)
}

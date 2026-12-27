import { sql } from 'drizzle-orm'
import { getDB } from './db'

export interface SummaryRow { hash: string; source: 'ai' | 'template'; frText: string; khText: string; model?: string | null; ageMs?: number }

export async function getSummaryRow(eventId: number): Promise<SummaryRow | null> {
  const res: any = await getDB().execute(sql`
    SELECT inputs_hash, source, fr_text, kh_text, (extract(epoch FROM now() - updated_at) * 1000)::float8 AS age
    FROM event_summaries WHERE event_id = ${eventId}`)
  const r = (res.rows ?? res)[0]
  return r ? { hash: r.inputs_hash, source: r.source, frText: r.fr_text, khText: r.kh_text, ageMs: r.age } : null
}

export async function saveSummaryRow(eventId: number, r: SummaryRow): Promise<void> {
  await getDB().execute(sql`
    INSERT INTO event_summaries (event_id, lang, fr_text, kh_text, source, model, inputs_hash)
    VALUES (${eventId}, 'fr', ${r.frText}, ${r.khText}, ${r.source}, ${r.model ?? null}, ${r.hash})
    ON CONFLICT (event_id) DO UPDATE SET fr_text = EXCLUDED.fr_text, kh_text = EXCLUDED.kh_text, source = EXCLUDED.source,
      model = EXCLUDED.model, inputs_hash = EXCLUDED.inputs_hash, updated_at = now()`)
}

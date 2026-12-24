import { sql } from 'drizzle-orm'
import { getDB } from './db'
import type { CreateGiftInput, GiftKind, Giver, PatchGiftInput } from './gifts-validate'
import type { GiftDTO } from '../gifts-types'

export type { GiftDTO }

type Row = Record<string, any>

const SELECT_GIFT = sql`
  SELECT id, to_char(date_start, 'YYYY-MM-DD') AS date_start, title, title_kh, story, story_kh,
    giver, giver_label, kind, media
  FROM gifts`

const rows = (res: any): Row[] => res.rows ?? res

function parseMedia(v: unknown): string[] {
	if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string')
	if (typeof v === 'string') {
		try {
			const p = JSON.parse(v)
			return Array.isArray(p) ? p.filter((x): x is string => typeof x === 'string') : []
		} catch {
			return []
		}
	}
	return []
}

export function toGiftDTO(r: Row): GiftDTO {
	return {
		id: r.id,
		dateStart: r.date_start,
		title: r.title,
		titleKh: r.title_kh ?? null,
		story: r.story ?? null,
		storyKh: r.story_kh ?? null,
		giver: r.giver as Giver,
		giverLabel: r.giver_label ?? null,
		kind: r.kind as GiftKind,
		media: parseMedia(r.media),
	}
}

/** Liste chronologique : date croissante, puis id (fil gauche → droite, le plus récent à droite). */
export async function listGifts(): Promise<GiftDTO[]> {
	const res = await getDB().execute(sql`${SELECT_GIFT} WHERE deleted_at IS NULL ORDER BY date_start ASC, id ASC`)
	return rows(res).map(toGiftDTO)
}

export async function getGift(id: number): Promise<GiftDTO | null> {
	const res = await getDB().execute(sql`${SELECT_GIFT} WHERE id = ${id} AND deleted_at IS NULL`)
	const r = rows(res)[0]
	return r ? toGiftDTO(r) : null
}

export async function createGift(input: CreateGiftInput): Promise<GiftDTO> {
	return getDB().transaction(async (tx) => {
		const ins = rows(await tx.execute(sql`
			INSERT INTO gifts (date_start, title, title_kh, story, story_kh, giver, giver_label, kind, media)
			VALUES (${input.dateStart}::date, ${input.title}, ${input.titleKh}, ${input.story}, ${input.storyKh},
				${input.giver}, ${input.giverLabel}, ${input.kind}, ${JSON.stringify(input.media)}::jsonb)
			RETURNING id`))
		const id = ins[0].id as number
		const res = await tx.execute(sql`${SELECT_GIFT} WHERE id = ${id} AND deleted_at IS NULL`)
		return toGiftDTO(rows(res)[0])
	})
}

export async function patchGift(id: number, p: PatchGiftInput): Promise<GiftDTO | null> {
	const sets = [sql`updated_at = now()`]
	if (p.dateStart !== undefined) sets.push(sql`date_start = ${p.dateStart}::date`)
	if (p.title !== undefined) sets.push(sql`title = ${p.title}`)
	if (p.titleKh !== undefined) sets.push(sql`title_kh = ${p.titleKh}`)
	if (p.story !== undefined) sets.push(sql`story = ${p.story}`)
	if (p.storyKh !== undefined) sets.push(sql`story_kh = ${p.storyKh}`)
	if (p.giver !== undefined) sets.push(sql`giver = ${p.giver}`)
	if (p.giverLabel !== undefined) sets.push(sql`giver_label = ${p.giverLabel}`)
	if (p.kind !== undefined) sets.push(sql`kind = ${p.kind}`)
	if (p.media !== undefined) sets.push(sql`media = ${JSON.stringify(p.media)}::jsonb`)
	return getDB().transaction(async (tx) => {
		const upd = rows(await tx.execute(sql`
			UPDATE gifts SET ${sql.join(sets, sql`, `)}
			WHERE id = ${id} AND deleted_at IS NULL RETURNING id`))
		if (!upd.length) return null
		const res = await tx.execute(sql`${SELECT_GIFT} WHERE id = ${id} AND deleted_at IS NULL`)
		return toGiftDTO(rows(res)[0])
	})
}

export async function softDeleteGift(id: number): Promise<boolean> {
	const res = rows(await getDB().execute(sql`UPDATE gifts SET deleted_at = now(), updated_at = now() WHERE id = ${id} AND deleted_at IS NULL RETURNING id`))
	return res.length > 0
}

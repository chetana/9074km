import { sql, type SQL } from 'drizzle-orm'
import { getDB } from './db'
import { hasDate, type MediaKindFilter, type SortOrder, type Term } from '../coffre-search'

export interface SearchMediaItem { path: string; day: string; kind: 'image' | 'video' }

// Accents latins retirés côté SQL (même règle que foldText) : les diacritiques combinants, sans équivalent dans la
// seconde chaîne de translate(), sont supprimés (noms de fichiers décomposés).
const COMBINING = Array.from({ length: 0x70 }, (_, i) => String.fromCharCode(0x300 + i)).join('')
const ACCENTED = 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ' + COMBINING
const PLAIN = 'aaaaaaceeeeiiiinooooouuuuyy'

// Vidéo d'après l'extension ; sert pour les chemins rattachés à un évènement mais pas (encore) indexés dans `media`.
const VIDEO_RE = `\\.(mp4|mov|webm|avi|mkv)$`

// Tout ce que le coffre connaît : l'index `media`, plus les photos d'un évènement vivant qui n'y sont pas.
const ALL_MEDIA = sql`
  SELECT m.path, m.kind FROM media m WHERE m.deleted_at IS NULL
  UNION ALL
  SELECT em.media_path, CASE WHEN em.media_path ~* ${VIDEO_RE} THEN 'video' ELSE 'image' END
  FROM event_media em JOIN events e ON e.id = em.event_id AND e.deleted_at IS NULL
  WHERE NOT EXISTS (SELECT 1 FROM media m WHERE m.path = em.media_path)`

// Le jour vient du chemin AAAA/MM/JJ/fichier (comparaison de chaînes : aucune conversion qui puisse échouer).
const pad = (n: number) => String(n).padStart(2, '0')

function termSql(t: Term): SQL {
  const name = sql`translate(lower(split_part(a.path, '/', 4)), ${ACCENTED}, ${PLAIN})`
  const like = () => sql`${name} LIKE ${`%${t.text!.replace(/[\\%_]/g, '\\$&')}%`}`
  if (!hasDate(t)) return like()
  const date: SQL[] = []
  if (t.year !== undefined) date.push(sql`split_part(a.path, '/', 1) = ${String(t.year)}`)
  if (t.month !== undefined) date.push(sql`split_part(a.path, '/', 2) = ${pad(t.month)}`)
  if (t.day !== undefined) date.push(sql`split_part(a.path, '/', 3) = ${pad(t.day)}`)
  const byDate = sql`(${sql.join(date, sql` AND `)})`
  // Un nom de mois peut aussi être un bout de nom de fichier ; une année reste une date.
  return t.text !== null && t.year === undefined ? sql`(${byDate} OR ${like()})` : byDate
}

export async function searchMedia(terms: Term[], kind: MediaKindFilter, sort: SortOrder, limit: number): Promise<{ items: SearchMediaItem[]; total: number }> {
  if (!terms.length) return { items: [], total: 0 }
  const where = terms.map(termSql)
  if (kind !== 'all') where.push(sql`a.kind = ${kind}`)
  const dir = sort === 'asc' ? sql`ASC` : sql`DESC`
  const res: any = await getDB().execute(sql`
    SELECT a.path, a.kind, count(*) OVER()::int AS total FROM (${ALL_MEDIA}) a
    WHERE ${sql.join(where, sql` AND `)}
    ORDER BY left(a.path, 10) ${dir}, a.path ${dir} LIMIT ${limit}`)
  const rows: any[] = res.rows ?? res
  return {
    items: rows.map((r) => ({ path: r.path, day: r.path.slice(0, 10).replaceAll('/', '-'), kind: r.kind })),
    total: rows[0]?.total ?? 0,
  }
}

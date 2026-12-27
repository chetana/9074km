// Résumé d'évènement : cache Postgres, génération GLM (FR puis khmer par le pipeline de lot), repli gabarit.
// Aucune erreur ne remonte à l'interface : au pire le gabarit.
import { chatGo, glmEnabled } from './glm'
import { translateNamesBatch } from './translate-batch'
import { eventMediaChrono, type SharedEvent } from './share-store'
import { createUserLimiter, takeTranslation } from './events-limits'
import { getSummaryRow, saveSummaryRow, type SummaryRow } from './event-summary-store'
import {
  buildFacts, buildSummaryPrompt, fixKhMoments, inputsHash, khSummaryOk, parseSummaryFr, templateSummary, type SummaryText,
} from './event-summary'

export interface Summary extends SummaryText { source: 'ai' | 'template' }
export interface SummaryResult { summary: Summary | null; pending: boolean }

/** Attente maximale d'une requête HTTP ; la génération continue ensuite et remplit le cache. */
export const WAIT_MS = 8_000
const GENERATION_MS = 45_000
const RETRY_TEMPLATE_MS = 3_600_000
const MODEL = 'glm-5.3-flash'

const perEvent = createUserLimiter(60_000, 1) // clé = évènement : une génération par minute
const inflight = new Map<number, { hash: string; job: Promise<Summary> }>()

export function resetSummaryForTests() { perEvent.reset(); inflight.clear() }

const fromRow = (r: SummaryRow): Summary => ({ fr: r.frText, kh: r.khText, source: r.source })
const template = (ev: SharedEvent): Summary => ({ ...templateSummary(ev), source: 'template' })

function within<T, F>(job: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([job, new Promise<F>((r) => { timer = setTimeout(() => r(fallback), ms) })]).finally(() => clearTimeout(timer))
}

async function askAi(ev: SharedEvent): Promise<SummaryText | null> {
  const facts = buildFacts(ev)
  const { system, user } = buildSummaryPrompt(facts)
  const fr = parseSummaryFr(await chatGo(system, user, 600), facts)
  if (!fr) return null
  const kh = fixKhMoments(fr, (await translateNamesBatch([fr]))[0]?.kh ?? '')
  return khSummaryOk(fr, kh, [facts.nom, facts.lieu ?? '']) ? { fr, kh } : null
}

async function generate(ev: SharedEvent, hash: string, row: SummaryRow | null): Promise<Summary> {
  let text: SummaryText | null = null
  try {
    text = await within(askAi(ev), GENERATION_MS, null)
    if (!text) console.warn(`[summary] sortie IA absente ou rejetée (évènement ${ev.id})`)
  } catch (e) {
    console.warn(`[summary] IA indisponible (évènement ${ev.id}): ${(e as Error)?.message?.slice(0, 120)}`)
  }
  // Un échec ne dégrade jamais un texte IA encore valable.
  if (!text && row?.source === 'ai' && row.hash === hash) return fromRow(row)
  const out: Summary = text ? { ...text, source: 'ai' } : template(ev)
  try {
    await saveSummaryRow(ev.id, { hash, source: out.source, frText: out.fr, khText: out.kh, model: text ? MODEL : null })
  } catch (e) {
    console.error(`[summary] cache non écrit (évènement ${ev.id}): ${(e as Error)?.message?.slice(0, 120)}`)
  }
  return out
}

/** Génération en cours ou nouvelle ; 'limited' = déjà une dans la minute ; null = IA coupée ou quota épuisé. */
function start(ev: SharedEvent, hash: string, row: SummaryRow | null, userId: number): Promise<Summary> | 'limited' | null {
  const current = inflight.get(ev.id)
  if (current?.hash === hash) return current.job
  if (!glmEnabled()) return null
  if (!perEvent.take(ev.id)) return 'limited'
  if (!takeTranslation(userId)) { perEvent.refund(ev.id); return null }
  const job = generate(ev, hash, row).finally(() => { if (inflight.get(ev.id)?.job === job) inflight.delete(ev.id) })
  inflight.set(ev.id, { hash, job })
  return job
}

async function load(eventId: number) {
  const ev = await eventMediaChrono(eventId)
  if (!ev) return null
  if (!ev.media.length) return { ev, empty: true as const }
  const hash = inputsHash(buildFacts(ev), ev.names.kh)
  return { ev, empty: false as const, hash, row: await getSummaryRow(eventId) }
}

/** null = évènement introuvable. Sans `wait`, rend tout de suite le repli avec `pending` si l'IA travaille. */
export async function getSummary(eventId: number, userId: number, wait = false): Promise<SummaryResult | null> {
  const s = await load(eventId)
  if (!s) return null
  if (s.empty) return { summary: null, pending: false }
  const { ev, hash, row } = s
  if (row?.hash === hash && (row.source === 'ai' || (row.ageMs ?? 0) < RETRY_TEMPLATE_MS)) return { summary: fromRow(row), pending: false }
  const fallback = template(ev)
  const job = start(ev, hash, row, userId)
  if (!job || job === 'limited') return { summary: fallback, pending: false }
  if (!wait) return { summary: fallback, pending: true }
  return { summary: await within(job, WAIT_MS, fallback), pending: false }
}

export async function regenerateSummary(eventId: number, userId: number): Promise<(SummaryResult & { limited: boolean }) | null> {
  const s = await load(eventId)
  if (!s) return null
  if (s.empty) return { summary: null, pending: false, limited: false }
  const { ev, hash, row } = s
  const current = row?.hash === hash ? fromRow(row) : template(ev)
  const job = start(ev, hash, row, userId)
  if (!job || job === 'limited') return { summary: current, pending: false, limited: job === 'limited' }
  const done = await within(job, WAIT_MS, null)
  return { summary: done ?? current, pending: !done, limited: false }
}

/** Page publique : cache valable, sinon gabarit. Jamais d'appel IA ni de création de schéma. */
export async function publicSummary(ev: SharedEvent): Promise<Summary | null> {
  if (!ev.media.length) return null
  try {
    const row = await getSummaryRow(ev.id)
    if (row && row.hash === inputsHash(buildFacts(ev), ev.names.kh)) return fromRow(row)
  } catch { /* table absente : aucun résumé n'a encore été calculé */ }
  return template(ev)
}

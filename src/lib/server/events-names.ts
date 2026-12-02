import { geminiTranslateAll } from './vertex'
import { buildEventNameUser } from './khmer-guards'
import { containsKhmer } from './events-validate'
import { applyTranslations } from './events-store'
import { takeTranslation } from './events-limits'
import { translateNamesBatch, BATCH_MAX_ITEMS } from './translate-batch'
import type { BatchItem, BatchTranslations } from './translate-batch'
import type { NameLang } from './events-validate'

const clamp = (s: string | undefined, fallback: string) => {
  const t = (s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
  return t ? Array.from(t).slice(0, 80).join('') : fallback
}

/** Traduit le nom en arrière-plan : jamais bloquant, erreurs journalisées. Appelée APRÈS l'écriture. */
export function scheduleNameTranslation(userId: number, eventId: number, srcLang: NameLang, srcText: string): boolean {
  if (!takeTranslation(userId)) return false // plafond atteint : le nom source reste dans les 3 langues, names_pending=true
  void translateAndApply(eventId, srcLang, srcText)
  return true
}

async function translateAndApply(eventId: number, srcLang: NameLang, srcText: string): Promise<void> {
  try {
    const t = await geminiTranslateAll(srcText, undefined, undefined, buildEventNameUser)
    const out = { fr: clamp(t.fr, srcText), en: clamp(t.en, srcText), kh: clamp(t.kh, srcText) }
    out[srcLang] = srcText
    // Un « khmer » sans caractère khmer = repli de dernier recours du moteur : on laisse en attente.
    if (srcLang !== 'kh' && !containsKhmer(out.kh)) {
      console.warn(`[events] traduction khmère inexploitable pour l'évènement ${eventId}, names_pending conservé`)
      return
    }
    await applyTranslations(eventId, srcLang, srcText, out)
  } catch (e) {
    console.error(`[events] traduction du nom échouée (évènement ${eventId}):`, (e as Error)?.message)
  }
}

// Même validation/écriture que translateAndApply, mais la traduction vient du batch.
async function applyBatchItem(eventId: number, srcLang: NameLang, srcText: string, t: BatchTranslations): Promise<void> {
  const out = { fr: clamp(t.fr, srcText), en: clamp(t.en, srcText), kh: clamp(t.kh, srcText) }
  out[srcLang] = srcText
  if (srcLang !== 'kh' && !containsKhmer(out.kh)) {
    console.warn(`[events] traduction khmère inexploitable (batch) pour l'évènement ${eventId}, names_pending conservé`)
    return
  }
  await applyTranslations(eventId, srcLang, srcText, out)
}

const HEAL_COOLDOWN_MS = 10 * 60 * 1000
const HEAL_MAX_TRIES = 3
const healed = new Map<number, { at: number; tries: number }>()

export function resetHealForTests() { healed.clear() }

/** Relance la traduction des noms restés en attente (évènements créés par script) ; 10 min entre
 * deux essais, 3 essais max par évènement. Dès que ≥ 2 noms sont en attente, ils partent en UN
 * SEUL appel batch (chantier item 61) : le plafond de quota est réservé nom par nom avant l'appel,
 * le repli individuel (geminiTranslateAll) ne re-consomme donc pas de quota. Un nom seul suit le
 * chemin historique (scheduleNameTranslation), inchangé. */
export function healPendingNames(
  userId: number,
  events: { id: number; nameSrcLang: NameLang; namesPending: boolean; names: Record<NameLang, string> }[],
  now = Date.now()
): number {
  const eligible = events.filter(ev => {
    if (!ev.namesPending) return false
    const h = healed.get(ev.id) ?? { at: 0, tries: 0 }
    return h.tries < HEAL_MAX_TRIES && now - h.at >= HEAL_COOLDOWN_MS
  })
  const reserved: typeof eligible = []
  for (const ev of eligible) {
    if (reserved.length >= BATCH_MAX_ITEMS) break
    if (!takeTranslation(userId)) break
    reserved.push(ev)
  }
  if (!reserved.length) return 0
  for (const ev of reserved) {
    const h = healed.get(ev.id) ?? { at: 0, tries: 0 }
    healed.set(ev.id, { at: now, tries: h.tries + 1 })
  }
  void (async () => {
    if (reserved.length === 1) return translateAndApply(reserved[0].id, reserved[0].nameSrcLang, reserved[0].names[reserved[0].nameSrcLang])
    let results: BatchItem[] = []
    try {
      results = await translateNamesBatch(reserved.map(ev => ev.names[ev.nameSrcLang]))
    } catch (e) {
      console.warn(`[events] batch des noms en attente échoué (${(e as Error)?.message}) → repli individuel`)
    }
    for (let i = 0; i < reserved.length; i++) {
      const ev = reserved[i]
      const t = results[i]
      if (t) await applyBatchItem(ev.id, ev.nameSrcLang, ev.names[ev.nameSrcLang], t)
      else await translateAndApply(ev.id, ev.nameSrcLang, ev.names[ev.nameSrcLang]) // repli individuel (quota déjà réservé)
    }
  })().catch(e => console.error(`[events] heal batch imprévu :`, (e as Error)?.message))
  return reserved.length
}

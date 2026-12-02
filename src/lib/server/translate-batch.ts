// Batch de traductions (chantier item 61, 02/12/2026) — un seul appel LLM pour N textes
// indépendants, au lieu d'un appel par texte. Cible réelle : les noms d'évènements en attente
// (healPendingNames) qui partaient en N appels GLM à chaque liste du coffre.
//
// Contrat : ne lève JAMAIS — un item non traduisible ressort null et l'appelant décide du repli
// individuel (geminiTranslateAll). Les garde-fous khmer (khmer-guards.ts) s'appliquent item par
// item : script étranger ou latin collé → item null (jamais envoyé tel quel à l'utilisateur).
// La relance est GLOBALE au sous-lot : une sortie JSON mal formée (schéma, index manquant) est
// re-demander telle quelle, au plus BATCH_RETRIES relances.
import { chatGo } from './glm'
import {
	buildBatchTranslateSystem, buildBatchTranslateUser, buildBatchRetryNote, pickBatchTranslations,
	cleanKhmer, containsForeignScript, containsGluedLatin, khmerRatioTooLow, khmerTooShort,
	khmerRepetition, frEnIdentical, MAX_OUTPUT_CEILING,
} from './khmer-guards'

export interface BatchTranslations { fr: string; en: string; kh: string; lang: string }
export type BatchItem = BatchTranslations | null

// Plafonds de taille : au plus 8 textes et 2400 caractères par appel (noms d'évènements ~20-80
// caractères → 8 tient largement ; le plafond de caractères protège d'un lot de messages longs
// qui ferait déborder le budget de sortie). Le prompt système (~3-4 k tokens) étant partagé,
// regrouper les textes amortit surtout son coût et le nombre de requêtes.
export const BATCH_MAX_ITEMS = 8
export const BATCH_MAX_CHARS = 2400
// 1 appel initial + 2 relances sur sortie inexploitable (même politique que chatGo/geminiRequest).
export const BATCH_RETRIES = 2

/** Découpe en sous-lots respectant les deux plafonds. Un texte plus long que maxChars part seul
 * dans son sous-lot (pas de troncature : le budget de sortie du modèle suit translateBudget). */
export function batchSplit(texts: string[], maxItems = BATCH_MAX_ITEMS, maxChars = BATCH_MAX_CHARS): string[][] {
	const groups: string[][] = []
	let cur: string[] = []
	let curLen = 0
	for (const t of texts) {
		if (cur.length && (cur.length >= maxItems || curLen + t.length > maxChars)) {
			groups.push(cur)
			cur = []
			curLen = 0
		}
		cur.push(t)
		curLen += t.length
	}
	if (cur.length) groups.push(cur)
	return groups
}

/** Traduit N textes indépendants (ordre d'entrée conservé). Rend exactement texts.length items,
 * null pour chaque item non traduisible après relances. */
export async function translateNamesBatch(texts: string[]): Promise<BatchItem[]> {
	const out: BatchItem[] = new Array(texts.length).fill(null)
	let from = 0
	for (const group of batchSplit(texts)) {
		const items = await translateGroup(group)
		items.forEach((t, i) => { out[from + i] = t })
		from += group.length
	}
	return out
}

async function translateGroup(texts: string[]): Promise<BatchItem[]> {
	const system = buildBatchTranslateSystem()
	const user = buildBatchTranslateUser(texts.map(t => ({ text: t })))
	// Budget de sortie : ~1 token de sortie par caractère d'entrée ×3 langues, comme translateBudget
	// en single — le JSON d'enveloppe en un peu plus, le khmer gourmand en tokens un peu moins par
	// item (le contexte couple n'est répété qu'une fois). Plafonné par translateBudget.
	const totalChars = texts.reduce((s, t) => s + t.length, 0)
	// ~1 token de sortie par caractère d'entrée ×3 langues (même ratio que translateBudget en
	// single) : l'enveloppe JSON ajoute un peu, le contexte couple n'étant répété qu'une fois.
	const budget = Math.min(MAX_OUTPUT_CEILING, Math.max(1024, Math.ceil(totalChars * 3)))

	let lastErr = ''
	for (let attempt = 0; attempt <= BATCH_RETRIES; attempt++) {
		const retryNote = attempt === 0 ? '' : buildBatchRetryNote(lastErr)
		try {
			const raw = await chatGo(system, user + retryNote, budget)
			const parsed = pickBatchTranslations(raw, texts.length)
			return parsed.map((t, i) => guardItem(t, texts[i]))
		} catch (e) {
			lastErr = String((e as Error)?.message ?? e).slice(0, 200)
			console.warn(`[batch] sortie inexploitable (essai ${attempt + 1}/${BATCH_RETRIES + 1}) : ${lastErr}`)
		}
	}
	return new Array(texts.length).fill(null)
}

// Garde-fous khmer item par item (khmer-guards.ts) : nettoyage de la romanisation latine, puis
// rejet des corruptions qui se sont déjà vues en prod. Les garde-fous renforcés du 02/12/2026
// (item 61, chantier 4) s'appliquent aussi : ratio khmer, sortie trop courte, répétitions en
// boucle, fr==en pour une source khmère. Restent HORS batch les heuristiques de sens liées à
// l'auteur (glossaire pronom, tendresse) : un nom d'évènement n'a pas d'auteur connu.
// Item null = l'appelant décide du repli individuel (geminiTranslateAll) — jamais d'envoi tel quel.
function guardItem(t: BatchTranslations, src: string): BatchItem {
	const kh = cleanKhmer(t.kh)
	if (containsForeignScript(kh)) return null
	if (containsGluedLatin(kh)) return null
	if (khmerRatioTooLow(kh)) return null
	if (khmerTooShort(src, kh)) return null
	if (khmerRepetition(kh)) return null
	if (frEnIdentical(src, t.fr, t.en)) return null
	return { ...t, kh }
}

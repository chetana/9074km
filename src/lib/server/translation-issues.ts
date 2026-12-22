// Journal des traductions khmères suspectes (script étranger / latin corrompu détecté
// automatiquement), pour alimenter le lexique du prompt sans jamais le modifier tout seul.
// Un fichier par incident (pas de append S3) sous translation-issues/YYYY/MM/DD/<ts>-<rand>.json.
// Relu périodiquement via un skill dédié qui propose des ajouts au lexique (GLM_ADAPT / vertex.ts)
// — validés par Chetana avant merge, jamais appliqués automatiquement.
import { getGcsBucket } from './gcs'
import { type TranslationIssueReason, maskForeignScript } from './khmer-guards'

export interface TranslationIssue {
	// glossary_miss/number_drift ajoutés le 24/09/2026 : glossaryEchoed/numbersPreserved lisent la
	// SOURCE directement (khmer-guards.ts), contrairement à termsEchoed qui dépend du modèle pour
	// annoncer un terme difficile dans `terms[]` — ils couvrent le cas où il ne l'annonce jamais.
	// khmer_ratio/too_short/repetition/fr_en_identical ajoutés le 02/12/2026 (item 61, chantier 4) :
	// le type fait référence à TranslationIssueReason de khmer-guards.ts (source unique) + les
	// raisons techniques parse_failure/shape_invalid qui ne passent jamais par la chaîne suspect.
	reason: TranslationIssueReason | 'parse_failure' | 'shape_invalid'
	sourceText: string
	author?: string
	badKh: string
	fixedKh: string
	engine: 'glm' | 'gemini'
}

export async function logTranslationIssue(issue: TranslationIssue): Promise<void> {
	try {
		const now = new Date()
		const y = String(now.getFullYear())
		const m = String(now.getMonth() + 1).padStart(2, '0')
		const d = String(now.getDate()).padStart(2, '0')
		const key = `translation-issues/${y}/${m}/${d}/${now.getTime()}-${Math.random().toString(36).slice(2, 8)}.json`
		const bucket = getGcsBucket()
		// Journal expurgé : aucun caractère de script étranger (arabe, thaï…) n'est écrit sur S3 ;
		// les runs fautifs deviennent un marqueur, le khmer/français utile à la revue du lexique reste.
		const redacted = {
			...issue,
			sourceText: maskForeignScript(issue.sourceText),
			badKh: maskForeignScript(issue.badKh),
			fixedKh: maskForeignScript(issue.fixedKh),
		}
		await bucket.file(key).save(JSON.stringify({ ts: now.toISOString(), ...redacted }, null, 2), { contentType: 'application/json' })
	} catch (e) {
		// Best-effort : un échec de log ne doit jamais casser la traduction elle-même.
		console.warn(`[translation-issues] échec de journalisation (${(e as Error).message})`)
	}
}

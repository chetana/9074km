// Moteur IA unique de lys.chetana.fr : GLM / OpenCode Go via glm.ts (ClinePass + OpenCode Go).
// Plus aucun appel Gemini/Vertex/GCP : la traduction, les suggestions, les leçons et la
// correction passent tous par chatGo, avec les garde-fous khmer de khmer-guards.ts.
// La dictée vocale est faite par le navigateur (SpeechRecognition), voir /lib/speech-recognition.
import { glmEnabled, chatGo, goFallbackModel, GLM_ADAPT } from './glm'
import { logTranslationIssue } from './translation-issues'
import {
	type Translations, type TranslateTerm, type LessonItem, type TranslationSuggestion,
	translateBudget, splitIntoChunks,
	cleanKhmer, detectIsChet,
	pickTranslation, pickSuggestion, termsEchoed, GLOSSARY_LINES, GLOSSARY_KH_LINES,
	glossaryEchoed, numbersPreserved, tendernessAdded, pronounSwapped, suspectKhmerIssue,
	structuralKhmerIssue,
	type TranslationIssueReason,
	buildTranslateSystem, buildTranslateUser, coupleContext,
} from './khmer-guards'

export type { Translations, TranslationSuggestion, LessonItem, TranslateTerm }

// Modèle de secours DANS l'abonnement (ClinePass/OpenCode Go), jamais hors GLM : kimi-k3 par
// défaut, GO_FALLBACK_MODEL=0 le coupe (voir glm.ts).
function candidateModels(): Array<string | undefined> {
	const fb = goFallbackModel()
	return fb ? [undefined, fb] : [undefined]
}

function assertGlmAvailable(): void {
	if (!glmEnabled()) throw new Error('GLM indisponible (moteur désactivé ou non configuré)')
}

/**
 * Appel GLM system/user de la traduction (prompt système cacheable côté provider).
 * Lève si GLM est désactivé ou si le(s) modèle(s) échouent techniquement.
 */
async function callGlmSystem(system: string, user: string, maxTokens: number, model?: string): Promise<string> {
	assertGlmAvailable()
	return chatGo(`${system}\n\n${GLM_ADAPT}`, user, maxTokens, model)
}

async function callGlmJson(prompt: string, maxTokens: number): Promise<string> {
	assertGlmAvailable()
	const sys = `Tu réponds UNIQUEMENT avec un JSON valide (sans markdown).${GLM_ADAPT}`
	let lastError: Error | null = null
	for (const model of candidateModels()) {
		try {
			return await chatGo(sys, prompt, maxTokens, model)
		} catch (e) {
			lastError = e as Error
			console.warn(`[ai] ${model ?? 'glm-5.3-flash'} échoué (${lastError.message})`)
		}
	}
	throw lastError ?? new Error('GLM a échoué')
}

// ─────────────────────────── Traduction des messages ───────────────────────────

async function translateWithGlm(
	text: string, author: string | undefined, previousMessage: string | undefined,
	budgetFactor = 4, buildUser?: (text: string) => string
): Promise<Translations> {
	const system = buildTranslateSystem(author)
	const user = buildUser ? buildUser(text) : buildTranslateUser(text, previousMessage)
	const budget = translateBudget(text, budgetFactor)
	const isChet = detectIsChet(author)
	// Chaîne unique de contrôle khmer (khmer-guards.ts), partagée avec suggestTranslation.
	const suspect = (t: Translations): TranslationIssueReason | null => suspectKhmerIssue(text, t, isChet)
	const models = candidateModels()

	let rejectedReason: TranslationIssueReason | null = null
	let rejectedBadKh = ''
	let lastError = ''

	for (let i = 0; i < models.length; i++) {
		const model = models[i]
		const isLast = i === models.length - 1
		try {
			const raw = await callGlmSystem(system, user, budget, model)
			const t = pickTranslation(raw)
			const reason = suspect(t)
			if (reason) {
				if (!rejectedReason) { rejectedReason = reason; rejectedBadKh = t.kh }
				console.warn(`[translate] ${model ?? 'glm-5.3-flash'} sortie suspecte (${reason})${isLast ? '' : ` → relance ${models[i + 1]}`}`)
				lastError = `sortie suspecte (${reason})`
				continue
			}
			// `termsEchoed` est heuristique : il déclenche une relance sur un autre modèle, mais ne
			// rejette jamais la dernière sortie (sinon un terme annoncé différemment coûterait la
			// traduction entière — bug du 01/10/2026). Les corruptions structurelles, elles, sont
			// déjà rejetées par suspect() ci-dessus.
			if (!termsEchoed(t, text)) {
				if (!isLast) {
					console.warn(`[translate] terme annoncé absent du khmer final (${model ?? 'glm-5.3-flash'}) → relance ${models[i + 1]}`)
					lastError = 'terme du glossaire annoncé mais absent du khmer final'
					continue
				}
				console.warn('[translate] terme annoncé absent du khmer final chez le dernier modèle — traduction conservée')
			}
			if (rejectedReason) {
				void logTranslationIssue({ reason: rejectedReason, sourceText: text, author, badKh: rejectedBadKh, fixedKh: t.kh, engine: 'glm' })
			}
			return { fr: t.fr, en: t.en, kh: cleanKhmer(t.kh), lang: t.lang }
		} catch (e) {
			lastError = (e as Error).message
			console.warn(`[translate] ${model ?? 'glm-5.3-flash'} échoué (${lastError})${isLast ? '' : ` → relance ${models[i + 1]}`}`)
		}
	}

	// Aucun modèle GLM n'a produit de khmer exploitable : on journalise la dernière corruption
	// structurelle connue (jamais de sortie corrompue livrée) et on lève une erreur propre.
	const structural = rejectedReason ? structuralKhmerIssue(text, { kh: rejectedBadKh, fr: '', en: '' }) : null
	if (rejectedReason) {
		void logTranslationIssue({ reason: rejectedReason, sourceText: text, author, badKh: rejectedBadKh, fixedKh: '', engine: 'glm' })
	}
	throw new Error(`traduction GLM inexploitable (${structural ?? rejectedReason ?? lastError ?? 'indisponible'})`)
}

/** Traduit un texte dans les 3 langues via GLM uniquement. Lève une erreur propre si GLM échoue
 * après relances et découpage (jamais de bascule GCP, jamais de khmer corrompu livré). */
export async function translateAll(
	text: string, author?: string, previousMessage?: string, buildUser?: (text: string) => string
): Promise<Translations> {
	try {
		return await translateWithGlm(text, author, previousMessage, 4, buildUser)
	} catch (e) {
		const chunks = splitIntoChunks(text, 700)
		if (chunks.length <= 1) throw e // texte court : erreur propre remontée à l'appelant
		// Message très long (JSON tronqué) : on découpe en phrases et on recolle.
		console.warn(`[translate] échec GLM seul (${(e as Error).message}) — découpage en morceaux`)
		return translateInChunks(text, author, previousMessage, buildUser)
	}
}

async function translateInChunks(text: string, author?: string, previousMessage?: string, buildUser?: (text: string) => string): Promise<Translations> {
	const chunks = splitIntoChunks(text, 700)
	const parts: Translations[] = []
	let ctx = previousMessage
	let failed = 0
	let lastError: Error | null = null
	for (const chunk of chunks) {
		try {
			const t = await translateWithGlm(chunk, author, ctx, 4, buildUser)
			parts.push(t)
			ctx = `${ctx ? ctx + '\n' : ''}${author ?? '?'}: ${chunk}` // enchaîne le contexte pour la cohérence
		} catch (e) {
			failed++
			lastError = e as Error
			console.warn(`[translate] morceau échoué après relances GLM (${lastError.message}) — texte source conservé pour ce bout`)
			void logTranslationIssue({ reason: 'parse_failure', sourceText: chunk, author, badKh: '(aucune sortie exploitable)', fixedKh: chunk, engine: 'glm' })
			parts.push({ fr: chunk, en: chunk, kh: chunk, lang: '' })
		}
	}
	if (failed === chunks.length) throw lastError ?? new Error('traduction GLM indisponible')
	return {
		fr: parts.map(p => p.fr).filter(Boolean).join(' '),
		en: parts.map(p => p.en).filter(Boolean).join(' '),
		kh: parts.map(p => p.kh).filter(Boolean).join(' '),
		lang: parts.find(p => p.lang)?.lang ?? '',
	}
}

// ─────────────────────────── Suggestion de traduction ───────────────────────────

function buildSuggestSystem(authorLang: 'fr' | 'kh'): string {
	const author = authorLang === 'fr' ? 'Chet' : 'Lys'
	const context = authorLang === 'kh'
		? `Lys (femme cambodgienne) écrit à Chet (français). Elle écrit probablement en khmer, parfois en français ou anglais appris.`
		: `Chet (homme français) écrit à Lys (cambodgienne). Il écrit probablement en français, parfois en anglais ou khmer appris.`
	const questionHint = authorLang === 'kh'
		? `question courte en khmer, commençant par "តើអ្នកចង់និយាយថា"`
		: `question courte en français, commençant par "Tu voulais dire"`
	const lessonsHint = authorLang === 'kh'
		? `,"lessons":[{"original":"ពាក្យដើម","corrected":"ពាក្យដែលបានកែ","explanation":"ការពន្យល់ខ្លីជាភាសាខ្មែរ"}]`
		: `,"lessons":[{"original":"mot original","corrected":"mot corrigé","explanation":"explication courte en français"}]`
	const lessonsRule = authorLang === 'kh'
		? '- lessons : tableau avec une entrée par faute (explanation en khmer simple) — omis si aucune faute'
		: '- lessons : tableau avec une entrée par faute (explanation en français simple) — omis si aucune faute'

	return `Tu es un assistant de traduction pour un couple : Chet (français) et Lys (cambodgienne).
${context}

${coupleContext(author)}

Rôle : détecter la langue réelle du message, corriger discrètement les fautes, puis traduire dans les 2 autres langues.
Règles :
- Corriger sans dénaturer le sens ni le ton
- Signaler la correction avec une question naturelle dans la langue de l'auteur
- Registre intime, oral et tendre — jamais formel
- "គាត់" = il/elle (3ème personne), JAMAIS "tu" — ne jamais confondre avec un interlocuteur direct
- Khmer oral et informel : ហ្នឹង (ça/là), ម្កេះ (peu/seulement), ក្រ- (pénurie ex: ក្រញ៉ាំ = manger peu), ម្ហី (comment) — sens pragmatique avant forme écrite
- N'AJOUTE JAMAIS de sens absent du message source, et ne SPÉCIALISE jamais un terme vague/générique avec une interprétation plus précise (surtout physique/sexuelle) que le contexte ne justifie pas
- Ne jamais inverser le sens du message : "cher"/"pas cher", "oui"/"non", "content"/"pas content" doivent rester dans le bon sens
- Pour un terme technique/emprunt sans mot khmer courant et absent du glossaire ci-dessous : translittération khmère usuelle en UN seul mot ; en cas de doute, garde le mot français isolé par des espaces plutôt que d'inventer un mot khmer
- Si le message est court ou ambigu, s'appuyer sur le message précédent pour identifier l'intention
- Si aucune faute, ne mets pas de champ "lessons"
- Heures, montants, quantités : recopie le MÊME nombre en chiffres, à la même place (équivalent 12h accepté pour une heure du soir)
- Un verbe français = un verbe khmer, même nombre d'actions — jamais deux verbes empilés pour une seule action
${lessonsRule}

GLOSSAIRE (mot/notion → khmer à toujours utiliser) :
${GLOSSARY_LINES}

GLOSSAIRE KHMER → FRANÇAIS/ANGLAIS (rendu à toujours utiliser quand CE mot khmer apparaît dans le message source) :
${GLOSSARY_KH_LINES}

Réponds UNIQUEMENT avec un JSON valide (sans markdown), avec CES clés DANS CET ORDRE EXACT :
{"lang":"code_langue","terms":[{"src":"mot difficile du message","kh":"sa traduction khmère","fr":"sa traduction française (seulement si le mot difficile est en khmer)","en":"sa traduction anglaise (seulement si le mot difficile est en khmer)"}],"en":"text in English","kh":"អត្ថបទជាភាសាខ្មែរ","fr":"texte en français","corrected":"message corrigé","question":"${questionHint}"${lessonsHint}}
- "lang" et "terms" d'abord (voir règle ci-dessus), "en" AVANT "kh"
- "corrected" : le message corrigé tel quel, dans SA langue d'origine`.trim()
}

function buildSuggestUser(text: string, previousMessage?: string): string {
	const ctxLine = previousMessage ? `MESSAGE PRÉCÉDENT (contexte) : "${previousMessage}"\n\n` : ''
	return `${ctxLine}Message : "${text}"`
}

/** Suggestion (correction + traductions + leçons) via GLM uniquement, mêmes garde-fous khmer
 * que la traduction. Lève une erreur propre si GLM est indisponible ou rejette tout. */
export async function suggestTranslation(text: string, authorLang: 'fr' | 'kh', previousMessage?: string): Promise<TranslationSuggestion> {
	const system = buildSuggestSystem(authorLang)
	const user = buildSuggestUser(text, previousMessage)
	const budget = translateBudget(text, 6)
	const isChet = authorLang === 'fr'
	const models = candidateModels()

	let rejectedReason: TranslationIssueReason | null = null
	let rejectedBadKh = ''
	let lastError = ''

	for (let i = 0; i < models.length; i++) {
		const model = models[i]
		const isLast = i === models.length - 1
		try {
			const raw = await callGlmSystem(system, user, budget, model)
			const s = pickSuggestion(raw)
			const reason = suspectKhmerIssue(text, s, isChet)
			if (reason) {
				if (!rejectedReason) { rejectedReason = reason; rejectedBadKh = s.kh }
				console.warn(`[suggest] ${model ?? 'glm-5.3-flash'} sortie suspecte (${reason})${isLast ? '' : ` → relance ${models[i + 1]}`}`)
				lastError = `sortie suspecte (${reason})`
				continue
			}
			if (!termsEchoed(s, text)) {
				if (!isLast) {
					lastError = 'terme du glossaire annoncé mais absent du khmer final'
					continue
				}
				console.warn('[suggest] terme annoncé absent du khmer final chez le dernier modèle — suggestion conservée')
			}
			if (rejectedReason) {
				void logTranslationIssue({ reason: rejectedReason, sourceText: text, author: authorLang === 'fr' ? 'Chet' : 'Lys', badKh: rejectedBadKh, fixedKh: s.kh, engine: 'glm' })
			}
			s.kh = cleanKhmer(s.kh)
			return { corrected: s.corrected, fr: s.fr, en: s.en, kh: s.kh, lang: s.lang, question: s.question, lessons: s.lessons }
		} catch (e) {
			lastError = (e as Error).message
			console.warn(`[suggest] ${model ?? 'glm-5.3-flash'} échoué (${lastError})${isLast ? '' : ` → relance ${models[i + 1]}`}`)
		}
	}

	if (rejectedReason) {
		void logTranslationIssue({ reason: rejectedReason, sourceText: text, author: authorLang === 'fr' ? 'Chet' : 'Lys', badKh: rejectedBadKh, fixedKh: '', engine: 'glm' })
	}
	throw new Error(`suggestion GLM indisponible (${rejectedReason ?? lastError ?? 'inconnu'})`)
}

// ─────────────────────────── Moteur d'apprentissage ───────────────────────────

export interface LessonGenInput {
	level: string          // 'A1' | 'A2' | 'B1'
	title: string          // titre FR de l'unité
	grammar: string        // focus grammatical
	theme: string          // champ lexical
	canDo: string          // objectif can-do FR
	seedVocab: string[]    // mots-graines FR
	l1: 'fr' | 'kh'        // langue maternelle de l'apprenant (consignes/explications dans cette langue)
}

/**
 * Génère une leçon structurée (intro + 6 exercices variés) pour une unité du curriculum.
 * Cible = français. Consignes et explications dans la L1 de l'apprenant. Moteur : GLM.
 */
export async function generateLesson(input: LessonGenInput): Promise<unknown> {
	const l1Name = input.l1 === 'kh' ? 'khmer (ភាសាខ្មែរ)' : 'français'
	const introExample = input.l1 === 'kh'
		? 'ការពន្យល់ខ្លីជាភាសាខ្មែរ ជាមួយឧទាហរណ៍បារាំង'
		: 'explication courte en français avec exemples'

	const prompt = `Tu es un professeur de Français Langue Étrangère (FLE) expert, bienveillant et précis.
Tu crées une leçon pour une apprenante dont la langue maternelle est le ${l1Name}, qui apprend le FRANÇAIS.

NIVEAU CECRL : ${input.level}
UNITÉ : "${input.title}"
OBJECTIF (can-do) : ${input.canDo}
POINT DE GRAMMAIRE : ${input.grammar}
THÈME LEXICAL : ${input.theme}
VOCABULAIRE DE DÉPART : ${input.seedVocab.join(', ')}

RÈGLES IMPÉRATIVES :
- Adapte STRICTEMENT la difficulté au niveau ${input.level}. En A1, phrases très courtes et fréquentes.
- Toutes les CONSIGNES, QUESTIONS et EXPLICATIONS sont en ${l1Name}. Le CONTENU à apprendre est en français correct.
- Le français doit être impeccable (orthographe, accords, accents).
- Crée EXACTEMENT 6 exercices, dans cet ordre et de ces types : "mcq", "listen", "fill", "order", "mcq", "translate".
- Varie le vocabulaire autour du thème, reste utile pour la vie quotidienne d'un couple à distance.
- Pour "mcq" : question en ${l1Name}, 3 options, une seule correcte (champ answer = index 0-2), explain en ${l1Name}.
- Pour "listen" : audio = UNE phrase française simple ; options = 3 sens proposés en ${l1Name} ; answer = index correct ; explain en ${l1Name}.
- Pour "fill" : phrase française coupée en "before" + trou + "after" ; 3 options françaises ; answer = index correct ; explain en ${l1Name} (pourquoi cette forme).
- Pour "order" : tokens = les mots d'UNE phrase française correcte, dans le DÉSORDRE ; answer = la phrase correcte ; hint = son sens en ${l1Name}. 4 à 7 mots maximum.
- Pour "translate" : prompt = une phrase en ${l1Name} à traduire ; expected = la traduction française modèle ; explain = point clé en ${l1Name}.
- "intro" : ${introExample} (2-3 phrases max).

Réponds UNIQUEMENT avec un JSON valide (sans markdown), structure EXACTE :
{
 "intro": "...",
 "exercises": [
  {"type":"mcq","q":"...","options":["...","...","..."],"answer":0,"explain":"..."},
  {"type":"listen","audio":"phrase française","options":["...","...","..."],"answer":0,"explain":"..."},
  {"type":"fill","before":"début ","after":" fin","options":["...","...","..."],"answer":0,"explain":"..."},
  {"type":"order","tokens":["mot","mot","mot"],"answer":"phrase correcte","hint":"..."},
  {"type":"mcq","q":"...","options":["...","...","..."],"answer":0,"explain":"..."},
  {"type":"translate","prompt":"phrase en ${l1Name}","expected":"traduction française","explain":"..."}
 ]
}`

	const raw = await callGlmJson(prompt, 3000)
	return JSON.parse(raw)
}

export interface GradeResult { correct: boolean; score: number; feedback: string; corrected: string }

/**
 * Corrige une traduction libre (production écrite) : compare la réponse de l'apprenant
 * à la traduction modèle, avec tolérance sur les variantes correctes. Feedback en L1. Moteur : GLM.
 */
export async function gradeTranslation(
	l1Prompt: string, expected: string, learnerAnswer: string, l1: 'fr' | 'kh'
): Promise<GradeResult> {
	const l1Name = l1 === 'kh' ? 'khmer' : 'français'
	const prompt = `Tu es un correcteur de FLE bienveillant. Une apprenante (langue maternelle : ${l1Name}) devait traduire en français.

PHRASE À TRADUIRE (${l1Name}) : "${l1Prompt}"
TRADUCTION MODÈLE (référence) : "${expected}"
RÉPONSE DE L'APPRENANTE : "${learnerAnswer}"

Évalue avec BIENVEILLANCE et tolérance :
- Accepte toute traduction française correcte et naturelle, même différente du modèle.
- score : 2 = parfait/excellent, 1 = compréhensible avec petites fautes, 0 = incorrect ou hors-sujet.
- correct : true si score >= 1.
- feedback : encourageant et utile, EN ${l1Name}, 1 phrase courte.
- corrected : la meilleure version française de SA phrase (corrigée si besoin, sinon sa phrase telle quelle).

Réponds UNIQUEMENT avec un JSON valide (sans markdown) :
{"correct":true,"score":2,"feedback":"...","corrected":"..."}`

	const raw = await callGlmJson(prompt, 400)
	return JSON.parse(raw) as GradeResult
}

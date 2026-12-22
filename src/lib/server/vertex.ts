import { createSign } from 'crypto'
import { env } from '$env/dynamic/private'
import { glmEnabled, chatGo, goFallbackModel, GLM_ADAPT } from './glm'
import { logTranslationIssue } from './translation-issues'
import {
	type Translations, type TranslateTerm, type LessonItem, type GeminiSuggestion,
	MAX_OUTPUT_CEILING, translateBudget, splitIntoChunks,
	containsForeignScript, containsGluedLatin, cleanKhmer, detectIsChet,
	pickTranslation, pickSuggestion, termsEchoed, GLOSSARY_LINES, GLOSSARY_KH_LINES,
	glossaryEchoed, numbersPreserved, tendernessAdded, pronounSwapped, suspectKhmerIssue, structuralKhmerIssue,
	type TranslationIssueReason,
	buildTranslateSystem, buildTranslateUser, coupleContext,
} from './khmer-guards'

// Type déplacé dans khmer-guards.ts (02/12/2026) : chaîne de décision partagée prod/éval/journal.

export type { Translations, GeminiSuggestion, LessonItem, TranslateTerm }

function parseServiceAccountJson(raw: string): Record<string, string> {
  // gcloud --env-vars-file YAML uses single-quoted strings where \n is literal backslash+n.
  // Strip \n sequences outside of JSON string values (structural whitespace from pretty-printing).
  let fixed = '', inString = false, i = 0
  while (i < raw.length) {
    if (inString && raw[i] === '\\') { fixed += raw[i++]; if (i < raw.length) fixed += raw[i++]; continue }
    if (raw[i] === '"') inString = !inString
    if (!inString && raw[i] === '\\' && raw[i + 1] === 'n') { i += 2; continue }
    fixed += raw[i++]
  }
  const creds = JSON.parse(fixed)
  creds.private_key = (creds.private_key as string).replace(/\\n/g, '\n').trim() + '\n'
  creds.client_email = (creds.client_email as string).trim()
  return creds
}

export async function getAccessToken(): Promise<string> {
  const raw = env.GCS_SERVICE_ACCOUNT_JSON!.trim()
  const creds = parseServiceAccountJson(raw)

  const now = Math.floor(Date.now() / 1000)
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({
    iss: creds.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })).toString('base64url')

  const unsigned = `${header}.${payload}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(creds.private_key, 'base64url')
  const jwt = `${unsigned}.${signature}`

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  })
  const data = await res.json() as { access_token: string }
  return data.access_token
}

// gemini-2.5-flash-lite : pas cher ($0.10/$0.40) ET fiable sur le khmer (pronoms bang/oun testés 20/20
// avec contexte biaisant). gemini-3.5-flash-lite, lui, ratait les pronoms et glissait vers le thaï → écarté.
const GEMINI_MODELS = ['gemini-2.5-flash-lite', 'gemini-2.5-flash'] as const

function geminiEndpoint(project: string, model: string, location: string): string {
  if (model.startsWith('gemini-3')) {
    return `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/${model}:generateContent`
  }
  return `https://${location}-aiplatform.googleapis.com/v1/projects/${project}/locations/${location}/publishers/google/models/${model}:generateContent`
}

async function geminiRequest(systemInstruction: string, parts: object[], maxTokens = 300, models: readonly string[] = GEMINI_MODELS): Promise<string> {
  // Caching implicite Gemini (doc Vertex « context-cache-overview ») : actif par défaut sur les
  // 2.5, remise 90 % sur les tokens d'entrée servis depuis le cache, plancher 2 048 tokens (le
  // prompt système de traduction en fait ~3-4 k → éligible). Le hit exige un PRÉFIXE
  // byte-identique d'un appel à l'autre : d'où la structure ci-dessous, déjà optimale — tout le
  // contenu stable (contexte couple, règles, glossaires, schéma) vit dans `systemInstruction`
  // (sérialisé en tête), la partie variable (message, contexte conversation) dans le user, en
  // fin. Rien de variable (horodatage, id…) ne doit JAMAIS entrer dans systemInstruction — les
  // garde-fous de structure sont testés dans khmer-guards.test.ts (« caching du prompt système »).
  // Les tokens réellement servis depuis le cache ressortent dans
  // usageMetadata.cachedContentTokenCount, mesuré dans scripts/eval-baseline.mjs.
  const token = await getAccessToken()
  const project = env.VERTEX_PROJECT_ID ?? 'cykt-399216'
  const location = env.VERTEX_LOCATION ?? 'us-central1'

  let lastError: Error | null = null
  for (const model of models) {
    let budget = Math.min(MAX_OUTPUT_CEILING, maxTokens)
    // Relance le même modèle avec un budget élargi si la sortie est coupée (MAX_TOKENS).
    while (true) {
      const res = await fetch(geminiEndpoint(project, model, location), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.2, maxOutputTokens: budget, thinkingConfig: { thinkingBudget: 0 } },
        }),
      })
      const data = await res.json() as any
      if (!res.ok) {
        console.warn(`[vertex] ${model} failed (${res.status}): ${data?.error?.message ?? 'unknown'}`)
        lastError = new Error(`Gemini ${res.status}: ${data?.error?.message ?? 'unknown'}`)
        break // modèle suivant
      }
      const cand = data?.candidates?.[0]
      if (cand?.finishReason === 'MAX_TOKENS' && budget < MAX_OUTPUT_CEILING) {
        const bumped = Math.min(MAX_OUTPUT_CEILING, Math.max(budget * 2, 2048))
        console.warn(`[vertex] ${model} sortie tronquée (budget ${budget}) → relance à ${bumped}`)
        budget = bumped
        continue
      }
      const raw: string = cand?.content?.parts?.[0]?.text ?? '{}'
      return raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
    }
  }
  throw lastError ?? new Error('All Gemini models failed')
}

async function callGemini(prompt: string, maxTokens = 300, models: readonly string[] = GEMINI_MODELS): Promise<string> {
	// Moteur principal : GLM-5.3-flash via OpenCode Go (même qualité de khmer, ~1/10 du prix).
	// filet de sécurité : tout échec GLM (quota Go saturé, indispo…) retombe sur Gemini sans
	// aucun impact utilisateur — d'où le try/catch ignoré ici.
	// Utilisé par les leçons/grading (prompt unique, pas de split system/user — voir
	// callGeminiSystem ci-dessous pour la traduction, qui en a besoin).
	if (glmEnabled()) {
		const sys = `Tu réponds UNIQUEMENT avec un JSON valide (sans markdown).${GLM_ADAPT}`
		try {
			return await chatGo(sys, prompt, maxTokens)
		} catch (e) {
			console.warn(`[engine] GLM KO (${(e as Error).message})`)
		}
		const fb = goFallbackModel()
		if (fb) {
			try {
				return await chatGo(sys, prompt, maxTokens, fb)
			} catch (e) {
				console.warn(`[engine] ${fb} KO → bascule Gemini (${(e as Error).message})`)
			}
		}
	}
	return geminiRequest('', [{ text: prompt }], maxTokens, models)
}

/**
 * Variante system/user de callGemini, pour la traduction (voir buildTranslateSystem) :
 * l'invariant (contexte couple, règles, glossaire, schéma JSON) vit dans `system`, ce qui le
 * rend cacheable côté GLM (x-opencode-session) et évite de le reformuler différemment à chaque
 * appel. Retourne aussi le moteur réellement utilisé (pour journaliser les incidents sans deviner).
 */
async function callGeminiSystem(
	system: string, user: string, maxTokens = 300, models: readonly string[] = GEMINI_MODELS
): Promise<{ text: string; engine: 'glm' | 'gemini'; viaFallback?: boolean }> {
	if (glmEnabled()) {
		try {
			return { text: await chatGo(`${system}\n\n${GLM_ADAPT}`, user, maxTokens), engine: 'glm' }
		} catch (e) {
			console.warn(`[engine] GLM KO (${(e as Error).message})`)
		}
		// Secours dans l'abonnement Go (déjà payé) avant Gemini (payant à l'usage).
		const fb = goFallbackModel()
		if (fb) {
			try {
				return { text: await chatGo(`${system}\n\n${GLM_ADAPT}`, user, maxTokens, fb), engine: 'glm', viaFallback: true }
			} catch (e) {
				console.warn(`[engine] ${fb} KO → bascule Gemini (${(e as Error).message})`)
			}
		}
	}
	return { text: await geminiRequest(system, [{ text: user }], maxTokens, models), engine: 'gemini' }
}


// Choix issus de scripts/bench-gemini-models.mjs (24/09/2026, 24 cas × 3 essais, prompt de prod) :
// 3.6-flash et 3.5-flash à 100 % (pronoms bang/oun avec contexte biaisant compris). 2.5-flash à 97 %
// (une vraie erreur de pronom sous biais "beauté") et retiré le 31/03/2027. 3.7/3.8-flash écartés
// pour l'instant : pas meilleurs que 3.6, et réponses coupées en plein JSON avec finishReason STOP
// (8 à 12 % sur 3.8, pics à 93 s) — à re-tester avec le banc avant tout passage.

// Secours de l'escalade (sortie khmère corrompue) : 3.5-flash d'abord, pour escalader vers un
// modèle DIFFÉRENT de COUPLE_MODELS[0] quand GLM est tombé et que 3.6 a produit la sortie fautive.
const STRONG_MODELS = ['gemini-3.5-flash', 'gemini-3.6-flash'] as const

// Traductions DU COUPLE (chat/suggest/transcribe) : 3.6-flash, le plus rapide du banc (~1,3 s).
// Les leçons/grading restent sur GEMINI_MODELS (lite, pas cher, non sensible au registre intime).
const COUPLE_MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash'] as const

async function attemptTranslate(
  system: string, user: string, sourceText: string, budget: number, models: readonly string[], forceGemini: boolean,
  enforceTerms = true
): Promise<{ t: Translations & { terms: TranslateTerm[] }; engine: 'glm' | 'gemini'; viaFallback?: boolean }> {
  const { text: raw, engine, viaFallback } = forceGemini
    ? { text: await geminiRequest(system, [{ text: user }], budget, models), engine: 'gemini' as const, viaFallback: false }
    : await callGeminiSystem(system, user, budget, models)
  const t = pickTranslation(raw)
  // `termsEchoed` est un détecteur HEURISTIQUE (le modèle écrit un terme autrement qu'il ne l'a
  // annoncé) : il déclenche l'escalade du moteur léger, mais ne doit JAMAIS rejeter le modèle
  // fort — sinon plus aucune traduction (bug du 01/10/2026 : message laissé en français).
  if (!termsEchoed(t, sourceText)) {
    if (enforceTerms) throw new Error('terme du glossaire annoncé mais absent du khmer final')
    console.warn('[translate] terme annoncé absent du khmer final chez Gemini fort — traduction conservée')
  }
  return { t, engine, viaFallback }
}

// Chemin unique de traduction avec escalade : tentative légère (GLM/2.5-flash-lite) → si
// corruption détectée (script étranger/latin collé) OU échec technique/de forme, escalade DIRECTE
// vers Gemini fort EN BYPASSANT GLM (jamais un simple retry du même moteur, qui reproduirait la
// même erreur — bug découvert le 22/09 sur "boutons"→latin collé). Si l'escalade échoue aussi,
// l'appelant (geminiTranslateAll / translateInChunks) décide de la suite plutôt que de renvoyer
// silencieusement le texte source comme si c'était du khmer (ancien bug : aucune trace en cas
// d'échec total, l'utilisatrice recevait du français affiché comme "khmer").
async function translateWithEscalation(
  text: string, author: string | undefined, previousMessage: string | undefined, budgetFactor = 4,
  buildUser?: (text: string) => string
): Promise<Translations> {
  const system = buildTranslateSystem(author)
  const user = buildUser ? buildUser(text) : buildTranslateUser(text, previousMessage)
  const budget = translateBudget(text, budgetFactor)
  const isChet = detectIsChet(author)

  // Contrôles déterministes de la sortie khmère (null = rien de suspect) — chaîne UNIQUE
  // suspectKhmerIssue (khmer-guards.ts), partagée avec geminiSuggest et l'éval : les garde-fous
  // renforcés du 02/12/2026 (ratio khmer, sortie trop courte, répétitions, fr==en) y vivent aussi.
  // glossaryEchoed/numbersPreserved lisent la SOURCE directement — trouvés le 24/09/2026 après un
  // bug où le khmer inventait un mot pour "ma chérie" (fr/en toujours corrects dans la même
  // génération) sans que le modèle n'annonce jamais de terme difficile pour ça dans `terms[]` :
  // termsEchoed seul ne pouvait rien détecter.
  const suspect = (t: Translations): TranslationIssueReason | null => suspectKhmerIssue(text, t, isChet)

  let light: { t: Translations & { terms: TranslateTerm[] }; engine: 'glm' | 'gemini'; viaFallback?: boolean } | null = null
  let lightEngine: 'glm' | 'gemini' = 'gemini'
  try {
    light = await attemptTranslate(system, user, text, budget, COUPLE_MODELS, false)
    lightEngine = light.engine
  } catch (e) {
    console.warn(`[translate] moteur léger échoué (${(e as Error).message}) → escalade Gemini fort`)
  }

  let badKh = ''
  let reason: TranslationIssueReason | null = null
  const lightWasDefaultGo = light?.engine === 'glm' && !light.viaFallback
  if (light) {
    reason = suspect(light.t)
    if (reason) { badKh = light.t.kh; light = null }
  }
  if (light) return { fr: light.t.fr, en: light.t.en, kh: cleanKhmer(light.t.kh), lang: light.t.lang }

  // GLM vient d'être rejeté par un garde-fou : avant d'appeler Gemini (payant à l'usage), on
  // demande à un 2e modèle de l'abonnement Go (déjà payé), avec les MÊMES contrôles. Inutile si
  // c'est déjà lui qui a répondu (viaFallback).
  const fb = goFallbackModel()
  if (reason && fb && lightWasDefaultGo) {
    try {
      const t2 = pickTranslation(await chatGo(`${system}\n\n${GLM_ADAPT}`, user, budget, fb))
      if (termsEchoed(t2, text) && !suspect(t2)) {
        void logTranslationIssue({ reason, sourceText: text, author, badKh, fixedKh: t2.kh, engine: lightEngine })
        return { fr: t2.fr, en: t2.en, kh: cleanKhmer(t2.kh), lang: t2.lang }
      }
    } catch (e) {
      console.warn(`[translate] secours ${fb} échoué (${(e as Error).message}) → escalade Gemini fort`)
    }
  }

  const strong = await attemptTranslate(system, user, text, budget, STRONG_MODELS, true, false) // throw si échec total → géré par l'appelant
  // La sortie de l'escalade forte n'était JAMAIS revérifiée : le 22/12/2026 Gemini fort a renvoyé
  // un khmer contenant un mot arabe (« حلم ») après un rejet du moteur léger, livré tel quel. Une
  // corruption structurelle certaine ne sort jamais d'ici : on journalise l'incident et on lève
  // pour que geminiTranslateAll retente en morceaux puis retombe sur le texte source propre.
  const strongIssue = structuralKhmerIssue(text, strong.t)
  if (strongIssue) {
    void logTranslationIssue({ reason: strongIssue, sourceText: text, author, badKh: strong.t.kh, fixedKh: '', engine: 'gemini' })
    throw new Error(`sortie forte encore corrompue (${strongIssue})`)
  }
  if (reason) void logTranslationIssue({ reason, sourceText: text, author, badKh, fixedKh: strong.t.kh, engine: lightEngine })
  return { fr: strong.t.fr, en: strong.t.en, kh: cleanKhmer(strong.t.kh), lang: strong.t.lang }
}

export async function geminiTranslateAll(
  text: string, author?: string, previousMessage?: string, buildUser?: (text: string) => string
): Promise<Translations> {
  try {
    return await translateWithEscalation(text, author, previousMessage, 4, buildUser)
  } catch (e) {
    // Échec même après escalade Gemini fort (le plus souvent : message très long → JSON tronqué
    // des deux côtés). On découpe en phrases, on traduit chaque morceau, et on recolle.
    console.warn(`[translate] échec même après escalade Gemini fort (${(e as Error).message}) — découpage en morceaux`)
    return translateInChunks(text, author, previousMessage, buildUser)
  }
}

async function translateInChunks(text: string, author?: string, previousMessage?: string, buildUser?: (text: string) => string): Promise<Translations> {
  const chunks = splitIntoChunks(text, 700)
  const parts: Translations[] = []
  let ctx = previousMessage
  for (const chunk of chunks) {
    try {
      const t = await translateWithEscalation(chunk, author, ctx, 4, buildUser)
      parts.push(t)
      ctx = `${ctx ? ctx + '\n' : ''}${author ?? '?'}: ${chunk}` // enchaîne le contexte pour la cohérence
    } catch (e) {
      // Dernier recours réel (message très long ET escalade Gemini fort a échoué sur ce
      // morceau) : on garde le texte source plutôt que de perdre le message, mais on le
      // journalise désormais — avant, ce cas ne laissait AUCUNE trace (bug du 22/09).
      console.warn(`[translate] morceau échoué même après escalade (${(e as Error).message}) — texte source conservé pour ce bout`)
      void logTranslationIssue({ reason: 'parse_failure', sourceText: chunk, author, badKh: '(aucune sortie exploitable)', fixedKh: chunk, engine: 'gemini' })
      parts.push({ fr: chunk, en: chunk, kh: chunk, lang: '' })
    }
  }
  return {
    fr: parts.map(p => p.fr).filter(Boolean).join(' '),
    en: parts.map(p => p.en).filter(Boolean).join(' '),
    kh: parts.map(p => p.kh).filter(Boolean).join(' '),
    lang: parts.find(p => p.lang)?.lang ?? '',
  }
}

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

export async function geminiSuggest(text: string, authorLang: 'fr' | 'kh', previousMessage?: string): Promise<GeminiSuggestion> {
  const author = authorLang === 'fr' ? 'Chet' : 'Lys'
  const system = buildSuggestSystem(authorLang)
  const user = buildSuggestUser(text, previousMessage)
  const budget = translateBudget(text, 6)

  async function attempt(models: readonly string[], forceGemini: boolean, enforceTerms = true): Promise<{ s: GeminiSuggestion & { terms: TranslateTerm[] }; engine: 'glm' | 'gemini' }> {
    let raw: string
    let engine: 'glm' | 'gemini' = 'gemini'
    if (forceGemini) {
      raw = await geminiRequest(system, [{ text: user }], budget, models)
    } else {
      const r = await callGeminiSystem(system, user, budget, models)
      raw = r.text
      engine = r.engine
    }
    const s = pickSuggestion(raw)
    if (enforceTerms && !termsEchoed(s, text)) throw new Error('terme du glossaire annoncé mais absent du khmer final')
    return { s, engine }
  }

  const isChet = authorLang === 'fr'
  let s: GeminiSuggestion & { terms: TranslateTerm[] }
  let badKh = ''
  let badEngine: 'glm' | 'gemini' = 'gemini'
  let reason: TranslationIssueReason | null = null
  try {
    const first = await attempt(COUPLE_MODELS, false)
    s = first.s
    badEngine = first.engine
    // Même chaîne UNIQUE que translateWithEscalation (khmer-guards.ts) : garde-fous renforcés
    // du 02/12/2026 inclus (ratio khmer, sortie trop courte, répétitions, fr==en).
    reason = suspectKhmerIssue(text, s, isChet)
    if (reason) { badKh = s.kh; throw new Error('khmer suspect (script étranger, latin collé, ou glossaire/nombre non respecté)') }
  } catch (e) {
    console.warn(`[suggest] moteur léger échoué ou suspect (${(e as Error).message}) → escalade Gemini fort (bypass GLM)`)
    const strong = await attempt(STRONG_MODELS, true, false)
    // Même règle que translateWithEscalation : la sortie forte n'est jamais livrée si elle porte
    // encore une corruption structurelle (cas réel du 22/12 : « حلم » arabe dans le khmer).
    const strongIssue = structuralKhmerIssue(text, strong.s)
    if (strongIssue) {
      void logTranslationIssue({ reason: strongIssue, sourceText: text, author, badKh: strong.s.kh, fixedKh: '', engine: 'gemini' })
      throw new Error(`sortie forte encore corrompue (${strongIssue})`)
    }
    s = strong.s
    if (reason) void logTranslationIssue({ reason, sourceText: text, author, badKh, fixedKh: s.kh, engine: badEngine })
  }
  s.kh = cleanKhmer(s.kh)
  return { corrected: s.corrected, fr: s.fr, en: s.en, kh: s.kh, lang: s.lang, question: s.question, lessons: s.lessons }
}

export async function geminiTts(text: string, lang: 'fr' | 'kh'): Promise<string> {
  const token = await getAccessToken()
  const project = env.VERTEX_PROJECT_ID ?? 'cykt-399216'
  const location = env.VERTEX_LOCATION ?? 'us-central1'
  // GA depuis la préversion "gemini-2.5-flash-preview-tts", retirée du catalogue Vertex (constaté
  // le 24/09/2026 : répondait encore en us-central1 mais plus listée, coupure possible sans préavis).
  const model = 'gemini-2.5-flash-tts'
  const endpoint = `https://${location}-aiplatform.googleapis.com/v1/projects/${project}/locations/${location}/publishers/google/models/${model}:generateContent`

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: `Say this in ${lang === 'kh' ? 'Khmer' : 'French'}: ${text}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: lang === 'kh' ? 'Kore' : 'Zephyr' } } },
      },
    }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as any
    throw new Error(`TTS ${res.status}: ${err?.error?.message ?? 'unknown'}`)
  }
  const data = await res.json() as any
  const base64 = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data
  if (!base64) throw new Error('No audio data returned')
  return base64 as string
}

export interface TranscriptionResult { text: string; fr: string; en: string; kh: string }

export async function geminiTranscribeAndTranslate(audioBase64: string, mimeType: string, author?: string, previousMessage?: string): Promise<TranscriptionResult> {
  const ctxLine = previousMessage ? `\nMESSAGE PRÉCÉDENT (contexte) : "${previousMessage}"` : ''
  const prompt = `Transcris EXACTEMENT ce qui est dit dans ce message vocal, mot pour mot, sans rien ajouter ni inventer.
Détecte la langue (français, anglais ou khmer).
Traduis ensuite dans les 2 autres langues (traduction courte et fidèle au message d'origine).

${coupleContext(author)}${ctxLine}

Règles de traduction :
- "គាត់" = il/elle (3ème personne), JAMAIS "tu"
- Khmer oral/informel : ហ្នឹង (ça/là), ម្កេះ (peu/seulement), ក្រ- (pénurie) — sens pragmatique avant forme écrite
- N'ajoute jamais de sens absent de l'audio, et ne spécialise jamais un terme vague avec une interprétation plus précise (surtout physique/sexuelle) non justifiée
- Glossaire : ${GLOSSARY_LINES.replace(/\n/g, ' ; ').replace(/- /g, '')}
- Si le message est court ou ambigu, s'appuyer sur le message précédent pour identifier le sujet
- Anglais simple (Lys apprend — éviter les expressions idiomatiques)

Réponds UNIQUEMENT avec un JSON valide (sans markdown) :
{"text":"transcription exacte","fr":"texte en français","en":"text in English","kh":"អត្ថបទជាភាសាខ្មែរ"}`

  // Longueur du vocal inconnue à l'avance → budget large ; l'auto-retry MAX_TOKENS couvre les longs
  const parts = [{ inlineData: { mimeType, data: audioBase64 } }, { text: prompt }]
  const corruption = (r: TranscriptionResult): TranslationIssueReason | null =>
    containsForeignScript(r.kh) || containsForeignScript(r.text) ? 'foreign_script'
      : containsGluedLatin(r.kh) ? 'glued_latin' : null
  let r = JSON.parse(await geminiRequest('', parts, 2048, COUPLE_MODELS)) as TranscriptionResult // 3.6-flash (khmer le plus naturel)
  if (corruption(r)) {
    const retry = JSON.parse(await geminiRequest('', parts, 2048, STRONG_MODELS)) as TranscriptionResult
    const retryIssue = corruption(retry)
    if (retryIssue) {
      // Jamais de khmer corrompu renvoyé au chat : le POST /api/chat/messages re-traduira si kh est
      // vide, mais ici on refuse franchement (même politique que translateWithEscalation).
      void logTranslationIssue({ reason: retryIssue, sourceText: r.text, author, badKh: retry.kh, fixedKh: '', engine: 'gemini' })
      throw new Error(`transcription encore corrompue après escalade (${retryIssue})`)
    }
    r = retry
  }
  r.kh = cleanKhmer(r.kh)
  if (/[ក-៿]/.test(r.text)) r.text = cleanKhmer(r.text) // nettoie seulement si le texte transcrit est khmer
  return r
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
 * Cible = français. Consignes et explications dans la L1 de l'apprenant.
 */
export async function geminiGenerateLesson(input: LessonGenInput): Promise<unknown> {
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

  const raw = await callGemini(prompt, 3000)
  return JSON.parse(raw)
}

export interface GradeResult { correct: boolean; score: number; feedback: string; corrected: string }

/**
 * Corrige une traduction libre (production écrite) : compare la réponse de l'apprenant
 * à la traduction modèle, avec tolérance sur les variantes correctes. Feedback en L1.
 */
export async function geminiGradeTranslation(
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

  const raw = await callGemini(prompt, 400)
  return JSON.parse(raw) as GradeResult
}

// Fonctions PURES du pipeline de traduction (validation de forme, détection de corruption,
// nettoyage) — extraites de l'ancien vertex.ts le 22/09/2026 pour être testables avec Vitest sans dépendre
// de `$env/dynamic/private` (module virtuel SvelteKit, indisponible hors du pipeline Vite/Kit).
// Zéro appel réseau ici, zéro accès à `env` : tout est testable en donnant juste des chaînes.

export interface Translations { fr: string; en: string; kh: string; lang?: string }
// fr/en optionnels : utilisés uniquement pour un terme dont la SOURCE est en khmer (glossaire
// GLOSSARY_KH_LINES) — le modèle s'engage alors aussi sur le rendu fr/en avant de rédiger.
export interface TranslateTerm { src: string; kh: string; fr?: string; en?: string }
export interface LessonItem { original: string; corrected: string; explanation: string }
export interface TranslationSuggestion {
	corrected: string; fr: string; en: string; kh: string; lang: string; question: string; lessons?: LessonItem[]
}

export const MAX_OUTPUT_CEILING = 8192

// Budget de sortie proportionnel à l'entrée : une traduction en 3 langues (dont le khmer,
// gourmand en tokens) fait ~1 token de sortie par caractère d'entrée ; on prend large.
export function translateBudget(text: string, factor = 4): number {
	return Math.min(MAX_OUTPUT_CEILING, Math.max(1024, Math.ceil(text.length * factor)))
}

// Découpe un texte long aux frontières de phrase (fr/en/kh), morceaux <= maxLen.
export function splitIntoChunks(text: string, maxLen: number): string[] {
	if (text.length <= maxLen) return [text]
	const sentences = text.match(/[^.!?…។\n]+[.!?…។\n]*/g) ?? [text]
	const chunks: string[] = []
	let cur = ''
	for (const s of sentences) {
		if (cur && cur.length + s.length > maxLen) { chunks.push(cur); cur = '' }
		if (s.length > maxLen) {
			if (cur) { chunks.push(cur); cur = '' }
			for (let i = 0; i < s.length; i += maxLen) chunks.push(s.slice(i, i + maxLen))
		} else {
			cur += s
		}
	}
	if (cur) chunks.push(cur)
	return chunks
}

// Le khmer et le thaï se ressemblent : les petits modèles glissent parfois vers le thaï.
// Scripts qui n'ont RIEN à faire dans un texte khmer et déclenchent un re-roll sur le modèle fort.
// Couvre : thaï/lao, indien (devanagari/bengali/tamoul), chinois+japonais (CJK+kana), coréen
// (hangul), cyrillique, hébreu, et TOUTES les plages arabes (arabe de base U+0600–06FF, syriaque
// U+0700–074F, arabe supplémentaire U+0750–077F, thaana U+0780–07BF, nko/samaritain/mandaïque,
// arabe étendu-B U+0870–089F, arabe étendu-A U+08A0–08FF, formes de présentation A/B
// U+FB50–FDFF et U+FE70–FEFF). Incident réel du 22/12/2026 : un « حلم » (U+062D U+0644 U+0645)
// est passé dans le khmer de la sortie forte Gemini, et une plage non couverte (0750/08A0/FB50/
// FE70) aurait échappé au garde-fou même sur le moteur léger. Le khmer (U+1780–17FF), le latin,
// les chiffres, la ponctuation et les emoji restent autorisés.
export const FOREIGN_SCRIPT =
	/[\u0E00-\u0EFF\u0900-\u097F\u0980-\u09FF\u0B80-\u0BFF\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF\u1100-\u11FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u0780-\u07BF\u07C0-\u07FF\u0800-\u083F\u0840-\u085F\u0860-\u086F\u0870-\u089F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/
export function containsForeignScript(s?: string): boolean {
	return FOREIGN_SCRIPT.test(s ?? '')
}

// Expurge les scripts étrangers d'un texte destiné au journal translation-issues : un run de
// caractères étrangers devient un marqueur lisible, le reste (khmer, français, contexte) reste
// intact pour la revue du lexique. Jamais de caractère arabe/thaï/etc. dans le journal.
export function maskForeignScript(s?: string): string {
	return (s ?? '').replace(new RegExp(`${FOREIGN_SCRIPT.source}+`, 'g'), '[script étranger]')
}

// Corruption détectée le 22/09/2026 sur "boutons" → "បុortonexus" : du latin collé
// SANS espace à du khmer (signature d'un mot halluciné/tronqué en cours de génération).
// Un vrai nom propre latin dans une phrase khmère est toujours séparé par une espace
// ("iPhone", "WhatsApp") — cette adjacence directe khmer↔latin n'arrive jamais en usage normal.
export const GLUED_LATIN = /[ក-៿][A-Za-z]{2,}|[A-Za-z]{2,}[ក-៿]/
export function containsGluedLatin(s?: string): boolean {
	return GLUED_LATIN.test(s ?? '')
}

// ── Garde-fous renforcés (item 61, chantier 4 — 02/12/2026) : familles de corruption qui ont déjà
// atteint le rendu par le passé et que script-étranger/latin-collé ne couvrent pas. Chaque seuil est
// calibré sur les 118 sorties stockées de evals/baseline-2026-12-02.json (aucun drapeau sur les
// sorties valides, marges mesurées en commentaire) — jamais une règle « au cas où ». ──

// Ratio du bloc khmer U+1780–17FF (chiffres khmers U+17E0–17E9 inclus) : une sortie « kh » doit être
// majoritairement en écriture khmère. Un texte quasi entièrement latin (modèle resté en fr/en, ou
// corruption étendue type « បុortonexus » sur toute la chaîne) ressort en dessous de 30 %. Plancher
// mesuré sur les sorties VALIDES de la baseline : 71 % (noms propres latins translittérés autour) —
// la marge est large. Les micro-sorties (< 12 caractères) ne sont pas jugées : un nom propre latin
// seul y domine mécaniquement (« iPhone 15 »), et la forme (champ vide) ou GLUED_LATIN les couvre.
const KH_BLOCK = /[\u1780-\u17FF]/
export function khmerRatio(kh?: string): number | null {
	const s = (kh ?? '').trim()
	if (s.length < 12) return null
	const chars = [...s]
	return chars.filter(c => KH_BLOCK.test(c)).length / chars.length
}
export function khmerRatioTooLow(kh?: string): boolean {
	const r = khmerRatio(kh)
	return r !== null && r < 0.30
}

// Longueur anormale : une sortie khmère < 40 % de la longueur de l'entrée fr/en signale une
// génération tronquée en cours de route (le khmer rend tout le sens avec ~la même taille de
// chaîne, voire plus — khmer sans espaces entre syllabes). Floor mesuré sur la baseline : 45 %
// (« Je suis tellement fatigué ce soir » → « បងហត់ណាស់យប់នេះ ») — le seuil 40 % laisse 5 pts.
// Pas de jugement pour une source khmère (kh = correction du khmer, longueur ~1:1) ni sur les
// micro-sorties (< 6 caractères : réponses d'un mot, déjà rejetées par la validation de forme).
export function khmerTooShort(sourceText: string, kh?: string): boolean {
	if (!sourceText || KH_BLOCK.test(sourceText)) return false
	const s = (kh ?? '').trim()
	if (s.length < 6) return false
	return s.length < 0.4 * sourceText.length
}

// Boucles de répétition — signature d'une génération qui tourne en rond (hallucination) :
//  - un token répété 4 fois DE SUITE (2-3 fois reste légitime : insistance, rires « ហាហា ហាហា ») ;
//  - un bigramme/trigramme adjacent répété (A B A B A B — 3 occurrences consécutives du morceau) ;
//  - le texte entier dupliqué (le modèle a recraché sa propre sortie).
// Faux positifs écartés par construction : « ស៊ូៗ » (reduplication écrite, UN token) passe.
export function khmerRepetition(kh?: string): boolean {
	const t = (kh ?? '').trim()
	const toks = t.split(/\s+/).filter(Boolean)
	if (toks.length >= 4) {
		let run = 1
		for (let i = 1; i < toks.length; i++) {
			run = toks[i] === toks[i - 1] ? run + 1 : 1
			if (run >= 4) return true
		}
	}
	for (let n = 2; n <= 3; n++) {
		if (toks.length < 2 * n + 2) continue
		let run = 0
		for (let i = n; i + n <= toks.length; i++) {
			run = toks.slice(i - n, i).join(' ') === toks.slice(i, i + n).join(' ') ? run + 1 : 0
			if (run >= 2) return true
		}
	}
	if (t.length >= 16 && t.length % 2 === 0 && t === t.slice(0, t.length / 2).repeat(2)) return true
	return false
}

// JSON tronqué (MAX_TOKENS, coupure réseau) : la chaîne commence comme le JSON attendu mais ne se
// referme pas — JSON.parse lève « Unexpected end of JSON input » / « Unterminated string » (cas
// réel du 02/12/2026, gemini-lite). La relance/escalade existe DÉJÀ via ce throw : cette fonction
// ne doit jamais déclencher une escalade en plus — elle sert à CLASSER l'échec de forme (journal,
// éval) : une troncature est un budget dépassé, pas une hallucination à re-roler.
export function looksTruncatedJson(raw?: string): boolean {
	const s = (raw ?? '').trim()
	if (!s.startsWith('{') && !s.startsWith('[')) return false
	try { JSON.parse(s); return false } catch { /* structure ci-dessous */ }
	let depth = 0, inStr = false, esc = false
	for (const c of s) {
		if (esc) { esc = false; continue }
		if (c === '\\' && inStr) { esc = true; continue }
		if (c === '"') { inStr = !inStr; continue }
		if (!inStr && (c === '{' || c === '[')) depth++
		if (!inStr && (c === '}' || c === ']')) depth--
	}
	return depth > 0 || inStr
}

// fr === en (source KHMER) : le champ « en » contient le français — non-traduction de l'anglais.
// Échec réel du 02/12/2026 livré tel quel à l'utilisatrice (baseline, gemini-lite : « បងញ៉ាំបាយ
// ហើយឬនៅ? » → en = fr = « Chéri, as-tu déjà mangé ? ») : aucun garde-fou ne le voyait.
// Uniquement pour une source khmère, où fr et en sont forcément deux langues différentes ; pour
// une source fr/en, un rendu identique reste légitime pour un nom pur (« Disneyland Paris »).
// Seuil de longueur 8 : en dessous, les micro-rendus identiques (« OK ») ne disent rien.
export function frEnIdentical(sourceText: string, fr?: string, en?: string): boolean {
	if (!sourceText || !KH_BLOCK.test(sourceText)) return false
	const a = (fr ?? '').trim(), b = (en ?? '').trim()
	return a.length >= 8 && a === b
}

// Raisons d'escalade — source unique partagée par la prod (ai.ts), l'éval (eval-baseline.mjs)
// et le journal (translation-issues). json_truncated n'y figure PAS : une troncature lève déjà au
// JSON.parse (relance/escalade existantes) et looksTruncatedJson ne sert qu'à la classer.
export type TranslationIssueReason =
	| 'foreign_script' | 'glued_latin' | 'khmer_ratio' | 'too_short' | 'repetition'
	| 'fr_en_identical' | 'glossary_miss' | 'number_drift' | 'tenderness_added' | 'pronoun_swapped'

// Contrôles STRUCTURELS (corruption certaine, déterministe) — utilisés sur la tentative légère
// (via suspectKhmerIssue) ET sur la sortie de l'escalade forte : le 22/12/2026, Gemini fort a
// renvoyé un khmer contenant « حلم » (arabe) après un rejet de GLM, et cette sortie n'était
// jamais revérifiée (elle partait telle quelle vers le client). Une corruption structurelle ne
// doit JAMAIS être livrée, même par le dernier moteur.
export function structuralKhmerIssue(
	sourceText: string, t: { kh: string; fr: string; en: string }
): TranslationIssueReason | null {
	return containsForeignScript(t.kh) ? 'foreign_script'
		: containsGluedLatin(t.kh) ? 'glued_latin'
		: khmerRatioTooLow(t.kh) ? 'khmer_ratio'
		: khmerTooShort(sourceText, t.kh) ? 'too_short'
		: khmerRepetition(t.kh) ? 'repetition'
		: frEnIdentical(sourceText, t.fr, t.en) ? 'fr_en_identical'
		: null
}

// Chaîne de décision unique « sortie khmère suspecte ? » (null = rien de suspect) — les contrôles
// structurels les plus durs (corruption certaine) d'abord, les heuristiques de sens ensuite.
// Partagée par les 2 sites prod (translateWithGlm, suggestTranslation) et l'éval : avant, chaque
// site recopiait la chaîne — deux copies qui divergent silencieusement à chaque garde-fou ajouté.
export function suspectKhmerIssue(
	sourceText: string, t: { kh: string; fr: string; en: string }, isChet: boolean | null
): TranslationIssueReason | null {
	return structuralKhmerIssue(sourceText, t)
		?? (!glossaryEchoed(sourceText, t, isChet) ? 'glossary_miss'
			: !numbersPreserved(sourceText, t.kh) ? 'number_drift'
			: tendernessAdded(sourceText, t) ? 'tenderness_added'
			: pronounSwapped(sourceText, t.kh, isChet) ? 'pronoun_swapped'
			: null)
}

// Retire les gloses de romanisation latine insérées à tort dans le khmer (ex "កែ (kê)" → "កែ").
// Ne matche que des parenthèses ne contenant QUE du latin/ponctuation (jamais du khmer).
export function cleanKhmer(kh?: string): string {
	return (kh ?? '')
		.replace(/\s*[（(][A-Za-zÀ-ÿ0-9'’ .,:;\/-]+[)）]/g, '')
		.replace(/[ \t]{2,}/g, ' ')
		.trim()
}

// Détection de l'auteur pour l'accord de pronom (បង/អូន) — NFD pour matcher "Chétana" (accent
// composé) comme "Chetana". null = auteur inconnu (aucun accord forcé).
export function detectIsChet(author?: string): boolean | null {
	if (!author) return null
	const normalized = author.normalize('NFD').replace(/[̀-ͯ]/g, '')
	return /^(chet|chetana)$/i.test(normalized)
}

// Validation de forme : rejette un JSON qui a l'air valide mais qui ne l'est pas — champ
// manquant/vide, placeholder du schéma recopié tel quel, ou kh identique à fr/en (non-traduction).
// Pick explicite des clés : n'importe quelle clé en plus renvoyée par le modèle est ignorée.
export function pickTranslation(raw: string): Translations & { terms: TranslateTerm[] } {
	const t = JSON.parse(raw)
	if (typeof t.kh !== 'string' || !t.kh.trim()) throw new Error('champ kh manquant/vide')
	if (typeof t.fr !== 'string' || !t.fr.trim()) throw new Error('champ fr manquant/vide')
	if (typeof t.en !== 'string' || !t.en.trim()) throw new Error('champ en manquant/vide')
	if (t.kh === 'អត្ថបទជាភាសាខ្មែរ' || t.fr === 'texte en français' || t.en === 'text in English') {
		throw new Error('placeholder du schéma recopié tel quel')
	}
	if (t.kh === t.fr || t.kh === t.en) throw new Error('kh identique à fr/en — probable non-traduction')
	const lang = t.lang === 'fr' || t.lang === 'en' || t.lang === 'kh' ? t.lang : ''
	const terms: TranslateTerm[] = Array.isArray(t.terms)
		? t.terms.filter((x: any) => x && typeof x.src === 'string' && typeof x.kh === 'string')
			.map((x: any) => ({ src: x.src, kh: x.kh, fr: typeof x.fr === 'string' ? x.fr : undefined, en: typeof x.en === 'string' ? x.en : undefined }))
		: []
	return { fr: t.fr, en: t.en, kh: t.kh, lang, terms }
}

export function pickSuggestion(raw: string): TranslationSuggestion & { terms: TranslateTerm[] } {
	const s = JSON.parse(raw)
	if (typeof s.kh !== 'string' || !s.kh.trim()) throw new Error('champ kh manquant/vide')
	if (typeof s.fr !== 'string' || !s.fr.trim()) throw new Error('champ fr manquant/vide')
	if (typeof s.en !== 'string' || !s.en.trim()) throw new Error('champ en manquant/vide')
	if (typeof s.corrected !== 'string' || !s.corrected.trim()) throw new Error('champ corrected manquant/vide')
	if (s.kh === 'អត្ថបទជាភាសាខ្មែរ' || s.fr === 'texte en français' || s.en === 'text in English') {
		throw new Error('placeholder du schéma recopié tel quel')
	}
	const lang = s.lang === 'fr' || s.lang === 'en' || s.lang === 'kh' ? s.lang : ''
	const terms: TranslateTerm[] = Array.isArray(s.terms)
		? s.terms.filter((x: any) => x && typeof x.src === 'string' && typeof x.kh === 'string')
			.map((x: any) => ({ src: x.src, kh: x.kh, fr: typeof x.fr === 'string' ? x.fr : undefined, en: typeof x.en === 'string' ? x.en : undefined }))
		: []
	const lessons = Array.isArray(s.lessons) ? s.lessons as LessonItem[] : undefined
	return { corrected: s.corrected, fr: s.fr, en: s.en, kh: s.kh, lang, question: s.question ?? '', lessons, terms }
}

// Si le modèle s'est engagé sur un terme difficile (glossaire), sa traduction khmère annoncée doit
// réapparaître dans le khmer final — sinon c'est le signe d'une génération qui a divergé en route.
// Un terme à trous ("ចាប់ផ្ដើម...ឡើងវិញ", notation reprise du glossaire) est vérifié morceau par
// morceau, un terme à alternatives ("ឡេវ / គ្រាប់ឡេវ") passe si l'une d'elles est présente, et un
// terme dont le `src` n'est pas dans le message source (inventé par le modèle) est ignoré.
// term.fr/term.en ne sont PAS vérifiés : le modèle y écrit une glose à variantes ("doué / fort")
// qui n'apparaît jamais telle quelle. Mesuré au banc le 24/09/2026 : la version stricte faisait
// escalader à tort ~1 traduction correcte sur 4. Le rendu fr/en imposé est vérifié par glossaryEchoed.
export function termsEchoed(t: { kh: string; terms: TranslateTerm[] }, sourceText?: string): boolean {
	const source = sourceText?.toLowerCase()
	return t.terms.every(term => {
		if (source !== undefined && !source.includes(term.src.toLowerCase())) return true
		return term.kh.split(/\s+\/\s+/).some(alt => {
			const parts = alt.split(/\.{2,}|…/).map(p => p.trim()).filter(Boolean)
			return parts.length > 0 && parts.every(p => t.kh.includes(p))
		})
	})
}

// Glossaire structuré — 24/09/2026 : avant, un simple bloc de texte (GLOSSARY_LINES) que seul
// termsEchoed vérifiait, ET seulement si le modèle CHOISISSAIT d'annoncer le terme dans `terms[]`.
// Bug réel trouvé le 24/09 : "ma chérie" collé à une salutation/heure ("Bonjour ma chérie... vers
// 22h") faisait halluciner le khmer un mot sur deux (ចង្អុរ/ច្បាស់/ចង្អុល...) sans que le modèle
// n'annonce jamais de terme difficile pour "chérie" — rien ne le détectait. `glossaryEchoed` lit
// la SOURCE directement (déterministe, ne dépend plus du modèle) en complément de termsEchoed.
//
// Chaque entrée cible UNIQUEMENT la forme correcte (jamais une forme fautive à éviter — un petit
// modèle pondère mal une négation, la chaîne présente dans le prompt devient plus probable en
// sortie, pas moins). `kh`/`fr`/`en` sont les regex de vérification ; une entrée sans l'un de ces
// champs n'est pas vérifiable mécaniquement et reste documentaire (prompt seul), comme "il faut
// que" et "mes/tes parents" dont le rendu cible est trop fréquent en khmer pour servir de garde-fou
// sans faux positifs massifs.
export interface GlossaryEntry {
	line: string           // texte affiché dans le prompt
	src: RegExp             // détecte le terme dans le message SOURCE
	kh?: RegExp             // motif attendu dans la sortie khmère
	fr?: RegExp             // motif attendu dans la sortie française (glossaire khmer→fr/en)
	en?: RegExp             // motif attendu dans la sortie anglaise
	authorIsChet?: boolean  // undefined = les deux ; true = Chet seulement ; false = Lys seulement
	direction?: 'fromKh'    // absent = fr/en→kh (GLOSSARY_LINES) ; 'fromKh' = kh→fr/en (GLOSSARY_KH_LINES)
	// Motifs INTERDITS en sortie, vérifiés par le code uniquement (jamais affichés au modèle — une
	// forme fautive citée dans le prompt devient plus probable, pas moins).
	avoid?: { kh?: RegExp; fr?: RegExp; en?: RegExp }
}

export const GLOSSARY: GlossaryEntry[] = [
	// Incidents mesurés du 26/09/2026 (journal S3 translation-issues, 2/4 incidents) : GLM laisse des
	// lettres latines d'interjection ("Ohhh", "Ahhh") collées en tête de mot khmer ("អូhhhh", "អhhhh").
	// Pas de `kh:` attendu (la translittération orale varie : អូ/អូហូ, អា៎/អាហ...) — on ne tolère
	// juste AUCUN caractère latin dans la sortie tant que la source en ouvre une.
	{
		line: '- interjections écrites en toutes lettres ("Ohhh", "Ahhh", "Ouii", "Pfff") → translittération orale khmer (អូ/អូហូ, អា៎/អាហ, …) — JAMAIS de caractères latins dans la sortie, même en début de mot',
		src: /\b(?:oh{2,}|ah{2,}|a+hh+|ouii+|pff+|miam|wooo+w)\b/i,
		avoid: { kh: /[A-Za-z]/ },
	},
	{ line: '- allergie/allergique → អាលែកហ្ស៊ី', src: /allergi/i, kh: /អាលែកហ្ស៊ី/ },
	{ line: '- sésame → ល្ង', src: /\bs[ée]same\b/i, kh: /ល្ង/ },
	{ line: '- acidulé/aigre (goût) → ជូរ', src: /acidul[ée]|aigre/i, kh: /ជូរ/ },
	{ line: '- bleu (couleur) → ខៀវ', src: /\bbleue?s?\b/i, kh: /ខៀវ/ },
	{
		// Bug réel du 25/09/2026 : "couverture" absent du glossaire → GLM invente un mot différent
		// à chaque essai ("ភ្លុងវី", "គ្រែងរុំ"...), jamais le vrai mot ភួយ.
		line: '- couverture (lit, pour dormir) → ភួយ', src: /\bcouvertures?\b/i, kh: /ភួយ/,
	},
	// Erreurs réelles du 16 au 19/10/2026 (messages de Chet, moteur léger) : mots inventés ou faux sens
	// sur des mots courants. Formes cibles seulement ; `avoid` reste côté code.
	{ line: '- visa → ទិដ្ឋាការ', src: /\bvisas?\b/i, kh: /ទិដ្ឋាការ/ },
	{ line: '- croiser quelqu\'un (le rencontrer par hasard) → ជួប / ប្រទះជួប', src: /\bcrois(?:é|ée|er|ons|ez|ent|e)\b/i, kh: /ជួប|ប្រទះ/ },
	{ line: '- bouchon (circulation) → ស្ទះចរាចរណ៍ (oral : ជាប់ផ្លូវ)', src: /\bbouchons?\b/i, kh: /ស្ទះ|ជាប់ផ្លូវ|ចរាចរណ៍/ },
	{ line: '- chauffage (de la maison, du bureau) → ម៉ាស៊ីនកម្តៅ', src: /\bchauffage\b/i },
	{ line: '- site (web) → គេហទំព័រ', src: /\bsites?\b/i, kh: /គេហទំព័រ|វេបសាយ|វេបសៃ/ },
	{
		// "encore 20 minutes à pied" rendu "នៅសល់ម៉ោងដើរទៀត ២០ នាទី" : ម៉ោង = heure, lue comme "1h + 20 min".
		line: '- N minutes → N នាទី (ម៉ោង = heure, réservé aux heures)',
		src: /^(?!.*(?:\d\s*h\b|\bheures?\b)).*\b\d+\s*(?:minutes?|min)\b/is, kh: /នាទី/, avoid: { kh: /ម៉ោង/ },
	},
	// Messages du 19/10/2026 : "tu as l'habitude de vendre" → ធ្លាប់លក់រួច (= "tu as fini de vendre") ;
	// "moins cher le 5 novembre" → ថោកជាងថ្ងៃទ៥ (ទី manquant, ordre qui change le sens).
	{ line: '- avoir l\'habitude de / être habitué à → ធ្លាប់ (+ verbe, sans រួច)', src: /\bl'habitude\b|\bhabitu[ée]e?s?\b/i, kh: /ធ្លាប់/ },
	{ line: '- une date (« le 5 novembre ») → ថ្ងៃទី៥ ខែវិច្ឆិកា : ទី toujours présent avant le numéro du jour', src: /\b\d{1,2}(?:er)?\s+(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)\b/i, kh: /ទី\s*[0-9០-៩]/ },
	// Message du 19/10/2026 : "prends des places" / "billets à 60€" → ប្រអប់ (boîtes), "le double" → ឆ្ងាយជាងពីរដង
	// (ឆ្ងាយ = loin), "ahah" laissé en lettres latines.
	{
		line: '- billet / place (spectacle, parc, train…) → សំបុត្រ',
		src: /\bbillets?\b|\b(?:prend\w*|r[ée]serv\w*|ach[eè]t\w*)\s+(?:\w+\s+)?places?\b|\bplaces?\s+(?:de|pour)\s+(?:cin[ée]ma|concert|spectacle|train|match|parc)/i,
		kh: /សំបុត្រ/, avoid: { kh: /ប្រអប់/ },
	},
	{
		line: '- "le double" / "deux fois plus cher" (prix) → ថ្លៃទ្វេដង / ថ្លៃជាងពីរដង',
		src: /\ble double\b|\bdeux fois (?:plus )?cher|\bdouble\b[^.!?]{0,30}\bprix|\bprix\b[^.!?]{0,30}\bdouble\b/i,
		kh: /ទ្វេ|ពីរដង/, avoid: { kh: /ឆ្ងាយជាងពីរដង/ },
	},
	{
		line: '- rire écrit (ahah, haha) → ហាហា (jamais en lettres latines)',
		src: /\b(?:ah){2,}h?\b|\b(?:ha){2,}h?\b/i, avoid: { kh: /\b(?:ah){2,}h?\b|\b(?:ha){2,}h?\b/i },
	},
	// Audit du 19/10/2026 (13-15/10, validé avec une locutrice native simulée + relecture) :
	// "tu me manques" inversé, "degrés" lu ម៉ោង, "penser" lu សំណើច (rire), "bailler" lu ហឺត, "difficile" lu ខ្វះខាត.
	{ line: '- "tu me manques" (Chet → Lys) → បងនឹកអូន (aussi : បងក៏នឹកអូនដែរ) — celui qui parle est បង', src: /\btu me manques\b/i, kh: /បង(?:ក៏)?នឹកអូន/, avoid: { kh: /អូន(?:ក៏)?នឹកបង/ }, authorIsChet: true },
	{ line: '- "tu me manques" (Lys → Chet) → អូននឹកបង (aussi : អូនក៏នឹកបងដែរ) — celle qui parle est អូន', src: /\btu me manques\b/i, kh: /អូន(?:ក៏)?នឹកបង/, avoid: { kh: /បង(?:ក៏)?នឹកអូន/ }, authorIsChet: false },
	{
		line: '- N degrés (température) → N ដឺក្រេ ou N អង្សា ; ម៉ោង est réservé aux heures',
		src: /^(?!.*(?:\d\s*h\b|\bheures?\b)).*\b\d+\s*degr[ée]s?\b/is, avoid: { kh: /ម៉ោង/ },
	},
	{
		line: '- penser (à), réfléchir → គិត (សំណើច = rire)',
		src: /^(?!.*(?:\brire\b|rigol|\brit\b|\brient\b)).*\bpens(?:er|e|ais|erais|é|ée|ons|ez|ent)\b/is, avoid: { kh: /សំណើច/ },
	},
	{ line: '- bailler (de fatigue) : un verbe de bâillement, pas une maladie respiratoire', src: /\bbaill(?:er|e|ais|ons|ez|ent)\b/i, avoid: { kh: /ហឺត/ } },
	{ line: '- difficile / dur (une matinée, une journée) → ពិបាក / លំបាក', src: /\bdifficile\b/i, avoid: { kh: /ខ្វះខាត/ } },
	{
		line: '- "chez mes parents" → ផ្ទះប៉ាម៉ាក់ + MON pronom (បង pour Chet) : le possessif lève le doute avec "tes parents"',
		src: /\bchez mes parents\b/i, kh: /ប៉ាម៉ាក់(?:របស់)?\s*(?:បង|ខ្ញុំ)/, authorIsChet: true,
	},
	{
		line: '- "chez mes parents" → ផ្ទះប៉ាម៉ាក់ + MON pronom (បង pour Chet) : le possessif lève le doute avec "tes parents"',
		src: /\bchez mes parents\b/i, kh: /ប៉ាម៉ាក់(?:របស់)?\s*(?:អូន|ខ្ញុំ)/, authorIsChet: false,
	},
	{ line: '- ឆ្ងល់ → se demander, trouver ça bizarre', src: /ឆ្ងល់/, fr: /demand|bizarre|étrang|etrang|intrigu|étonn|curieu/i, avoid: { fr: /ballonn/i }, direction: 'fromKh' },
	{ line: '- ឆ្ងន់ (faute de frappe courante de ឆ្ងាញ់) → délicieux, très bon (nourriture)', src: /ឆ្ងន់|ឆ្ងាញ់/, fr: /délicieu|delicieu|\bbon\b|\bbonne\b/i, avoid: { fr: /difficile/i }, direction: 'fromKh' },
	{ line: '- ថ្ងាស់ → front (partie du visage) ; ចង្កា → menton', src: /ថ្ងាស់/, fr: /\bfront\b/i, en: /forehead/i, avoid: { fr: /menton/i }, direction: 'fromKh' },
	// Message du 19/10/2026 : "si on monte encore de 20€" → បើបង្អើលថ្លៃឡើងទៀត (mot douteux, "le prix monte") ;
	// "entre les deux, c'est trop cher" → ចំណោមពីរនោះ (= parmi ces deux, change le sens).
	{
		line: '- "monter de 20€" / "20€ de plus" / "encore 20€" (dépenser plus) → បន្ថែម ២០ អឺរ៉ូ (យើងបន្ថែម = nous ajoutons)',
		src: /\bmont\w*\s+(?:encore\s+)?de\s+\d+\s*(?:€|euros?)|\b\d+\s*(?:€|euros?)\s+de plus\b|\bencore\s+\d+\s*(?:€|euros?)/i,
		kh: /បន្ថែម/, avoid: { kh: /បង្អើល/ },
	},
	{
		line: '- "entre les deux" (la période/le prix intermédiaire) → នៅចន្លោះពេលទាំងពីរនោះ / នៅចន្លោះ',
		src: /\bentre les deux\b/i, kh: /ចន្លោះ/, avoid: { kh: /ចំណោមពីរ/ },
	},
	// Message du 19/10/2026 : "ton billet d'avion" → សំបុត្រហ្មួងអូន (avion perdu), "payé en 4 fois" → បង់ជាដាច់៤.
	{ line: '- billet d\'avion → សំបុត្រយន្តហោះ', src: /\bbillets? d'avion\b/i, kh: /សំបុត្រ(?:យន្តហោះ|ជើងហោះ)/, avoid: { kh: /ហ្មួង/ } },
	{
		line: '- payer en N fois (paiement échelonné) → បង់រំលស់ N ដង',
		src: /\b(?:pay\w+|rembours\w+)\b[^.!?]{0,30}\ben\s+(?:\d+|deux|trois|quatre|cinq|six|plusieurs)\s+fois\b/i,
		kh: /រំលស់|ដង/, avoid: { kh: /ជាដាច់/ },
	},
	// Message du 20/10/2026 : "ne dis rien à ton amie" → "កុំប្រាប់អតិថិជនសម្លាញ់" (= la cliente chérie) —
	// même glissement vers le vocabulaire de la boutique que លក់ → dormir.
	{
		line: '- ami(e) / copine → មិត្តភក្តិ / មិត្តស្រី (អតិថិជន = client de la boutique, réservé aux clients)',
		src: /^(?!.*\bclient).*\bamie?s?\b/is, kh: /មិត្ត/, avoid: { kh: /អតិថិជន/ },
	},
	{ line: '- "il faut que" (obligation) → ត្រូវ / ត្រូវតែ (jamais "បាត់បង់" qui veut dire "perdre")', src: /il faut que/i },
	{ line: '- "mes/tes parents" (registre oral, intime) → ប៉ាម៉ាក់ (jamais "មាតាបិតា", trop formel/littéraire — réservé aux textes officiels)', src: /\b(mes|tes) parents\b/i },
	{
		line: '- "ma chérie"/"mon amour"/"mon cœur"/"bébé" (Chet → Lys) → អូន ou អូនសម្លាញ់ ; "Bonjour ma chérie" → សួស្តីអូនសម្លាញ់ (le mot tendre FUSIONNE avec le pronom, jamais un mot séparé)',
		src: /\bma ch[ée]rie\b|\bmon amour\b|\bmon c(?:oe|œ)ur\b|\bb[ée]b[ée]\b/i, kh: /អូន(សម្លាញ់)?/, authorIsChet: true,
	},
	{
		line: '- "mon chéri"/"mon amour"/"mon cœur" (Lys → Chet) → បង ou បងសម្លាញ់ ; "Bonjour mon chéri" → សួស្តីបងសម្លាញ់ (le mot tendre FUSIONNE avec le pronom, jamais un mot séparé)',
		src: /\bmon ch[ée]ri\b|\bmon amour\b|\bmon c(?:oe|œ)ur\b/i, kh: /បង(សម្លាញ់)?/, authorIsChet: false,
	},
	{
		// Même `line` que l'entrée précédente (dédupliquée dans GLOSSARY_LINES, n'affiche rien en
		// plus au modèle) — check machine plus strict spécifique à la salutation collée, seul cas
		// où le check générique ci-dessus (អូន présent QUELQUE PART) ne suffit pas : le bug réel du
		// 24/09 laisse "អូន" présent dans le khmer, mais précédé d'un mot inventé collé à "សួស្តី".
		line: '- "ma chérie"/"mon amour"/"mon cœur"/"bébé" (Chet → Lys) → អូន ou អូនសម្លាញ់ ; "Bonjour ma chérie" → សួស្តីអូនសម្លាញ់ (le mot tendre FUSIONNE avec le pronom, jamais un mot séparé)',
		// Pas de \b après l'alternation khmère : \b n'a de sens qu'entre un caractère \w (ASCII) et
		// un non-\w — deux syllabes khmères adjacentes sans espace ne déclenchent JAMAIS de \b,
		// donc "សួស្តីអូនសម្លាញ់" (collé, cas normal) ne matchait pas avec un \b final.
		src: /\b(bonjour|salut|coucou)\b[^.!?]{0,25}\bma ch[ée]rie\b|\bma ch[ée]rie\b[^.!?]{0,25}\b(bonjour|salut|coucou)\b/i,
		kh: /សួស្តី\s*(អូនសម្លាញ់|អូន)/, authorIsChet: true,
	},
	{
		line: '- "mon chéri"/"mon amour"/"mon cœur" (Lys → Chet) → បង ou បងសម្លាញ់ ; "Bonjour mon chéri" → សួស្តីបងសម្លាញ់ (le mot tendre FUSIONNE avec le pronom, jamais un mot séparé)',
		src: /\b(bonjour|salut|coucou)\b[^.!?]{0,25}\bmon ch[ée]ri\b|\bmon ch[ée]ri\b[^.!?]{0,25}\b(bonjour|salut|coucou)\b/i,
		kh: /សួស្តី\s*(បងសម្លាញ់|បង)/, authorIsChet: false,
	},
	{
		line: '- ប្ដីសម្លាញ់ (mari affectueux) → "mon cher mari" / "my dear husband" (les DEUX idées dans la même expression, jamais juste "chéri" tout seul)',
		src: /ប្ដីសម្លាញ់|ប្តីសម្លាញ់/, fr: /\bmari\b/i, en: /\bhusband\b/i, direction: 'fromKh',
	},
	{
		line: '- ប្រពន្ធសម្លាញ់/ស្រីសម្លាញ់ (femme affectueuse) → "ma chère femme" / "my dear wife" (les DEUX idées dans la même expression)',
		src: /ប្រពន្ធសម្លាញ់|ស្រីសម្លាញ់/, fr: /\bfemme\b/i, en: /\bwife\b/i, direction: 'fromKh',
	},
	// Dérives réelles du 24/09/2026 après-midi (mesurées : "oui" de Chet rendu ចា៎ស 6 fois sur 6,
	// "s'ennuyer" rendu par un mot inventé 5 fois sur 6, phrase de Chet jugée incompréhensible par Lys).
	{ line: '- "oui"/"ouais" dit par Chet → បាទ (le oui masculin)', src: /\boui\b|\bouais\b/i, kh: /បាទ/, avoid: { kh: /ចា៎ស|ចាស/ }, authorIsChet: true },
	{ line: '- "oui"/"ouais" dit par Lys → ចា៎ស (le oui féminin)', src: /\boui\b|\bouais\b/i, kh: /ចា៎ស|ចាស/, avoid: { kh: /បាទ/ }, authorIsChet: false },
	{ line: '- "content(e)" (heureux) → សប្បាយចិត្ត / អរ', src: /\bcontente?s?\b/i, kh: /សប្បាយ|អរ|រីករាយ|ត្រេកអរ/, avoid: { kh: /ស្រលាញ់|ស្រឡាញ់/ } },
	{ line: `- "s'ennuyer" (je ne m'ennuie pas) → ធុញទ្រាន់ / អផ្សុក`, src: /\b[mts]['’]ennui|\bennuy/i, kh: /ធុញ|អផ្សុក/ },
	{ line: '- "courage" (encouragement) → ស៊ូៗ / មានកម្លាំងចិត្ត', src: /\bcourage\b/i, kh: /ស៊ូ|កម្លាំងចិត្ត/ },
	{ line: '- "stress" → ស្ត្រេស / តានតឹង', src: /\bstress/i, kh: /ស្ត្រេស|ស្ទ្រេស|តានតឹង/ },
	{ line: '- "récupérer (mon) énergie / des forces" → អោយមានកម្លាំងឡើងវិញ', src: /r[ée]cup[ée]rer (mon |mes |de l'|des )?(énergie|energie|forces?)/i, kh: /កម្លាំង/, avoid: { kh: /ត្រឡប់កម្លាំង/ } },
	{ line: '- "mais ça va" / "ça va" (pour rassurer) → តែមិនអីទេ / មិនអីទេ', src: /\bmais [çc]a va\b/i, kh: /មិនអីទេ|មិនអី/ },
	{ line: '- "soucis/problèmes au visage" (peau, cernes) → បញ្ហានៅលើមុខ / បញ្ហាស្បែកមុខ', src: /(soucis?|probl[èe]mes?) (au|du|sur le) visage/i, kh: /លើមុខ|ស្បែកមុខ/ },
	// Bug réel des 12 et 13/10/2026 (2 messages de Lys, chat de prod) : "អូនលក់ដាច់ណាស់" (j'ai très bien
	// vendu, elle tient une boutique) rendu "j'ai dormi très profondément", et "ការលក់" (les ventes)
	// rendu "veillé sur mon sommeil" — le moteur confond លក់ (vendre) avec ដេកលក់ (s'endormir).
	// Le lookbehind écarte ដេកលក់/គេងលក់ (vrai sommeil) ; `avoid` ne figure jamais dans le prompt.
	{
		line: '- លក់ / ការលក់ / លក់ដាច់ (Lys tient une boutique : clients, articles, caisse) → "vendre" / "les ventes" / "bien vendre, beaucoup vendre" — លក់ seul (sans ដេក/គេង devant) parle de vente, jamais de sommeil',
		src: /(?<!ដេក)(?<!គេង)លក់/, fr: /vend|vente|écoul|ecoul/i, en: /\bsel(?:l|ls|ling)\b|\bsold\b|\bsales?\b/i,
		avoid: { fr: /dorm|sommeil|endorm|sieste/i, en: /\bslee?p|\bslept|\basleep|\bnap/i }, direction: 'fromKh',
	},
	{
		line: `- អូនតូច (un bébé / un petit enfant dont on parle) → "le petit" / "the little one" (c'est un NOM, pas le pronom អូន)`,
		// seulement si la source ne dit pas "យើង" (nous/notre) : sinon "notre petit" est légitime
		src: /^(?![\s\S]*យើង)[\s\S]*អូនតូច/, avoid: { fr: /\bnotre\b/i, en: /\bour\b/i }, direction: 'fromKh',
	},
	{ line: '- "arriver à" + verbe (réussir à faire) → verbe + បាន / អោយបាន (marqueur de résultat, un seul verbe)', src: /\barriver [àa]\b/i },
	{ line: `- "se remettre à"/"reprendre" + activité → ចាប់ផ្ដើម…ឡើងវិញ / …ម្ដងទៀត (un seul verbe d\'action, jamais deux verbes empilés)`, src: /\bse remettre [àa]\b|\breprendre\b/i },
]

function uniqueLines(entries: GlossaryEntry[]): string {
	return [...new Set(entries.map(g => g.line))].join('\n')
}
export const GLOSSARY_LINES = uniqueLines(GLOSSARY.filter(g => g.direction !== 'fromKh'))
export const GLOSSARY_KH_LINES = uniqueLines(GLOSSARY.filter(g => g.direction === 'fromKh'))

// Garde-fou de FORME complémentaire à termsEchoed : lit la SOURCE directement (déterministe),
// ne dépend pas du modèle pour choisir d'annoncer un terme dans `terms[]`. `isChet` filtre les
// entrées à sens unique (ex : "ma chérie" seulement quand Chet est l'auteur).
export function glossaryEchoed(sourceText: string, t: { kh: string; fr: string; en: string }, isChet: boolean | null): boolean {
	return GLOSSARY
		.filter(g => g.src.test(sourceText) && (g.authorIsChet === undefined || g.authorIsChet === isChet))
		.every(g => (!g.kh || g.kh.test(t.kh)) && (!g.fr || g.fr.test(t.fr)) && (!g.en || g.en.test(t.en))
			&& !(g.avoid?.kh?.test(t.kh) || g.avoid?.fr?.test(t.fr) || g.avoid?.en?.test(t.en)))
}

// Bug réel du 24/09/2026 : "je suis content" traduit "បងស្រលាញ់អូនណាស់" (je t'aime très fort), et
// "darling" ajouté en anglais sans mot tendre dans la phrase de Chet. Ne s'applique qu'à une source
// fr/en : en khmer, interpeller l'autre par អូន/បង est un registre normal, pas un ajout de sens.
const SRC_TENDER = /ch[ée]ri|\bamour|\bc(?:oe|œ)ur\b|\bb[ée]b[ée]\b|\bdarling|\blove\b|\bhoney|\bsweet|\bmari\b|\bma femme/i
const SRC_LOVE = /aim|love|ador|amour/i
export function tendernessAdded(sourceText: string, t: { kh: string; fr: string; en: string }): boolean {
	if (/[ក-៿]/.test(sourceText)) return false
	if (!SRC_TENDER.test(sourceText)) {
		if (/\b(darling|sweetheart|honey|my love|babe)\b/i.test(t.en)) return true
		if (/\bch[ée]rie?\b|mon amour|mon c(?:oe|œ)ur/i.test(t.fr)) return true
	}
	return /ស្រលាញ់|ស្រឡាញ់/.test(t.kh) && !SRC_LOVE.test(sourceText)
}

// Pronom de l'AUTRE dans une phrase qui ne parle que de soi (bug mesuré le 24/09/2026 : Lys écrit
// « J'ai fini le travail plus tôt », le khmer lui fait dire បង — piégé par le contexte, écrit par Chet).
// Ne juge qu'une source fr/en SANS 2e personne : dès qu'il y a « tu/toi/vous », les deux pronoms sont
// légitimes. Les regex écartent les faux amis : បង devant un pied de consonne (បង្ហាញ = montrer) ou
// dans បងប្អូន (frères et sœurs), et អូន précédé d'un pied (ប្អូន = cadet).
const SECOND_PERSON = /\b(tu|te|toi|ton|ta|tes|vous|votre|vos|you|your)\b|\bt['’]/i
const FIRST_PERSON = /\b(je|moi|me|mon|ma|mes|i|me|my)\b|\b[jm]['’]/i
const KH_BANG = /បង(?!\u17D2)(?!ប្អូន)/
const KH_OUN = /(?<!\u17D2)អូន/
export function pronounSwapped(sourceText: string, kh: string, isChet: boolean | null): boolean {
	if (isChet === null || /[ក-៿]/.test(sourceText)) return false
	// Un mot tendre (« ma chérie ») s'adresse à l'autre comme un « tu » : son pronom y est légitime.
	if (SECOND_PERSON.test(sourceText) || SRC_TENDER.test(sourceText) || !FIRST_PERSON.test(sourceText)) return false
	return isChet ? KH_OUN.test(kh) : KH_BANG.test(kh)
}

const ARABIC_TO_KHMER_DIGITS = '០១២៣៤៥៦៧៨៩'
function toKhmerDigits(n: number): string {
	return String(n).replace(/\d/g, d => ARABIC_TO_KHMER_DIGITS[Number(d)])
}

// Bug réel du 24/09/2026 : "vers 22h" rendu "8h" ou "11h" en khmer sur ~1/3 des essais (jamais en
// fr/en dans la même génération — dérive propre au khmer). Vérifie que chaque heure/montant/
// quantité de la source ressort dans le khmer, en chiffres (arabes ou khmers), équivalent 12h
// accepté pour une heure de 13 à 24 (ex "22h" → "១០" accepté en plus de "២២").
export function numbersPreserved(sourceText: string, kh: string): boolean {
	const matches = [...sourceText.matchAll(/(\d{1,2})\s?h(?:\d{2})?\b|(\d+(?:[.,]\d+)?)\s?(?:€|\$|%|km|kg)\b/gi)]
	return matches.every(m => {
		const n = Number(m[1] ?? m[2])
		if (!Number.isFinite(n)) return true
		const accepted = [String(n), toKhmerDigits(n)]
		if (m[1] && n >= 13 && n <= 24) accepted.push(String(n - 12), toKhmerDigits(n - 12))
		return accepted.some(v => kh.includes(v))
	})
}

/**
 * Directives d'adaptation GLM — dérivées de l'A/B réel GLM vs Gemini-3.6 (scripts/glm-prompt-v2.mjs,
 * messages réels du couple). Sans elles, GLM traduit trop littéralement et ajoute des mots
 * absents du source ("ឥឡូវនេះ", vocatif "អូន"...) ; avec elles il adopte le lexique khmer oral
 * naturel du couple (ហត់/ធូរ/តោះ/អរហ្នឹង) comme Gemini. C'est ce qui transformerait un modèle
 * "traducteur" en adaptateur. Lexque issu des sorties réelles de Gemini-3.6 (référence validée).
 *
 * Le lexique, l'anti-inversion de sens et l'anti-latin-collé vivent désormais UNIQUEMENT dans le
 * prompt partagé (buildTranslateSystem) — retirés d'ici le 22/09 pour ne plus les répéter deux fois avec des
 * formulations différentes (source de confusion pour un petit modèle). Ce bloc ne garde que ce qui
 * est spécifique à l'A/B GLM lui-même.
 */
export const GLM_ADAPT = `
- Tu n'es PAS Google Translate : adapte le SENS INTENTIONNÉ du message, comme l'écrirait un khmer natif du couple, au naturel.
- CORRIGE d'abord les fautes/tournures du français source avant de traduire — ne traduis jamais les maladresses lettre à lettre.
- N'AJOUTE AUCUN mot absent du message source : pas de "ឥឡូវនេះ"(maintenant), pas de vocatif "អូន"/"បង"/"ម៉ែ" qui ne serait pas dans le français, aucun titre inventé type "ទឹកមុត".
- Vocabulaire khmer ORAL à privilégier (registre couple, Phnom Penh) : "aller" → "តោះ" ; "être fatigué" → "ហត់" (réserve "អស់កម្លាំង" au sens physique fort) ; "ça va mieux" → "ធូរជាងមុន" ; "content de savoir" → "អរហ្នឹង".
- Le message traduit doit sonner comme si le couple lui-même écrivait en khmer, pas comme du français traduit.
`

// Prompts de traduction (system/user) — extraits de vertex.ts le 22/09/2026 en même temps que le
// reste des fonctions pures, pour la MÊME raison : plusieurs scripts d'éval ad-hoc
// (scripts/*.mjs) contenaient chacun une COPIE-COLLÉE de ces prompts à des dates différentes,
// silencieusement désynchronisées de la prod à chaque fix de traduction. En les import-ant
// directement d'ici, un script Node (via `node --experimental-strip-types`, aucune dépendance
// SvelteKit) teste TOUJOURS le prompt réel, jamais une copie qui a pu dater.
export function coupleContext(author?: string): string {
	const isChet = detectIsChet(author)
	const authorLine = isChet === true
		? `⚠️ AUTEUR DE CE MESSAGE = CHET (un HOMME). RÈGLE PRIORITAIRE SUR TOUT : quand il dit "je/moi/j'" → en khmer TOUJOURS "បង"(bang), JAMAIS "អូន"(oun) ; quand il dit "tu/toi" (il parle à Lys) → "អូន"(oun). Accord MASCULIN. Son « oui » = « បាទ » (le oui masculin). Ne te laisse JAMAIS influencer par le contenu du message (même s'il parle de beauté, de visage, de choses "féminines") ni par les messages précédents pour choisir le pronom de l'auteur : c'est CHET qui écrit, donc son "je" = "បង".`
		: isChet === false
			? `⚠️ AUTEUR DE CE MESSAGE = LYS (une FEMME). RÈGLE PRIORITAIRE SUR TOUT : quand elle dit "je/moi/j'" → en khmer TOUJOURS "អូន"(oun), JAMAIS "បង"(bang) ; quand elle dit "tu/toi" (elle parle à Chet) → "បង"(bang). Accord FÉMININ. Son « oui » = « ចា៎ស » (le oui féminin). Ne te laisse JAMAIS influencer par le contenu du message ni par les messages précédents pour choisir le pronom de l'auteur : c'est LYS qui écrit, donc son "je" = "អូន".`
			: ''
	return `CONTEXTE DU COUPLE (à respecter absolument) :
- Chet ("Chetana") = HOMME français. Lys ("Vornsok") = femme cambodgienne.
- En khmer ils s'appellent par des pronoms relationnels intimes : Chet se dit "បង"(bang) et appelle Lys "អូន"(oun) ; Lys se dit "អូន"(oun) et appelle Chet "បង"(bang).
${authorLine}

RENDU DES PRONOMS EN FRANÇAIS ET ANGLAIS (le point le plus important) :
- "អូន"(oun) et "បង"(bang) sont des PRONOMS relationnels, JAMAIS des noms propres. Ils ont DEUX usages, à distinguer par leur place dans la phrase :
  (a) SUJET ou OBJET d'un verbe (le mot est collé à un verbe qui agit dessus) → "je/moi" ou "tu/toi" (I/me ou you) selon qui parle.
      Ex : Lys écrit "អូននឹកបង" → "Tu me manques" / "I miss you". Chet écrit "បងស្រលាញ់អូន" → "Je t'aime" / "I love you".
  (b) INTERPELLATION (le mot est seul, en fin de phrase, en début de phrase suivi d'une pause, ou juste après un "oui/non" comme "ចា៎ស បង" / "បាទ អូន", sans verbe dont il serait le sujet ou l'objet) → c'est un petit mot tendre adressé à l'autre. Le rendre par "chéri" (quand Lys s'adresse à Chet) ou "chérie" (quand Chet s'adresse à Lys) en français, "darling" en anglais, à la MÊME place que dans l'original.
      Ex : Lys écrit "បងពូកែធ្វើណាស់ បង" → "Tu es très doué, chéri" / "You're so good at this, darling". Lys écrit "ចា៎ស បង" → "Oui, chéri" / "Yes, darling". Chet écrit "អូន, កុំភ្លេចញ៉ាំបាយ" → "Chérie, n'oublie pas de manger" / "Darling, don't forget to eat".
  Dans les deux cas le mot khmer disparaît de la phrase française/anglaise : il est remplacé par le pronom (a) ou par le mot tendre (b), jamais recopié en lettres latines.
- SENS INVERSE (message source en français/anglais) : un mot tendre adressé à l'autre ("ma chérie", "mon chéri", "mon amour", "darling", "my love") se traduit par le PRONOM relationnel lui-même, qui porte déjà la tendresse : Chet → "អូន" (ou "អូនសម្លាញ់"), Lys → "បង" (ou "បងសម្លាញ់"). Le mot tendre et le pronom FUSIONNENT en UN seul mot khmer, jamais un mot séparé inventé à côté.
      Ex : Chet écrit "Bonjour ma chérie, je suis dans le train" → "សួស្តីអូនសម្លាញ់ បងនៅក្នុងរថភ្លើង". Lys écrit "Bonne nuit mon chéri" → "រាត្រីសួស្តីបងសម្លាញ់".
- "គាត់" = 3ᵉ personne = une AUTRE personne (sa mère, un ami, quelqu'un dont on parle), jamais "tu/toi" ni "je". Utilise le CONTEXTE récent pour choisir "il" ou "elle" et savoir de qui il s'agit (ex : si Lys parle de sa mère → "elle").
- Garde TOUJOURS la même personne grammaticale que l'original : un "je" reste "je" (jamais "il/elle" ni un prénom), un "tu" reste "tu".

ÉCRITURE DU KHMER (RÈGLE ABSOLUE) :
- Le texte khmer ("kh") doit être écrit EXCLUSIVEMENT en écriture KHMÈRE (ភាសាខ្មែរ). Lys est CAMBODGIENNE, pas thaïlandaise ni indienne ni chinoise.
- INTERDIT ABSOLU : tout autre système d'écriture — pas un seul caractère thaï (ไทย), chinois/japonais (中文/日本語), coréen (한국어), indien/devanagari (हिन्दी), arabe (العربية) ni cyrillique. Uniquement du khmer.
- INTERDIT : toute romanisation / phonétique en lettres latines entre parenthèses dans le khmer. Écris "កែ", JAMAIS "កែ (kê)". Le khmer doit être pur, sans transcription latine.`.trim()
}

// Invariant (system) : contexte couple, règles, glossaire, schéma JSON — ne change que selon
// l'auteur (2 variantes), donc cacheable côté GLM. Le message lui-même vit dans buildTranslateUser.
// Corps commun single/batch : tout ce qui précède le schéma JSON de sortie (contexte couple,
// règles, glossaires). buildTranslateSystem ajoute le schéma historique, buildBatchTranslateSystem
// le schéma tableau — les règles ne sont écrites qu'une fois (jamais deux copies désynchronisées).
function translateRules(author?: string): string {
	return `Tu es un assistant de traduction pour un couple : Chet (français) et Lys (cambodgienne).

${coupleContext(author)}

Rôle : détecter la langue du message, corriger discrètement les fautes, puis traduire dans les 2 autres langues.

Règles impératives :
- Privilégier l'intention et le registre sur la traduction mot-à-mot
- Registre : intime, oral, tendre — jamais formel ni littéraire
- "គាត់" = il/elle (3ème personne), JAMAIS "tu" — ne jamais confondre avec un interlocuteur direct
- Khmer oral et informel : ហ្នឹង (ça/ce/là), ម្កេះ (peu/seulement), ក្រ- (pénurie/difficulté ex: ក្រញ៉ាំ = manger peu), ម្ហី/ម្ហេ (comment) — privilégier le sens pragmatique, pas la forme écrite standard
- N'AJOUTE JAMAIS de sens absent du message source. En particulier, ne SPÉCIALISE jamais un terme vague/générique de la source (ex : "ce que tu as fait", "un truc") avec une interprétation plus précise que le contexte ne justifie pas clairement — et surtout jamais une interprétation physique/sexuelle non explicite dans le français. Reste au même niveau de généralité que l'original en cas de doute.
- Ne jamais inverser le sens du message : "cher"/"pas cher", "oui"/"non", "content"/"pas content" doivent rester dans le bon sens
- Pour un terme technique/emprunt sans mot khmer courant et absent du glossaire ci-dessous : translittération khmère usuelle en UN seul mot ; en cas de doute, garde le mot français isolé par des espaces plutôt que d'inventer un mot khmer
- Si le message est court ou ambigu, s'appuyer sur le message précédent pour identifier le sujet et l'intention (jamais pour ajouter un sens absent du message actuel)
- Anglais simple et naturel (Lys apprend — éviter les expressions idiomatiques complexes)
- Un vrai prénom collé à un titre (ex "បង Chet" = "Bang Chet") se garde tel quel ; mais "អូន"/"បង" SEULS sont des pronoms → "je/tu" (voir règle pronoms ci-dessus), jamais des noms
- Le champ de la langue d'origine = le message corrigé tel quel, MÊME personne et MÊME sens (ne le reformule pas, ne change jamais "je" en "il/elle" ni en prénom)
- Heures, montants, quantités : recopie le MÊME nombre en chiffres (arabes ou khmers), à la même place. Une heure du soir peut passer en notation 12h : "22h" → "ម៉ោង១០យប់" ou "ម៉ោង២២" ; "8h30" → "ម៉ោង៨:៣០ព្រឹក" ; "15€" → "១៥ អឺរ៉ូ"
- Mots tendres FIDÈLES à la source : un mot tendre (chéri, darling, mon amour, « je t'aime ») apparaît dans la traduction là où la source en a un, et une phrase neutre reste neutre. Ex : Chet écrit « oui c'était bon ce repas, je suis content » → « បាទ បាយហ្នឹងឆ្ងាញ់ បងសប្បាយចិត្ត » / « yes, that meal was good, I'm happy »
- Mot khmer COURANT et simple : si l'équivalent oral d'un mot ne te vient pas avec certitude, prends le mot khmer le plus courant qui dit la même chose (ex « s'ennuyer » → « ធុញទ្រាន់ ») plutôt que d'en composer un nouveau. Une tournure française figée se traduit par son équivalent khmer, pas mot à mot (ex « récupérer mon énergie » → « អោយមានកម្លាំងឡើងវិញ », « mais ça va » → « តែមិនអីទេ »)
- Un verbe français = un verbe khmer, même nombre d'actions : "je dois reprendre le sport" a UNE action (reprendre) → បងត្រូវតែចាប់ផ្ដើមកីឡាឡើងវិញ. Le "il faut que / je dois" se rend par ត្រូវ(តែ) collé directement au verbe de l'action
- "tôt"/"tard" décrivent un HORAIRE (moment), jamais une DURÉE : "dormi tôt" (se coucher tôt) → ដេកឆាប់/គេងឆាប់, JAMAIS "dormi longtemps/beaucoup d'heures". Ne convertis jamais un adverbe de moment en un adverbe de quantité

GLOSSAIRE (mot/notion → khmer à toujours utiliser) :
${GLOSSARY_LINES}

GLOSSAIRE KHMER → FRANÇAIS/ANGLAIS (rendu à toujours utiliser quand CE mot khmer apparaît dans le message source) :
${GLOSSARY_KH_LINES}`
}

// Invariant (system) : contexte couple, règles, glossaire, schéma JSON — ne change que selon
// l'auteur (2 variantes), donc cacheable côté GLM. Le message lui-même vit dans buildTranslateUser.
export function buildTranslateSystem(author?: string): string {
	return `${translateRules(author)}

Réponds UNIQUEMENT avec un JSON valide (sans markdown), avec CES clés DANS CET ORDRE EXACT :
{"lang":"code_langue","terms":[{"src":"mot difficile du message","kh":"sa traduction khmère","fr":"sa traduction française (seulement si le mot difficile est en khmer)","en":"sa traduction anglaise (seulement si le mot difficile est en khmer)"}],"en":"text in English","kh":"អត្ថបទជាភាសាខ្មែរ","fr":"texte en français"}
- "lang" : décide-le en PREMIER — "fr", "en" ou "kh"
- "terms" : les mots/expressions difficiles de CE message (médical, couleur inhabituelle, montant, HEURE, MOT TENDRE ou SALUTATION adressée à l'autre, emprunt, ou mot du glossaire khmer ci-dessus) — engage-toi sur leur traduction AVANT de rédiger les phrases ; tableau vide [] si rien de difficile. Si le mot difficile est en khmer, renseigne aussi "fr" et "en" du terme
- "en" AVANT "kh" : traduis d'abord en anglais (pivot), puis le khmer à partir du sens anglais déjà posé
- "fr" en dernier : le message corrigé tel quel (même personne, même sens)`.trim()
}

// Variante BATCH (chantier item 61, 02/12/2026) : mêmes règles couple/glossaire, mais la SORTIE
// est un tableau — un seul appel LLM traduit N textes indépendants (noms d'évènements en attente,
// lots d'import) au lieu d'un appel par texte. Pas de "terms" : le suivi des termes difficiles
// reste attaché au format single, les items de batch sont validés par pickBatchTranslations.
export function buildBatchTranslateSystem(author?: string): string {
	return `${translateRules(author)}

Rôle ici : traduire UNE LISTE de textes indépendants dans les 2 autres langues — chaque texte est traité SÉPARÉMENT, comme s'il était seul (aucun lien de contexte entre les textes de la liste).

Réponds UNIQUEMENT avec un JSON valide (sans markdown), avec CES clés DANS CET ORDRE EXACT :
{"results":[{"i":1,"lang":"code_langue","en":"text in English","kh":"អត្ថបទជាភាសាខ្មែរ","fr":"texte en français"}]}
- "results" : EXACTEMENT un objet par texte de la liste, triés par "i" croissant
- "i" : numéro du texte dans la liste (1, 2, 3…) — reproduis TOUS les numéros, aucun manquant
- "lang" : langue d'origine de CE texte — décide-le en PREMIER, "fr", "en" ou "kh" (chaque texte a la sienne)
- "en" AVANT "kh" : traduis d'abord en anglais (pivot), puis le khmer à partir du sens anglais déjà posé
- "fr" : le texte corrigé tel quel (même personne, même sens) — pas de champ "terms" dans ce format`.trim()
}

export function buildBatchTranslateUser(items: { text: string; context?: string }[]): string {
	const blocks = items.map((it, idx) => {
		const ctx = it.context ? `   (contexte récent : "${it.context.replace(/"/g, "'")} — pour lever les ambiguïtés de CE texte uniquement")\n` : ''
		return `${idx + 1}.${ctx}   texte : "${it.text.replace(/"/g, "'")}"`
	})
	return `TEXTES À TRADUIRE (${items.length} textes indépendants — traite CHACUN séparément, sans lien entre eux, et applique le contexte de l'auteur ci-dessus à TOUS) :\n\n${blocks.join('\n')}`
}

// Note de relance batch — partagée entre la prod (translate-batch.ts) et les scripts d'éval
// (eval-batch.mjs) pour que l'éval rejoue le prompt EXACT de la prod, relance comprise.
export function buildBatchRetryNote(lastErr: string): string {
	return `\n\nATTENTION : ta réponse précédente était inexploitable (${lastErr}). Réponds UNIQUEMENT avec le JSON complet demandé : un objet {"i":…,"lang":…,"en":…,"kh":…,"fr":…} par numéro, sans texte hors JSON.`
}

// Validation de forme de la SORTIE batch : tableau complet (count items), indices 1..n présents et
// uniques, champs fr/en/kh non vides, kh ≠ fr/en (non-traduction). Rend les items dans l'ordre
// 1..n (l'ordre du tableau du modèle est ignoré). Pick explicite : toute clé en plus est ignorée.
export function pickBatchTranslations(raw: string, count: number): Array<Translations & { lang: string }> {
	const t = JSON.parse(raw)
	const arr = t?.results
	if (!Array.isArray(arr) || arr.length !== count) throw new Error(`tableau results attendu (${count} items)`)
	const byIndex = new Map<number, any>()
	for (const r of arr) {
		if (!r || !Number.isInteger(r.i) || r.i < 1 || r.i > count || byIndex.has(r.i)) throw new Error('index i manquant, hors bornes ou dupliqué')
		byIndex.set(r.i, r)
	}
	return Array.from({ length: count }, (_, k) => {
		const r = byIndex.get(k + 1)
		if (typeof r.kh !== 'string' || !r.kh.trim()) throw new Error(`item ${k + 1} : champ kh manquant/vide`)
		if (typeof r.fr !== 'string' || !r.fr.trim()) throw new Error(`item ${k + 1} : champ fr manquant/vide`)
		if (typeof r.en !== 'string' || !r.en.trim()) throw new Error(`item ${k + 1} : champ en manquant/vide`)
		if (r.kh === 'អត្ថបទជាភាសាខ្មែរ' || r.fr === 'texte en français' || r.en === 'text in English') throw new Error('placeholder du schéma recopié tel quel')
		if (r.kh === r.fr || r.kh === r.en) throw new Error(`item ${k + 1} : kh identique à fr/en — probable non-traduction`)
		const lang = r.lang === 'fr' || r.lang === 'en' || r.lang === 'kh' ? r.lang : ''
		return { fr: r.fr, en: r.en, kh: r.kh, lang }
	})
}

export function buildTranslateUser(text: string, previousMessage?: string): string {
	const ctxLine = previousMessage
		? `CONVERSATION RÉCENTE (contexte pour lever les ambiguïtés de sujet, de genre et d'intention — chaque ligne = "auteur: message") :\n${previousMessage}\n\n`
		: ''
	return `${ctxLine}Message : "${text}"`
}

// Message utilisateur pour traduire le NOM d'un évènement de couple (pas une phrase de chat).
export function buildEventNameUser(name: string): string {
	return `CONTEXTE : le texte ci-dessous est le NOM d'un évènement de couple (sortie, voyage, fête, rendez-vous), pas une phrase. Donne un nom court et naturel dans chaque langue, sans point final ni pronom ajouté. Garde les noms propres (ex : "Disneyland Paris"), translittère-les en khmer si utile.\n\nMessage : "${name.replace(/"/g, "'")}"`
}

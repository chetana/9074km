#!/usr/bin/env node --experimental-strip-types
/**
 * Éval de BASELINE des traductions du couple — rejouable en une commande, rapport JSON + MD.
 * Répond à la question « est-ce que la qualité/coste/latence a dérivé depuis la dernière semaine ? »
 * avec les DEUX moteurs de la chaîne de prod : GLM-5.3-flash (moteur principal, via OpenCode Go —
 * CLINE_API_KEY absent localement) et gemini-2.5-flash-lite (fallback Vertex, celui du path fort
 * historique et de la génération de leçons).
 *
 * Mêmes garanties que eval-translate.mjs / bench-gemini-models.mjs :
 *  - le prompt système est IMPORTÉ de src/lib/server/khmer-guards.ts (jamais une copie),
 *  - les cas viennent de scripts/translate-cases.mjs (régression + protocole pronoms),
 *  - la validation est celle de la prod : pickTranslation (forme) + la chaîne d'escalade
 *    suspectKhmerIssue de translateWithEscalation (foreign_script, glued_latin, khmer_ratio,
 *    too_short, repetition, fr_en_identical, glossary_miss, number_drift, tenderness_added,
 *    pronoun_swapped) + termsEchoed + le check propre à chaque cas.
 *
 * Usage :
 *   node --experimental-strip-types scripts/eval-baseline.mjs                  # tous les cas, 1 essai
 *   node --experimental-strip-types scripts/eval-baseline.mjs --runs 2         # 2 essais par cas
 *   node --experimental-strip-types scripts/eval-baseline.mjs --limit 24       # 24 premiers cas seulement
 *   node --experimental-strip-types scripts/eval-baseline.mjs --out evals      # dossier des rapports
 *
 * Sortie : <out>/baseline-<date>.json (détail complet) + <out>/baseline-<date>.md (compact).
 * Lecture seule S3/DB — coûte de vrais appels (GLM : abonnement Go ; Gemini : ~2-3 ¢ pour
 * 59 cas × 2 modèles). Jamais en CI. Exit 1 si au moins un échec (cas ou technique).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { execSync } from 'child_process'
import { createSign } from 'crypto'
import { pathToFileURL } from 'node:url'
import {
	buildTranslateSystem, buildTranslateUser, cleanKhmer, GLM_ADAPT, detectIsChet, translateBudget, pickTranslation,
	termsEchoed, suspectKhmerIssue, looksTruncatedJson,
} from '../src/lib/server/khmer-guards.ts'
import { REGRESSION_CASES, PRONOUN_CASES } from './translate-cases.mjs'

const CASES = [...REGRESSION_CASES, ...PRONOUN_CASES]

const ENV = Object.fromEntries(
	readFileSync(new URL('../.env', import.meta.url), 'utf8')
		.split('\n').filter(l => l.includes('=') && !l.startsWith('#')).map(l => {
			const i = l.indexOf('=')
			return [l.slice(0, i).trim(), l.slice(i + 1).trim()]
		})
)

// ── GLM-5.3-flash — moteur principal de prod. Localement : OpenCode Go (OPENCODE_API_KEY) ;
//    si une clé ClinePass traîne, même endpoint que la prod. Coût marginal ~0 (abonnement).
//    Repli : la clé la plus récente du secret store OpenCode local (~/.local/share/opencode/auth.json,
//    entrée « opencode-go ») — le .env peut contenir une clé expirée (vu le 02/12/2026). ──
// Exporté pour eval-batch.mjs (batch des traductions) : un seul endroit pour la clé, les retries
// et le format d'appel — jamais une copie désynchronisée.
function localOpencodeGoKey() {
	try {
		const e = JSON.parse(readFileSync(`${process.env.HOME}/.local/share/opencode/auth.json`, 'utf8'))['opencode-go']
		return typeof e === 'string' ? e : (e?.key ?? e?.apikey ?? e?.access_token ?? '')
	} catch { return '' }
}
const CLINE_KEY = process.env.CLINE_API_KEY || ENV.CLINE_API_KEY
const viaCline = !!CLINE_KEY
const GO_KEYS = [ENV.OPENCODE_API_KEY, localOpencodeGoKey()].filter(Boolean)
let goKeyIdx = 0
export async function callGlm(system, user) {
	const t0 = Date.now()
	for (const withEffort of [true, false]) {
		const body = {
			model: viaCline ? 'cline-pass/glm-5.3-flash' : 'glm-5.3-flash', stream: false,
			messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
			temperature: 0.2, max_tokens: 2048,
		}
		if (withEffort) body.reasoning_effort = 'low'
		const r = await fetch(viaCline ? 'https://api.cline.bot/api/v1/chat/completions' : 'https://opencode.ai/zen/go/v1/chat/completions', {
			method: 'POST', signal: AbortSignal.timeout(90000),
			headers: { Authorization: `Bearer ${viaCline ? CLINE_KEY : GO_KEYS[goKeyIdx]}`, 'Content-Type': 'application/json', 'x-opencode-session': 'lys-eval-baseline' },
			body: JSON.stringify(body),
		}).catch(e => ({ ok: false, status: 0, json: async () => ({ error: { message: String(e) } }) }))
		const d = await r.json().catch(() => ({}))
		// clé expirée → essaie la clé suivante du secret store local (une fois par run)
		if (!viaCline && r.status === 401 && goKeyIdx < GO_KEYS.length - 1) { goKeyIdx++; return callGlm(system, user) }
		if (!r.ok && !(r.status === 400 && withEffort)) return { err: `[ERR ${r.status} ${JSON.stringify(d?.error ?? d).slice(0, 120)}]`, ms: Date.now() - t0 }
		if (r.ok) {
			const c = d?.data?.choices?.[0]?.message?.content ?? d?.choices?.[0]?.message?.content ?? ''
			const raw = c.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
			const u = d?.usage ?? {}
			// Cache du prompt côté provider (transparent) : format OpenAI-compatible
			// (prompt_tokens_details.cached_tokens, fallback prompt_cache_hit_tokens). Pas
			// d'action possible côté client — mesuré pour documenter (item 61, chantier 3).
			const tcached = u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens ?? 0
			return { raw, ms: Date.now() - t0, tin: u.prompt_tokens ?? 0, tout: u.completion_tokens ?? 0, tcached }
		}
	}
}

// ── gemini-2.5-flash-lite via Vertex — fallback historique, mêmes paramètres que la prod
//    (température 0.2, thinkingBudget 0, budget = translateBudget(text, 4)) ──
const PROJECT = ENV.VERTEX_PROJECT_ID ?? 'cykt-399216'
const LOCATION = ENV.VERTEX_LOCATION ?? 'us-central1'
function parseServiceAccountJson(raw) {
	let fixed = '', inString = false, i = 0
	while (i < raw.length) {
		if (inString && raw[i] === '\\') { fixed += raw[i++]; if (i < raw.length) fixed += raw[i++]; continue }
		if (!inString && raw[i] === '\\' && raw[i + 1] === 'n') { i += 2; continue }
		if (inString && raw[i] === '"') inString = !inString
		fixed += raw[i++]
	}
	const c = JSON.parse(fixed)
	c.private_key = c.private_key.replace(/\\n/g, '\n').trim() + '\n'
	c.client_email = c.client_email.trim()
	// Le PEM sort parfois tout sur une ligne (échappement .env) → OpenSSL/Node 22 refuse le signe.
	// On reconstruit le corps en lignes de 64 caractères (format PEM standard), idempotent.
	const body = c.private_key.replace(/-----(?:BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '')
	c.private_key = `-----BEGIN PRIVATE KEY-----\n${body.replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`
	return c
}
export async function getAccessToken() {
	const c = parseServiceAccountJson(ENV.GCS_SERVICE_ACCOUNT_JSON)
	const now = Math.floor(Date.now() / 1000)
	const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
	const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: c.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`
	const sig = createSign('RSA-SHA256').update(unsigned).sign(c.private_key, 'base64url')
	const r = await fetch('https://oauth2.googleapis.com/token', {
		method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
	})
	return (await r.json()).access_token
}
export async function callGemini(token, model, system, user, budget) {
	const t0 = Date.now()
	const url = `https://${LOCATION}-aiplatform.googleapis.com/v1/projects/${PROJECT}/locations/${LOCATION}/publishers/google/models/${model}:generateContent`
	for (let attempt = 0; attempt < 3; attempt++) {
		const r = await fetch(url, {
			method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({
				systemInstruction: { parts: [{ text: system }] },
				contents: [{ role: 'user', parts: [{ text: user }] }],
				generationConfig: { temperature: 0.2, maxOutputTokens: budget, thinkingConfig: { thinkingBudget: 0 } },
			}),
		}).catch(e => ({ ok: false, status: 0, json: async () => ({ error: { message: String(e) } }) }))
		const d = await r.json().catch(() => ({}))
		if (r.status === 429 && attempt < 2) { await new Promise(res => setTimeout(res, 4000 * (attempt + 1))); continue }
		if (!r.ok) return { err: `${r.status} ${(d?.error?.message ?? '').slice(0, 120)}`, ms: Date.now() - t0 }
		const cand = d?.candidates?.[0]
		if (cand?.finishReason === 'MAX_TOKENS' && budget < 8192) { budget = Math.min(8192, budget * 2); continue }
		const raw = (cand?.content?.parts?.[0]?.text ?? '').replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
		const u = d?.usageMetadata ?? {}
		// Caching implicite (doc Vertex) : cachedContentTokenCount = tokens d'entrée servis depuis
		// le cache (remise 90 % sur les 2.5). L'appel 1 peupfle le cache, les suivants le servent.
		return { raw, finish: cand?.finishReason, ms: Date.now() - t0, tin: u.promptTokenCount ?? 0, tout: u.candidatesTokenCount ?? 0, tcached: u.cachedContentTokenCount ?? 0 }
	}
	return { err: '429 persistant', ms: Date.now() - t0 }
}

// ── validation : exactement la chaîne de décision de prod ──
// Exporté pour eval-batch.mjs : la comparaison batch ↔ baseline doit utiliser la MÊME chaîne.
export function score(caseDef, res) {
	const isChet = detectIsChet(caseDef.author)
	let t
	try { t = pickTranslation(res.raw) } catch (e) {
		// JSON tronqué classé à part : budget de sortie dépassé (MAX_TOKENS/coupure), pas une
		// hallucination — l'escalade existe déjà via ce throw, la raison ne sert qu'au rapport.
		const trunc = looksTruncatedJson(res.raw) ? 'json_truncated' : ''
		return { shapeErr: `forme: ${e.message}${trunc ? ` [${trunc}]` : ''}`, caseOk: false, suspect: trunc || null, escalade: true, flags: {} }
	}
	t.kh = cleanKhmer(t.kh)
	// Même chaîne que la prod (suspectKhmerIssue, khmer-guards.ts) : garde-fous renforcés du
	// 02/12/2026 inclus (ratio khmer, sortie trop courte, répétitions, fr==en).
	const suspect = suspectKhmerIssue(caseDef.text, t, isChet)
	const termsMiss = !termsEchoed(t, caseDef.text)
	const flags = {}
	if (suspect) flags[suspect] = true
	if (termsMiss) flags.terms = true
	const caseOk = caseDef.check(t.kh, caseDef.text) && (caseDef.checkFrEn ? caseDef.checkFrEn(t.fr, t.en) : true)
	return { t, suspect, termsMiss, flags, caseOk, escalade: !!suspect || termsMiss, guardsOk: !suspect && !termsMiss }
}

// ── $ / million de tokens (entrée, sortie) — gemini-2.5-flash-lite, grille Vertex. GLM :
//    abonnement OpenCode Go/ClinePass, coût marginal 0. Prix Gemini valable jusqu'au 31/12/2026,
//    ×2 au 01/01/2027 (mail Google du 12/09/2026) — la dérive à surveiller. ──
const PRICES = { 'gemini-2.5-flash-lite': [0.10, 0.40] }

async function evalModel(model, provider, token, cases, runs) {
	const rows = []
	let keyDead = false // 401 api_key_expired : inutile de brûler un appel par cas
	for (const c of cases) {
		const system = `${buildTranslateSystem(c.author)}\n\n${GLM_ADAPT}`
		const user = buildTranslateUser(c.text, c.context)
		for (let run = 1; run <= runs; run++) {
			if (keyDead) { rows.push({ model, case: c.name, author: c.author, run, ms: 0, tin: 0, tout: 0, error: 'api_key_expired (clé OpenCode Go expirée — appel non envoyé)', caseOk: false, escalade: true, guardsOk: false }); continue }
			const res = provider === 'glm' ? await callGlm(system, user) : await callGemini(token, model, system, user, translateBudget(c.text, 4))
			const row = { model, case: c.name, author: c.author, run, ms: res.ms ?? 0, tin: res.tin ?? 0, tout: res.tout ?? 0, tcached: res.tcached ?? 0 }
			if (/api_key_expired/.test(res.err ?? '')) keyDead = true
			if (res.err) { rows.push({ ...row, error: res.err, caseOk: false, escalade: true, guardsOk: false }); continue }
			const s = score(c, res)
			rows.push({ ...row, ...s, kh: s.t?.kh, fr: s.t?.fr, en: s.t?.en })
		}
	}
	return rows
}

const pct = (n, d) => d ? `${Math.round(100 * n / d)} %` : '—'
export const pctl = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))] }

// Importé comme module (eval-batch.mjs) → ne JAMAIS exécuter l'éval, ne fournir que les helpers.
const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {

const args = process.argv.slice(2)
const opt = (name, dflt) => { const i = args.indexOf(name); return i === -1 ? dflt : args[i + 1] }
const runs = parseInt(opt('--runs', '1'), 10)
const limit = parseInt(opt('--limit', '0'), 10)
const outDir = opt('--out', 'evals')
const cases = limit > 0 ? CASES.slice(0, limit) : CASES

const MODELS = [
	{ model: 'glm-5.3-flash', provider: 'glm', label: 'GLM-5.3-flash (OpenCode Go — moteur principal)' },
	{ model: 'gemini-2.5-flash-lite', provider: 'vertex', label: 'gemini-2.5-flash-lite (Vertex — fallback)' },
]

console.log(`${MODELS.length} modèles × ${cases.length} cas × ${runs} essai(s) = ${MODELS.length * cases.length * runs} appels LLM réels\n`)
const token = MODELS.some(m => m.provider === 'vertex') ? await getAccessToken() : undefined
const all = (await Promise.all(MODELS.map(m => evalModel(m.model, m.provider, token, cases, runs)))).flat()

const commit = (() => { try { return execSync('git rev-parse --short HEAD', { cwd: new URL('..', import.meta.url) }).toString().trim() } catch { return '?' } })()
const date = new Date().toISOString().slice(0, 10)

const summary = MODELS.map(m => {
	const r = all.filter(x => x.model === m.model)
	const ok = r.filter(x => !x.error)
	const regr = r.filter(x => REGRESSION_CASES.some(c => c.name === x.case))
	const pron = r.filter(x => PRONOUN_CASES.some(c => c.name === x.case))
	const price = PRICES[m.model]
	const avg = k => ok.length ? ok.reduce((s, x) => s + x[k], 0) / ok.length : 0
	// $/1000 messages. Deux comptabilités (item 61, chantier 3 — cache implicite Gemini, remise
	// 90 % sur les tokens d'entrée servis depuis le cache) :
	//  - costPer1000 : SANS cache (comptabilité historique — avant),
	//  - costPer1000Cache : AVEC cache, calculé appel par appel (cached tokens à 10 % du prix
	//    d'entrée) — le "après". GLM : abonnement, coût marginal 0 dans les deux cas.
	const rowCost = x => price ? (((x.tin - x.tcached) * price[0] + x.tcached * price[0] * 0.1 + x.tout * price[1]) / 1000) : null
	const cost = price ? ((avg('tin') * price[0] + avg('tout') * price[1]) / 1000) : null
	const costCache = ok.length && price ? ok.reduce((s, x) => s + rowCost(x), 0) / ok.length : null
	const cacheHit = ok.length ? avg('tcached') / Math.max(1, avg('tin')) : 0
	return {
		model: m.model, provider: m.provider, label: m.label,
		appels: r.length, erreurs: r.filter(x => x.error).length,
		casOk: r.filter(x => x.caseOk).length,
		guardsOk: ok.filter(x => x.guardsOk).length,
		escalades: ok.filter(x => x.escalade).length,
		regression: `${regr.filter(x => x.caseOk).length}/${regr.length}`,
		pronoms: `${pron.filter(x => x.caseOk).length}/${pron.length}`,
		msAvg: Math.round(avg('ms')), msP50: pctl(r.map(x => x.ms), 50), msP95: pctl(r.map(x => x.ms), 95),
		tokIn: Math.round(avg('tin')), tokOut: Math.round(avg('tout')),
		tokCached: Math.round(avg('tcached')), cacheHit,
		costPer1000: cost, costPer1000Cache: costCache,
	}
})

// ── rapport MD compact ──
const lines = [
	`# Éval traductions lys — baseline ${date}`,
	'',
	`- Commit : \`${commit}\` · ${cases.length} cas (${REGRESSION_CASES.length} régression + ${PRONOUN_CASES.length} pronoms) × ${runs} essai(s) × ${MODELS.length} modèles`,
	'- Prompt importé de `khmer-guards.ts` (prompt prod réel) · cas de `scripts/translate-cases.mjs`',
	'- « Escalades » = sorties que la prod aurait renvoyées à Gemini (la chaîne suspectKhmerIssue de `translateWithEscalation` + termsEchoed)',
	'- « Cache hit » = usage.cachedContentTokenCount / promptTokenCount (Gemini, remise 90 %) ou usage.prompt_tokens_details.cached_tokens (GLM, transparent) — implicit caching actif par défaut, plancher 2 048 tokens',
	'- Prix Vertex gemini-2.5-flash-lite ×2 au 01/01/2027 — à rejouer avant cette date pour mesurer la dérive',
	'',
	'| modèle | cas OK | prod OK (sans escalade) | escalades | régression | pronoms | erreurs | latence p50/p95 | tok in/out | cache hit | $ / 1000 msg |',
	'|---|---|---|---|---|---|---|---|---|---|---|',
]
for (const s of summary) {
	const costCell = s.costPer1000Cache != null
		? `$${s.costPer1000Cache.toFixed(2)} (cache ; sans : $${s.costPer1000.toFixed(2)})`
		: 'abonnement (0 marginal)'
	lines.push(`| ${s.model} | ${s.casOk}/${s.appels} (${pct(s.casOk, s.appels)}) | ${s.guardsOk}/${s.appels} (${pct(s.guardsOk, s.appels)}) | ${s.escalades}/${s.appels} | ${s.regression} | ${s.pronoms} | ${s.erreurs} | ${s.msP50} ms / ${s.msP95} ms | ${s.tokIn}/${s.tokOut} | ${pct(s.tokCached, s.tokIn)} (${s.tokCached}) | ${costCell} |`)
}
const fails = all.filter(x => !x.caseOk)
if (fails.length) {
	lines.push('', `## Échecs (${fails.length})`, '')
	for (const f of fails) {
		const why = f.error ?? (f.shapeErr ?? [f.suspect, f.termsMiss && 'terms', !f.caseOk && 'cas'].filter(Boolean).join('+'))
		lines.push(`- **${f.model}** ${f.case.slice(0, 70)} — [${why}]${f.kh ? ` kh: \`${f.kh.slice(0, 80)}\`` : ''}${f.en && !f.caseOk ? ` en: "${String(f.en).slice(0, 80)}"` : ''}`)
	}
}
lines.push('', '## Pour rejouer', '', '```bash', 'heavy node -- bash -c \'node --experimental-strip-types scripts/eval-baseline.mjs --runs 1\'', '```', '')

mkdirSync(outDir.startsWith('/') ? outDir : new URL(`../${outDir}/`, import.meta.url), { recursive: true })
const base = outDir.startsWith('/') ? outDir + '/' : new URL(`../${outDir}/`, import.meta.url).pathname
writeFileSync(base + `baseline-${date}.json`, JSON.stringify({ date, commit, cases: cases.length, runs, summary, rows: all }, null, 2))
writeFileSync(base + `baseline-${date}.md`, lines.join('\n'))

// ── affichage console ──
console.log('modèle'.padEnd(24) + 'cas OK   prod OK  escal.  régr.   pronoms  erreurs  latence p50/p95   cache hit   $/1000 msg')
for (const s of summary) {
	console.log([
		s.model.padEnd(24),
		`${s.casOk}/${s.appels}`.padStart(7),
		`${s.guardsOk}/${s.appels}`.padStart(8),
		`${s.escalades}`.padStart(7),
		s.regression.padStart(6),
		s.pronoms.padStart(8),
		String(s.erreurs).padStart(7),
		`${s.msP50} ms / ${s.msP95} ms`.padStart(19),
		pct(s.tokCached, s.tokIn).padStart(11),
		`  ${s.costPer1000Cache != null ? '$' + s.costPer1000Cache.toFixed(2) + ' (cache)' : 'abonnement'}`,
	].join(' '))
}
const fails2 = all.filter(x => !x.caseOk)
if (fails2.length) {
	console.log(`\nÉchecs (${fails2.length}) :`)
	for (const f of fails2.slice(0, 30)) {
		const why = f.error ?? (f.shapeErr ?? [f.suspect, f.termsMiss && 'terms', !f.caseOk && 'cas'].filter(Boolean).join('+'))
		console.log(`  ${f.model.padEnd(22)} ${f.case.slice(0, 55).padEnd(55)} [${why}]${f.kh ? `\n      kh: ${f.kh}` : ''}`)
	}
	if (fails2.length > 30) console.log(`  … et ${fails2.length - 30} autres`)
}
console.log(`\nRapport : ${outDir}/baseline-${date}.md`)
process.exit(fails2.length === 0 ? 0 : 1)

} // fin isMain

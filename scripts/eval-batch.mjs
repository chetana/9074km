#!/usr/bin/env node --experimental-strip-types
/**
 * Éval BATCH des traductions (chantier item 61, 02/12/2026) — prouve que regrouper N textes par
 * appel LLM ne dégrade pas la qualité, et mesure le gain d'appels.
 *
 * Principe : les 59 cas de scripts/translate-cases.mjs partent en LOTS par auteur (Chet/Lys —
 * les règles de pronom បង/អូน sont par auteur, on ne mélange JAMAIS les auteurs dans un lot)
 * avec le prompt batch de PROD importé de khmer-guards.ts (buildBatchTranslateSystem/User +
 * buildBatchRetryNote). Chaque item est scoré avec la MÊME chaîne que la baseline (score de
 * eval-baseline.mjs : pickTranslation + les 6 raisons d'escalade + le check du cas).
 *
 * Différences assumées avec le format single : pas de champ "terms" dans le schéma batch
 * (l'engagement sur les termes difficiles reste propre au format single), donc la métrique
 * comparable est « cas OK » (le check du cas + checkFrEn) et le taux de suspects, pas « prod OK
 * sans escalade » qui inclut termsEchoed.
 *
 * Usage :
 *   node --experimental-strip-types scripts/eval-batch.mjs                     # tous les cas
 *   node --experimental-strip-types scripts/eval-batch.mjs --batch-size 5      # taille des lots
 *   node --experimental-strip-types scripts/eval-batch.mjs --limit 10          # 10 premiers cas
 *   node --experimental-strip-types scripts/eval-batch.mjs --baseline evals/baseline-2026-12-02.json
 *
 * Sortie : evals/batch-<date>.json + .md. Coûte de vrais appels GLM (abonnement — ~12 appels pour
 * 59 cas au lieu de 59). Exit 1 si cas OK < baseline − 2 pts (ou --min si pas de baseline).
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'fs'
import { execSync } from 'child_process'
import { pathToFileURL } from 'node:url'
import {
	buildBatchTranslateSystem, buildBatchTranslateUser, buildBatchRetryNote,
	pickBatchTranslations, cleanKhmer, GLM_ADAPT,
} from '../src/lib/server/khmer-guards.ts'
import { REGRESSION_CASES, PRONOUN_CASES } from './translate-cases.mjs'
import { callGlm, score } from './eval-baseline.mjs'

const CASES = [...REGRESSION_CASES, ...PRONOUN_CASES]

const args = process.argv.slice(2)
const opt = (name, dflt) => { const i = args.indexOf(name); return i === -1 ? dflt : args[i + 1] }
const BATCH_SIZE = Math.max(2, parseInt(opt('--batch-size', '5'), 10))
const limit = parseInt(opt('--limit', '0'), 10)
const outDir = opt('--out', 'evals')
const cases = limit > 0 ? CASES.slice(0, limit) : CASES

// ── baseline de référence : le dernier evals/baseline-*.json (rows du modèle glm) ──
function findBaseline() {
	const dir = new URL(`../${outDir}/`, import.meta.url).pathname
	try {
		const files = readdirSync(dir).filter(f => f.startsWith('baseline-') && f.endsWith('.json')).sort()
		return files.length ? dir + files[files.length - 1] : null
	} catch { return null }
}
const baselinePath = opt('--baseline', '') || findBaseline()
let baseline = null
if (baselinePath) {
	const j = JSON.parse(readFileSync(baselinePath, 'utf8'))
	baseline = j.summary.find(s => s.model === 'glm-5.3-flash') ?? null
}

// ── lots : même auteur uniquement (les pronoms bang/oun sont par auteur) ──
const chunk = (arr, n) => {
	const out = []
	for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
	return out
}
const byAuthor = new Map()
for (const c of cases) {
	const k = c.author ?? '∅'
	if (!byAuthor.has(k)) byAuthor.set(k, [])
	byAuthor.get(k).push(c)
}
const batches = []
for (const [author, group] of byAuthor) for (const b of chunk(group, BATCH_SIZE)) batches.push({ author, cases: b })

console.log(`${cases.length} cas → ${batches.length} appels batch (au lieu de ${cases.length} en single) · taille max ${BATCH_SIZE}\n`)

// ── exécution : prompt batch de PROD, relances comprises (même politique que translate-batch.ts) ──
const BATCH_RETRIES = 2
const rows = []
let calls = 0
for (const b of batches) {
	const system = `${buildBatchTranslateSystem(b.author)}\n\n${GLM_ADAPT}`
	const user0 = buildBatchTranslateUser(b.cases.map(c => ({ text: c.text, context: c.context })))
	const t0 = Date.now()
	let res = null, lastErr = ''
	for (let attempt = 0; attempt <= BATCH_RETRIES; attempt++) {
		res = await callGlm(system, attempt === 0 ? user0 : user0 + buildBatchRetryNote(lastErr))
		calls++
		if (res.err) { lastErr = `appels API: ${res.err}`; continue }
		try { pickBatchTranslations(res.raw, b.cases.length); break }
		catch (e) { lastErr = String(e.message ?? e).slice(0, 120); res = { ...res, err: `forme: ${lastErr}` } }
	}
	const ms = Date.now() - t0
	if (res.err) {
		console.warn(`lot (${b.cases.length} cas) échoué : ${res.err}`)
		for (const c of b.cases) rows.push({ model: 'glm-5.3-flash', case: c.name, author: c.author, ms, tin: res.tin ?? 0, tout: res.tout ?? 0, error: res.err, caseOk: false, escalade: true, guardsOk: false })
		continue
	}
	const items = pickBatchTranslations(res.raw, b.cases.length)
	b.cases.forEach((c, i) => {
		// score() attend {raw} au format single : on retire l'index "i" (ignoré par pickTranslation)
		const s = score(c, { raw: JSON.stringify({ lang: items[i].lang, en: items[i].en, kh: items[i].kh, fr: items[i].fr }) })
		rows.push({ model: 'glm-5.3-flash', case: c.name, author: c.author, ms, tin: Math.round((res.tin ?? 0) / b.cases.length), tout: Math.round((res.tout ?? 0) / b.cases.length), ...s, kh: s.t?.kh, fr: s.t?.fr, en: s.t?.en, batched: true })
	})
}

const pct = (n, d) => d ? `${Math.round(100 * n / d)} %` : '—'
const r = rows
const ok = r.filter(x => !x.error)
const regr = r.filter(x => REGRESSION_CASES.some(c => c.name === x.case))
const pron = r.filter(x => PRONOUN_CASES.some(c => c.name === x.case))
const casOk = r.filter(x => x.caseOk).length
const suspects = ok.filter(x => x.suspect).length
const pctl = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))] }

const basePct = baseline ? baseline.casOk / baseline.appels * 100 : null
const batchPct = casOk / r.length * 100
const seuil = basePct != null ? basePct - 2 : 91
const gain = 100 * (1 - calls / cases.length)
const verdict = basePct != null
	? (batchPct >= seuil ? `✅ QUALITÉ OK (${pct(casOk, r.length)} ≥ ${seuil.toFixed(0)} % = baseline − 2 pts)` : `❌ DÉGRADATION (${pct(casOk, r.length)} < ${seuil.toFixed(0)} %)`)
	: `⚠️ pas de baseline chargée (${baselinePath ?? 'aucune'}) — seuil par défaut ${seuil} %`

const summary = {
	date: new Date().toISOString().slice(0, 10),
	commit: (() => { try { return execSync('git rev-parse --short HEAD', { cwd: new URL('..', import.meta.url) }).toString().trim() } catch { return '?' } })(),
	cases: cases.length, batchCalls: calls, batchSize: BATCH_SIZE, retries: BATCH_RETRIES,
	casOk, casPct: Math.round(batchPct * 10) / 10,
	baseline: baseline ? { path: baselinePath, model: baseline.model, casOk: baseline.casOk, appels: baseline.appels, casPct: Math.round(basePct * 10) / 10 } : null,
	seuil: Math.round(seuil * 10) / 10, verdict,
	suspects, suspectsParRaison: Object.fromEntries(Object.entries(ok.filter(x => x.suspect).reduce((m, x) => { m[x.suspect] = (m[x.suspect] ?? 0) + 1; return m }, {}))),
	regression: `${regr.filter(x => x.caseOk).length}/${regr.length}`,
	pronoms: `${pron.filter(x => x.caseOk).length}/${pron.length}`,
	erreurs: r.length - ok.length,
	msParLot: { p50: pctl(r.map(x => x.ms), 50), p95: pctl(r.map(x => x.ms), 95) },
	tokInParItem: Math.round(ok.reduce((s, x) => s + x.tin, 0) / ok.length),
	tokOutParItem: Math.round(ok.reduce((s, x) => s + x.tout, 0) / ok.length),
	gainAppels: `${calls} appels pour ${cases.length} cas (−${Math.round(gain)} %)`,
}

const lines = [
	`# Éval batch des traductions lys — ${summary.date}`,
	'',
	`- Commit : \`${summary.commit}\` · ${cases.length} cas en ${calls} appels batch (taille ${BATCH_SIZE}, au lieu de ${cases.length} appels single)`,
	`- Prompt batch importé de \`khmer-guards.ts\` (prompt prod réel, relances comprises) · cas de \`scripts/translate-cases.mjs\``,
	`- Scoring : chaîne identique à la baseline (\`score\` de eval-baseline.mjs) · pas de \`terms\` dans le schéma batch → métrique « cas OK », pas « prod OK sans escalade »`,
	`- Baseline : ${baseline ? `${baselinePath} — GLM ${baseline.casOk}/${baseline.appels} (${pct(baseline.casOk, baseline.appels)})` : 'aucune'}`,
	'',
	`**Verdict : ${verdict}**`,
	'',
	`| cas OK | baseline | seuil (−2 pts) | suspects | régression | pronoms | erreurs | tok in/out par item | gain d'appels |`,
	`|---|---|---|---|---|---|---|---|---|`,
	`| ${casOk}/${r.length} (${pct(casOk, r.length)}) | ${baseline ? `${baseline.casOk}/${baseline.appels} (${pct(baseline.casOk, baseline.appels)})` : '—'} | ${seuil.toFixed(0)} % | ${suspects}/${ok.length} | ${summary.regression} | ${summary.pronoms} | ${summary.erreurs} | ${summary.tokInParItem}/${summary.tokOutParItem} | −${Math.round(gain)} % |`,
	'',
]
const fails = r.filter(x => !x.caseOk)
if (fails.length) {
	lines.push(`## Échecs (${fails.length})`, '')
	for (const f of fails) {
		const why = f.error ?? (f.shapeErr ?? [f.suspect, f.termsMiss && 'terms', !f.caseOk && 'cas'].filter(Boolean).join('+'))
		lines.push(`- ${f.case.slice(0, 70)} — [${why}]${f.kh ? ` kh: \`${f.kh.slice(0, 80)}\`` : ''}`)
	}
}
lines.push('', '## Pour rejouer', '', '```bash', `heavy node -- bash -c 'node --experimental-strip-types scripts/eval-batch.mjs --batch-size ${BATCH_SIZE}'`, '```', '')

mkdirSync(new URL(`../${outDir}/`, import.meta.url).pathname, { recursive: true })
const base = new URL(`../${outDir}/`, import.meta.url).pathname
writeFileSync(base + `batch-${summary.date}.json`, JSON.stringify({ ...summary, rows }, null, 2))
writeFileSync(base + `batch-${summary.date}.md`, lines.join('\n'))

console.log(`cas OK : ${casOk}/${r.length} (${pct(casOk, r.length)})${baseline ? ` — baseline GLM ${baseline.casOk}/${baseline.appels} (${pct(baseline.casOk, baseline.appels)})` : ''}`)
console.log(`suspects (garde-fous khmer) : ${suspects}/${ok.length}`)
console.log(`régression : ${summary.regression} · pronoms : ${summary.pronoms} · erreurs : ${summary.erreurs}`)
console.log(`appels : ${calls} pour ${cases.length} cas → −${Math.round(gain)} %`)
console.log(`latence par lot : p50 ${summary.msParLot.p50} ms · p95 ${summary.msParLot.p95} ms`)
console.log(`\n${verdict}`)
const fails2 = fails
if (fails2.length) {
	console.log(`\nÉchecs (${fails2.length}) :`)
	for (const f of fails2.slice(0, 30)) {
		const why = f.error ?? (f.shapeErr ?? [f.suspect, f.termsMiss && 'terms', !f.caseOk && 'cas'].filter(Boolean).join('+'))
		console.log(`  ${f.case.slice(0, 55).padEnd(55)} [${why}]`)
	}
}
console.log(`\nRapport : ${outDir}/batch-${summary.date}.md`)
process.exit(batchPct >= seuil && summary.erreurs === 0 ? 0 : 1)

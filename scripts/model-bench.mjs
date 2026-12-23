#!/usr/bin/env node --experimental-strip-types
// Benchmark de modèles OpenCode Go sur l'éval réel de lys (59 cas, même scoring que
// eval-baseline.mjs) : quel modèle est le meilleur pour les boucles de Moogle/Parlons.
// Usage : node scripts/model-bench.mjs [models séparés par des virgules] [--runs N]
import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import {
	buildTranslateSystem, buildTranslateUser, cleanKhmer, GLM_ADAPT, translateBudget, pickTranslation,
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
const KEY = ENV.OPENCODE_API_KEY
const ENDPOINT = 'https://opencode.ai/zen/go/v1/chat/completions'

const args = process.argv.slice(2)
const runs = Number(args.includes('--runs') ? args[args.indexOf('--runs') + 1] : 1)
const MODELS = (args.find(a => !a.startsWith('--') && a !== String(runs)) || 'glm-5.3-flash,glm-5.4,glm-5.3,kimi-k3.1-pro').split(',').map(s => s.trim())

async function callModel(model, system, user) {
	const t0 = Date.now()
	const r = await fetch(ENDPOINT, {
		method: 'POST', signal: AbortSignal.timeout(120000),
		headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', 'x-opencode-session': 'model-bench' },
		body: JSON.stringify({
			model, stream: false,
			messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
			temperature: 0.2, max_tokens: 2048, reasoning_effort: 'low',
		}),
	}).catch(e => ({ ok: false, status: 0, json: async () => ({ error: { message: String(e) } }) }))
	const d = await r.json().catch(() => ({}))
	if (!r.ok) return { err: `[ERR ${r.status} ${JSON.stringify(d?.error ?? d).slice(0, 100)}]`, ms: Date.now() - t0 }
	const c = d?.choices?.[0]?.message?.content ?? ''
	const u = d?.usage ?? {}
	return { raw: c.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim(), ms: Date.now() - t0, tin: u.prompt_tokens ?? 0, tout: u.completion_tokens ?? 0 }
}

function score(caseDef, res) {
	const isChet = false // les cas d'éval = messages de Lys
	let t
	try { t = pickTranslation(res.raw) } catch (e) {
		const trunc = looksTruncatedJson(res.raw) ? 'json_truncated' : ''
		return { shapeErr: `forme: ${e.message}${trunc ? ` [${trunc}]` : ''}`, caseOk: false, escalade: true }
	}
	t.kh = cleanKhmer(t.kh)
	const suspect = suspectKhmerIssue(caseDef.text, t, isChet)
	const termsMiss = !termsEchoed(t, caseDef.text)
	const caseOk = caseDef.check(t.kh, caseDef.text) && (caseDef.checkFrEn ? caseDef.checkFrEn(t.fr, t.en) : true)
	return { caseOk, escalade: !!suspect || termsMiss, guardsOk: !suspect && !termsMiss }
}

const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))] }
mkdirSync(new URL('../evals/', import.meta.url), { recursive: true })
const out = { date: new Date().toISOString(), runs, models: [] }

for (const model of MODELS) {
	const rows = []
	for (const c of CASES) {
		const system = `${buildTranslateSystem(c.author)}\n\n${GLM_ADAPT}`
		const user = buildTranslateUser(c.text, c.context)
		for (let run = 1; run <= runs; run++) {
			const res = await callModel(model, system, user)
			const row = { case: c.name, ms: res.ms ?? 0 }
			if (res.err) { rows.push({ ...row, error: res.err, caseOk: false, escalade: true }); continue }
			const s = score(c, res)
			rows.push({ ...row, ...s, ms: res.ms ?? 0, tin: res.tin ?? 0, tout: res.tout ?? 0 })
		}
		console.log(`  ${model}: ${rows.length}/${CASES.length} cas`)
	}
	const ms = rows.map(r => r.ms).filter(v => v > 0)
	out.models.push({
		model,
		cas: rows.length,
		ok: `${Math.round(100 * rows.filter(r => r.caseOk).length / rows.length)} %`,
		escalades: rows.filter(r => r.escalade).length,
		p50ms: pct(ms, 50),
		p95ms: pct(ms, 95),
	})
}
writeFileSync(new URL('../evals/model-bench.json', import.meta.url), JSON.stringify(out, null, 2))
console.log(JSON.stringify(out.models.map(m => `${m.model} : ${m.ok} OK · ${m.escalades} escalades · p50 ${m.p50ms} ms`), null, 1))
writeFileSync(new URL('../evals/model-bench.md', import.meta.url),
	`# Benchmark modèles (cas réels lys, ${out.date})\n\n` +
	out.models.map(m => `- **${m.model}** : ${m.ok} cas OK · ${m.escalades} escalades · p50 ${m.p50ms} ms · p95 ${m.p95ms} ms`).join('\n'))
console.log('rapport : evals/model-bench.md')

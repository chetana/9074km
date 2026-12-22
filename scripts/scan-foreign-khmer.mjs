#!/usr/bin/env node --experimental-strip-types
/**
 * Scan LECTURE SEULE des contenus stockés sur S3 (bucket chet-lys-coffre) à la recherche de
 * scripts étrangers (arabe, thaï, CJK…) dans les champs de traduction. DRY-RUN uniquement :
 * aucun PUT/DELETE, aucune écriture en base — sert à établir la liste des contenus à nettoyer
 * avant tout `--apply` (à écrire séparément après go de Chetana).
 *
 * Usage (sur chetbox, secrets chargés sans les afficher) :
 *   set -a; . /opt/chet/env/lys.env; set +a
 *   node --experimental-strip-types scripts/scan-foreign-khmer.mjs [préfixes…]
 * Défaut : chat/ translation-issues/ apprendre/ flashcards/
 * Ne sort jamais le contenu des messages : key, chemin JSON, nb de caractères, codepoints.
 */
import { readFileSync, existsSync } from 'fs'
import { S3Client, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3'
import { FOREIGN_SCRIPT, containsForeignScript } from '../src/lib/server/khmer-guards.ts'

function envFile() {
	const p = new URL('../.env', import.meta.url)
	if (!existsSync(p)) return {}
	return Object.fromEntries(
		readFileSync(p, 'utf8').split('\n').filter(l => l.includes('=') && !l.startsWith('#'))
			.map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] })
	)
}
const ENV = { ...envFile(), ...process.env }
const bucket = (ENV.GCS_BUCKET_NAME ?? '').replace(/\\n/g, '').trim()
const s3 = new S3Client({
	region: (ENV.S3_REGION ?? 'fr-par').trim(),
	endpoint: (ENV.S3_ENDPOINT ?? 'https://s3.fr-par.scw.cloud').trim(),
	forcePathStyle: true,
	credentials: { accessKeyId: (ENV.S3_ACCESS_KEY ?? '').trim(), secretAccessKey: (ENV.S3_SECRET_KEY ?? '').trim() },
})
const G = new RegExp(FOREIGN_SCRIPT.source, 'g')

function walk(obj, path, hits, meta) {
	if (typeof obj === 'string') {
		if (!containsForeignScript(obj)) return
		const cps = new Set()
		let n = 0
		for (const m of obj.matchAll(G)) { n++; cps.add('U+' + m[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')) }
		hits.push({ key: meta.key, path, count: n, cps: [...cps].sort(), id: meta.id, ts: meta.ts })
	} else if (Array.isArray(obj)) {
		obj.forEach((v, i) => walk(v, `${path}[${i}]`, hits, { ...meta, id: v?.id ?? meta.id, ts: v?.ts ?? meta.ts }))
	} else if (obj && typeof obj === 'object') {
		for (const [k, v] of Object.entries(obj)) walk(v, `${path}.${k}`, hits, meta)
	}
}

async function listKeys(prefix) {
	const keys = []
	let token
	do {
		const r = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }))
		for (const o of r.Contents ?? []) keys.push(o.Key)
		token = r.IsTruncated ? r.NextContinuationToken : undefined
	} while (token)
	return keys
}

const prefixes = process.argv.slice(2).filter(a => !a.startsWith('--'))
const targets = prefixes.length ? prefixes : ['chat/', 'translation-issues/', 'apprendre/', 'flashcards/']
const hits = []
for (const prefix of targets) {
	const keys = await listKeys(prefix)
	console.log(`PREFIX ${prefix}: ${keys.length} objets`)
	for (const key of keys) {
		if (!key.endsWith('.json')) continue
		let data
		try {
			const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
			data = JSON.parse(await r.Body.transformToString())
		} catch { continue }
		walk(data, '$', hits, { key, id: undefined, ts: undefined })
	}
}
console.log(`\n${hits.length} champ(s) touché(s) :`)
for (const h of hits) {
	console.log(`${h.key} | ${h.path} | n=${h.count} | ${h.cps.join(' ')}${h.id ? ` | id=${h.id}` : ''}${h.ts ? ` | ts=${h.ts}` : ''}`)
}
if (!hits.length) console.log('Aucun script étranger détecté.')

#!/usr/bin/env node
// Seed des cadeaux du coffre : pousse les photos (préfixe S3 `cadeaux/`) et les entrées via l'API de l'app.
// Par défaut : plan à blanc. `--apply` exécute. Idempotent (saute un cadeau déjà présent avec même date + titre).
//
//   node scripts/seed-gifts.mjs --base-url http://localhost:5174                 # plan seul
//   node scripts/seed-gifts.mjs --base-url http://localhost:5174 --apply        # envoie tout
//   GIFTS_AUTH_TOKEN=... node scripts/seed-gifts.mjs --base-url https://... --apply  # jeton Bearer Logto
//
// Auth locale : serveur dev lancé avec E2E_AUTH_USER (bypass DEV-ONLY) → aucun en-tête requis.
// Auth prod : jeton Bearer de l'app native Logto (le hook bearerAuth l'accepte), ou cookie de session.
// Ce script ne cible JAMAIS la prod par défaut : --base-url doit être fourni explicitement (ou BASE_URL).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const arg = (name, fallback = null) => {
	const i = args.indexOf(`--${name}`)
	return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const flag = (name) => args.includes(`--${name}`)

const baseUrl = (arg('base-url', process.env.BASE_URL ?? '')).replace(/\/$/, '')
const apply = flag('apply')
const jsonPath = arg('json', path.join(here, 'seed-gifts.json'))
if (!baseUrl) {
	console.error('BASE_URL ou --base-url est requis (ex. http://localhost:5174). Rien n\'a été envoyé.')
	process.exit(2)
}

const seed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
const photosDir = arg('photos-dir', process.env.GIFTS_PHOTOS_DIR ?? seed.photosDir)
const token = process.env.GIFTS_AUTH_TOKEN ?? process.env.GIFT_AUTH_TOKEN ?? ''
const headers = (extra = {}) => ({
	...(token ? { Authorization: `Bearer ${token}` } : {}),
	...extra,
})

const MAX_DIM = 1600
const QUALITY = 75
const MAX_BYTES = 12_000_000

async function api(pathname, init = {}) {
	const res = await fetch(`${baseUrl}${pathname}`, {
		...init,
		headers: headers({ ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) }),
	})
	if (!res.ok) {
		const text = await res.text().catch(() => '')
		throw new Error(`${init.method ?? 'GET'} ${pathname} → ${res.status} ${text.slice(0, 300)}`)
	}
	return res.json()
}

async function compress(file) {
	const buf = await sharp(file)
		.rotate()
		.resize({ width: MAX_DIM, height: MAX_DIM, fit: 'inside', withoutEnlargement: true })
		.jpeg({ quality: QUALITY })
		.toBuffer()
	if (buf.length > MAX_BYTES) throw new Error(`${path.basename(file)} dépasse la limite de ${MAX_BYTES} octets`)
	return buf
}

async function uploadPhoto(gift, photoName) {
	const src = path.join(photosDir, photoName)
	if (!fs.existsSync(src)) throw new Error(`photo introuvable : ${src}`)
	const bytes = await compress(src)
	const [y, m, d] = gift.dateStart.split('-')
	const key = `cadeaux/${y}/${m}/${d}/${randomUUID()}.jpg`
	const { url } = await api('/api/coffre/gifts/sign-upload', {
		method: 'POST',
		body: JSON.stringify({ path: key, contentType: 'image/jpeg', size: bytes.length }),
	})
	const put = await fetch(url, { method: 'PUT', body: bytes, headers: { 'Content-Type': 'image/jpeg' } })
	if (!put.ok) throw new Error(`PUT ${key} → ${put.status}`)
	return key
}

async function main() {
	const gifts = seed.gifts ?? []
	console.log(`${gifts.length} cadeaux à seeder vers ${baseUrl} (${apply ? 'APPLY' : 'plan seul — ajoute --apply pour envoyer'})`)
	if (!apply) {
		for (const g of gifts) console.log(`- ${g.dateStart} · ${g.title} · ${g.kind} · ${g.photos.length} photo(s)`)
		return
	}
	const existing = (await api('/api/coffre/gifts')).gifts ?? []
	const seen = new Set(existing.map((g) => `${g.dateStart}|${g.title}`))
	let created = 0
	let skipped = 0
	for (const g of gifts) {
		const key = `${g.dateStart}|${g.title}`
		if (seen.has(key) && !flag('force')) {
			console.log(`= déjà présent, sauté : ${g.title}`)
			skipped += 1
			continue
		}
		const media = []
		for (const photo of g.photos) media.push(await uploadPhoto(g, photo))
		const body = {
			dateStart: g.dateStart,
			title: g.title,
			titleKh: g.titleKh ?? null,
			story: g.story ?? null,
			storyKh: g.storyKh ?? null,
			giver: g.giver,
			giverLabel: g.giver === 'autres' ? (g.giverLabel ?? null) : null,
			kind: g.kind,
			media,
		}
		const { gift } = await api('/api/coffre/gifts', { method: 'POST', body: JSON.stringify(body) })
		console.log(`+ créé #${gift.id} · ${gift.dateStart} · ${gift.title} (${media.length} photo(s))`)
		created += 1
	}
	console.log(`Terminé : ${created} créé(s), ${skipped} sauté(s).`)
}

main().catch((e) => {
	console.error(e.message ?? e)
	process.exit(1)
})

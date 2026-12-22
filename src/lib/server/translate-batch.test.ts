// Batch de traductions : un seul appel LLM pour N textes indépendants (chantier item 61,
// 02/12/2026) — au lieu d'un appel par texte. Le moteur (chatGo) est mocké : on teste le contrat
// du batch (ordre, retries, plafonds de taille, garde-fous khmer), pas le réseau.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const chatGoMock = vi.fn()
vi.mock('./glm', () => ({ chatGo: (...a: unknown[]) => chatGoMock(...a) }))

import { translateNamesBatch, batchSplit, BATCH_MAX_ITEMS, BATCH_MAX_CHARS } from './translate-batch'

// Réponse type du modèle : un objet par numéro, clés dans l'ordre du schéma batch.
const reply = (...items: Array<[number, string, string, string, string?]>) =>
	JSON.stringify({
		results: items.map(([i, lang, en, kh, fr]) => ({ i, lang: lang ?? 'fr', en, kh, fr: fr ?? `FR${i}` })),
	})

const okItem = (i: number) => reply([i, 'fr', `English ${i}`, `ខ្មែរ ${i}`, `Français ${i}`])

beforeEach(() => {
	chatGoMock.mockReset()
})

describe('batchSplit (plafonds de taille)', () => {
	it('un lot court tient dans un seul sous-lot', () => {
		expect(batchSplit(['a', 'b', 'c'])).toEqual([['a', 'b', 'c']])
	})
	it(`dépasse BATCH_MAX_ITEMS (${BATCH_MAX_ITEMS}) → sous-lots successifs`, () => {
		const texts = Array.from({ length: BATCH_MAX_ITEMS + 3 }, (_, i) => `t${i}`)
		const groups = batchSplit(texts)
		expect(groups.length).toBe(2)
		expect(groups[0].length).toBe(BATCH_MAX_ITEMS)
		expect(groups[1].length).toBe(3)
	})
	it('un texte plus long que le plafond de caractères part seul dans son sous-lot', () => {
		const long = 'x'.repeat(BATCH_MAX_CHARS + 1)
		const groups = batchSplit([long, 'court'])
		expect(groups).toEqual([[long], ['court']])
	})
	it('découpe quand le total de caractères dépasse BATCH_MAX_CHARS', () => {
		const half = 'y'.repeat(Math.floor(BATCH_MAX_CHARS / 2) + 10)
		const groups = batchSplit([half, half])
		expect(groups.length).toBe(2)
	})
})

describe('translateNamesBatch', () => {
	it('1 texte : un seul appel, une seule traduction', async () => {
		chatGoMock.mockResolvedValueOnce(okItem(1))
		const out = await translateNamesBatch(['Disneyland Paris'])
		expect(chatGoMock).toHaveBeenCalledTimes(1)
		expect(out).toEqual([{ fr: 'Français 1', en: 'English 1', kh: 'ខ្មែរ 1', lang: 'fr' }])
	})

	it('N textes : un seul appel, ordre d\'entrée conservé, le prompt liste tous les textes', async () => {
		chatGoMock.mockResolvedValueOnce(reply([1, 'fr', 'E1', 'ក1', 'F1'], [2, 'en', 'E2', 'ក2', 'F2'], [3, 'kh', 'E3', 'ក3', 'F3']))
		const out = await translateNamesBatch(['Mariage', 'Voyage', 'ដំណើរ'])
		expect(chatGoMock).toHaveBeenCalledTimes(1)
		expect(out.map(t => t?.en)).toEqual(['E1', 'E2', 'E3'])
		const user = chatGoMock.mock.calls[0][1] as string
		expect(user).toContain('1.')
		expect(user).toContain('2.')
		expect(user).toContain('3.')
		expect(user).toContain('Mariage')
		expect(user).toContain('ដំណើរ')
	})

	it('sortie JSON invalide → relance, la 2e passe (2 appels, résultat correct)', async () => {
		chatGoMock.mockResolvedValueOnce('voici les traductions :') // pas du JSON
			.mockResolvedValueOnce(okItem(1))
		const out = await translateNamesBatch(['test'])
		expect(chatGoMock).toHaveBeenCalledTimes(2)
		expect(out).toEqual([{ fr: 'Français 1', en: 'English 1', kh: 'ខ្មែរ 1', lang: 'fr' }])
		// la relance rappelle le modèle avec un rappel explicite du format
		expect(String(chatGoMock.mock.calls[1][1]).length).toBeGreaterThan(String(chatGoMock.mock.calls[0][1]).length)
	})

	it('3 sorties invalides de suite → tous les items null, jamais de throw', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		chatGoMock.mockResolvedValue('cassé')
		const out = await translateNamesBatch(['a', 'b'])
		expect(chatGoMock).toHaveBeenCalledTimes(3)
		expect(out).toEqual([null, null])
		warn.mockRestore()
	})

	it('item manquant dans la sortie → relance complète ; 2e passe complète → tout OK', async () => {
		chatGoMock.mockResolvedValueOnce(reply([1, 'fr', 'E1', 'ក1', 'F1'])) // i=2 absent
			.mockResolvedValueOnce(reply([1, 'fr', 'E1', 'ក1', 'F1'], [2, 'fr', 'E2', 'ក2', 'F2']))
		const out = await translateNamesBatch(['a', 'b'])
		expect(chatGoMock).toHaveBeenCalledTimes(2)
		expect(out[0]).toEqual({ fr: 'F1', en: 'E1', kh: 'ក1', lang: 'fr' })
		expect(out[1]).toEqual({ fr: 'F2', en: 'E2', kh: 'ក2', lang: 'fr' })
	})

	it('khmer corrompu (latin collé) sur un item → cet item null, les autres conservés (khmer-guards)', async () => {
		chatGoMock.mockResolvedValueOnce(reply([1, 'fr', 'good', 'ករួចbuttons', 'F1'], [2, 'fr', 'good2', 'ក2', 'F2']))
		const out = await translateNamesBatch(['a', 'b'])
		expect(out[0]).toBeNull() // latin collé au khmer
		expect(out[1]).toEqual({ fr: 'F2', en: 'good2', kh: 'ក2', lang: 'fr' })
	})

	it('script étranger (thaï) dans le khmer d\'un item → item null (khmer-guards)', async () => {
		chatGoMock.mockResolvedValueOnce(reply([1, 'fr', 'x', 'សួស្តី ไทย', 'F1']))
		const out = await translateNamesBatch(['a'])
		expect(out[0]).toBeNull()
	})

	it('mélange khmer + arabe dans un item → item null (jamais envoyé tel quel)', async () => {
		chatGoMock.mockResolvedValueOnce(reply([1, 'fr', 'x', 'ពួកគេលក់កាហ្វេ حلم នៅខាងក្រោម', 'F1']))
		const out = await translateNamesBatch(['a'])
		expect(out[0]).toBeNull()
	})

	it('romanisation latine entre parenthèses nettoyée, pas rejetée (cleanKhmer)', async () => {
		chatGoMock.mockResolvedValueOnce(reply([1, 'fr', 'x', 'កែ (kê)', 'F1']))
		const out = await translateNamesBatch(['a'])
		expect(out[0]).toEqual({ fr: 'F1', en: 'x', kh: 'កែ', lang: 'fr' })
	})

	it('garde-fous renforcés 02/12 : khmer quasi absent, sortie trop courte, répétition en boucle, fr==en (source khmère) → item null', async () => {
		// 1 : kh presque tout en latin (ratio 10 % < 30 %) · 2 : sortie 6 caractères pour une
		// entrée longue (too_short) · 3 : token répété 4 fois de suite · 4 : source khmère, en = fr
		chatGoMock.mockResolvedValueOnce(reply(
			[1, 'fr', 'bonjour bonjour', 'Hello there friend indeed បាទ', 'un nom d évènement assez long pour juger'],
			[2, 'fr', 'x', 'បាទហើយ', "un nom d'évènement très très long là"],
			[3, 'fr', 'x', 'ហត់ ហត់ ហត់ ហត់', 'F3'],
			[4, 'kh', "J'ai mangé.", 'បាទ ញ៉ាំហើយ។', "J'ai mangé."],
		))
		const out = await translateNamesBatch([
			'un nom d évènement assez long pour juger',
			"un nom d'évènement très très long là",
			'F3',
			'មានបាយហើយឬនៅ?',
		])
		expect(out[0]).toBeNull() // khmer_ratio
		expect(out[1]).toBeNull() // too_short
		expect(out[2]).toBeNull() // repetition
		expect(out[3]).toBeNull() // fr_en_identical
	})

	it('échec moteur (throw chatGo) → tous items null, jamais de throw vers l\'appelant', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		chatGoMock.mockRejectedValue(new Error('GLM 503'))
		const out = await translateNamesBatch(['a', 'b'])
		expect(out).toEqual([null, null])
		warn.mockRestore()
	})

	it('plafond : plus de textes que BATCH_MAX_ITEMS → plusieurs appels, ordre global conservé', async () => {
		const n = BATCH_MAX_ITEMS + 2
		// Le mock rejoue chaque texte dans son item (fr = texte source) : l'ordre global de sortie
		// doit suivre l'ordre d'entrée, même si la numérotation repart à 1 dans chaque sous-lot.
		chatGoMock.mockImplementation(async (_sys: string, user: string) => {
			const src = [...user.matchAll(/texte : "([^"]*)"/g)].map(m => m[1])
			return reply(...src.map((s, k) => [k + 1, 'fr', `English ${k + 1}`, `ក${k + 1}`, s] as [number, string, string, string, string?]))
		})
		const texts = Array.from({ length: n }, (_, i) => `texte ${i}`)
		const out = await translateNamesBatch(texts)
		expect(chatGoMock).toHaveBeenCalledTimes(2)
		out.forEach((t, i) => expect(t?.fr).toBe(texts[i]))
	})
})

// Moteur IA GLM-only : la traduction, les suggestions, les leçons et la correction passent
// uniquement par chatGo (ClinePass/OpenCode Go). Aucun appel Gemini/Vertex/GCP ne doit partir,
// même quand GLM échoue ou produit une sortie corrompue : relance sur le modèle de secours Go
// puis erreur propre, jamais de bascule GCP ni de khmer corrompu livré.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const chatGoMock = vi.fn()
const glmEnabledMock = vi.fn(() => true)
const goFallbackMock = vi.fn((): string | null => null)
vi.mock('./glm', () => ({
	glmEnabled: () => glmEnabledMock(),
	goFallbackModel: () => goFallbackMock(),
	chatGo: (system: string, user: string, maxTokens?: number, model?: string) => chatGoMock(system, user, maxTokens, model),
	GLM_ADAPT: '',
}))

const logTranslationIssueMock = vi.fn()
vi.mock('./translation-issues', () => ({
	logTranslationIssue: (issue: unknown) => logTranslationIssueMock(issue),
}))

import { translateAll, suggestTranslation, generateLesson, gradeTranslation } from './ai'

beforeEach(() => {
	chatGoMock.mockReset()
	logTranslationIssueMock.mockReset()
	glmEnabledMock.mockReturnValue(true)
	goFallbackMock.mockReturnValue(null)
	vi.restoreAllMocks()
})

describe('translateAll — GLM seul, garde-fous khmer', () => {
	it('sortie GLM propre : aucun appel réseau direct, aucun incident journalisé', async () => {
		chatGoMock.mockResolvedValueOnce(JSON.stringify({ lang: 'fr', terms: [], en: 'Hello', kh: 'សួស្តី', fr: 'Bonjour' }))
		const fetchSpy = vi.spyOn(global, 'fetch')

		const result = await translateAll('Bonjour')

		expect(result.kh).toBe('សួស្តី')
		expect(chatGoMock).toHaveBeenCalledTimes(1)
		expect(fetchSpy).not.toHaveBeenCalled()
		expect(logTranslationIssueMock).not.toHaveBeenCalled()
	})

	it('latin collé détecté : relance sur le modèle Go de secours (kimi-k3), jamais de fetch GCP', async () => {
		goFallbackMock.mockReturnValue('kimi-k3')
		chatGoMock.mockResolvedValueOnce(JSON.stringify({ lang: 'fr', terms: [], en: 'buttons', kh: 'បុortonexus', fr: 'boutons' }))
			.mockResolvedValueOnce(JSON.stringify({ lang: 'fr', terms: [], en: 'buttons', kh: 'ប៊ូតុង', fr: 'boutons' }))
		const fetchSpy = vi.spyOn(global, 'fetch')

		const result = await translateAll('boutons')

		expect(result.kh).toBe('ប៊ូតុង')
		expect(chatGoMock).toHaveBeenCalledTimes(2)
		expect(chatGoMock.mock.calls[1][3]).toBe('kimi-k3')
		expect(fetchSpy).not.toHaveBeenCalled()
		expect(logTranslationIssueMock.mock.calls[0][0]).toMatchObject({ reason: 'glued_latin', engine: 'glm' })
	})

	it('script étranger détecté sur les deux modèles : erreur propre, jamais de khmer corrompu, incident journalisé', async () => {
		goFallbackMock.mockReturnValue('kimi-k3')
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		chatGoMock.mockResolvedValue(JSON.stringify({ lang: 'kh', terms: [], en: 'Hello', kh: 'สวัสดี', fr: 'Bonjour' }))
		const fetchSpy = vi.spyOn(global, 'fetch')

		await expect(translateAll('Bonjour')).rejects.toThrow(/inexploitable \(foreign_script\)/)
		expect(fetchSpy).not.toHaveBeenCalled()
		expect(logTranslationIssueMock.mock.calls[0][0]).toMatchObject({ reason: 'foreign_script', engine: 'glm', fixedKh: '' })
		warn.mockRestore()
	})

	it('GLM en panne technique (sans modèle de secours) : erreur propre, aucun appel GCP', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		chatGoMock.mockRejectedValue(new Error('GLM 503'))
		const fetchSpy = vi.spyOn(global, 'fetch')

		await expect(translateAll('boutons')).rejects.toThrow(/traduction GLM inexploitable/)
		expect(fetchSpy).not.toHaveBeenCalled()
		warn.mockRestore()
	})

	it('GLM en panne technique : le modèle Go de secours répond, aucun fetch', async () => {
		goFallbackMock.mockReturnValue('kimi-k3')
		const bonne = { lang: 'fr', terms: [], en: 'buttons', kh: 'ប៊ូតុង', fr: 'boutons' }
		chatGoMock.mockRejectedValueOnce(new Error('GLM 503')).mockResolvedValueOnce(JSON.stringify(bonne))
		const fetchSpy = vi.spyOn(global, 'fetch')

		const result = await translateAll('boutons')

		expect(result.kh).toBe('ប៊ូតុង')
		expect(chatGoMock.mock.calls[1][3]).toBe('kimi-k3')
		expect(fetchSpy).not.toHaveBeenCalled()
	})

	it('terme annoncé absent du khmer chez le dernier modèle : la traduction est GARDÉE (bug du 01/10/2026)', async () => {
		const divergent = { lang: 'fr', terms: [{ src: 'malade', kh: 'ឈឺ' }], en: 'I feel less sick', kh: 'បងមិនសូវអីទេ', fr: 'Je me sens moins malade' }
		chatGoMock.mockResolvedValue(JSON.stringify(divergent))
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

		const result = await translateAll('je me sens moins malade')

		expect(result.kh).toBe('បងមិនសូវអីទេ')
		expect(result.en).toBe('I feel less sick')
		warn.mockRestore()
	})

	it('GLM désactivé : erreur propre, aucun fetch', async () => {
		glmEnabledMock.mockReturnValue(false)
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		const fetchSpy = vi.spyOn(global, 'fetch')

		await expect(translateAll('Bonjour')).rejects.toThrow(/GLM indisponible|traduction GLM/)
		expect(chatGoMock).not.toHaveBeenCalled()
		expect(fetchSpy).not.toHaveBeenCalled()
		warn.mockRestore()
	})
})

describe('suggestTranslation — GLM seul', () => {
	it('suggestion propre nettoyée et renvoyée', async () => {
		chatGoMock.mockResolvedValueOnce(JSON.stringify({
			lang: 'fr', terms: [], en: 'Hello', kh: 'សួស្តី (sous-titre)', fr: 'Bonjour', corrected: 'Bonjour', question: 'Tu voulais dire',
		}))
		const fetchSpy = vi.spyOn(global, 'fetch')

		const s = await suggestTranslation('Bonjour', 'fr')

		expect(s.kh).toBe('សួស្តី')
		expect(s.corrected).toBe('Bonjour')
		expect(fetchSpy).not.toHaveBeenCalled()
	})

	it('sortie corrompue (arabe dans le khmer) sur tous les modèles : rejetée, jamais renvoyée', async () => {
		goFallbackMock.mockReturnValue('kimi-k3')
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		chatGoMock.mockResolvedValue(JSON.stringify({
			lang: 'fr', terms: [], en: 'Hello', kh: 'សួស្តី حلم បង', fr: 'Bonjour', corrected: 'Bonjour', question: 'Tu voulais dire',
		}))
		const fetchSpy = vi.spyOn(global, 'fetch')

		await expect(suggestTranslation('Bonjour', 'fr')).rejects.toThrow(/suggestion GLM indisponible/)
		expect(fetchSpy).not.toHaveBeenCalled()
		expect(logTranslationIssueMock.mock.calls.some(c => c[0]?.reason === 'foreign_script')).toBe(true)
		warn.mockRestore()
	})

	it('GLM en panne : erreur propre (réponse dégradée côté route), aucun fetch', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		chatGoMock.mockRejectedValue(new Error('GLM 503'))
		const fetchSpy = vi.spyOn(global, 'fetch')

		await expect(suggestTranslation('Bonjour', 'fr')).rejects.toThrow(/suggestion GLM indisponible/)
		expect(fetchSpy).not.toHaveBeenCalled()
		warn.mockRestore()
	})
})

describe('generateLesson / gradeTranslation — GLM seul', () => {
	it('generateLesson parse le JSON GLM et ne fait aucun fetch direct', async () => {
		chatGoMock.mockResolvedValueOnce(JSON.stringify({ intro: 'Bonjour', exercises: [{ type: 'mcq', q: 'q' }] }))
		const fetchSpy = vi.spyOn(global, 'fetch')

		const lesson = await generateLesson({ level: 'A1', title: 'Unité 1', grammar: 'être', theme: 'famille', canDo: 'se présenter', seedVocab: ['bonjour'], l1: 'kh' }) as any

		expect(lesson.intro).toBe('Bonjour')
		expect(lesson.exercises).toHaveLength(1)
		expect(chatGoMock).toHaveBeenCalledTimes(1)
		expect(fetchSpy).not.toHaveBeenCalled()
	})

	it('generateLesson sur JSON invalide : erreur remontée, pas de retombée GCP', async () => {
		chatGoMock.mockResolvedValue('pas du json')
		const fetchSpy = vi.spyOn(global, 'fetch')

		await expect(generateLesson({ level: 'A1', title: 'U', grammar: '', theme: '', canDo: '', seedVocab: [], l1: 'fr' })).rejects.toThrow()
		expect(fetchSpy).not.toHaveBeenCalled()
	})

	it('gradeTranslation renvoie la correction structurée via GLM, aucun fetch', async () => {
		chatGoMock.mockResolvedValueOnce(JSON.stringify({ correct: true, score: 2, feedback: 'Bravo', corrected: 'Je mange une pomme' }))
		const fetchSpy = vi.spyOn(global, 'fetch')

		const r = await gradeTranslation('Je mange une pomme', 'Je mange une pomme', 'Je mange une pomme', 'kh')

		expect(r).toEqual({ correct: true, score: 2, feedback: 'Bravo', corrected: 'Je mange une pomme' })
		expect(fetchSpy).not.toHaveBeenCalled()
	})

	it('gradeTranslation GLM en panne : erreur propre, aucun fetch', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		chatGoMock.mockRejectedValue(new Error('GLM 503'))
		const fetchSpy = vi.spyOn(global, 'fetch')

		await expect(gradeTranslation('a', 'b', 'c', 'fr')).rejects.toThrow(/GLM 503/)
		expect(fetchSpy).not.toHaveBeenCalled()
		warn.mockRestore()
	})
})

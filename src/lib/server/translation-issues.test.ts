import { describe, it, expect, vi, beforeEach } from 'vitest'

const { saveMock } = vi.hoisted(() => ({ saveMock: vi.fn() }))
vi.mock('./gcs', () => ({
	getGcsBucket: () => ({
		file: (key: string) => ({
			save: (data: string, opts: unknown) => saveMock(key, data, opts),
		}),
	}),
}))

import { logTranslationIssue } from './translation-issues'

beforeEach(() => { saveMock.mockReset() })

describe('logTranslationIssue — journal expurgé', () => {
	it('masque les scripts étrangers (arabe) dans badKh/fixedKh avant l\'écriture S3', async () => {
		await logTranslationIssue({
			reason: 'foreign_script',
			sourceText: 'Bonjour',
			author: 'Chet',
			badKh: 'សួស្តី حلم បង',
			fixedKh: 'សួស្តី حلم',
			engine: 'gemini',
		})

		expect(saveMock).toHaveBeenCalledTimes(1)
		const key = saveMock.mock.calls[0][0] as string
		const body = JSON.parse(saveMock.mock.calls[0][1] as string)
		expect(key).toMatch(/^translation-issues\/\d{4}\/\d{2}\/\d{2}\//)
		expect(body.badKh).toBe('សួស្តី [script étranger] បង')
		expect(body.fixedKh).toBe('សួស្តី [script étranger]')
		expect(body.sourceText).toBe('Bonjour')
		expect(JSON.stringify(body)).not.toMatch(/[\u0600-\u06FF]/)
	})
})

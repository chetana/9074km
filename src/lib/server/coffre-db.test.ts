import { describe, it, expect, vi } from 'vitest'

vi.mock('$env/dynamic/private', () => ({ env: {} }))

import { splitSqlStatements, COFFRE_MIGRATIONS } from './coffre-db'

describe('migrations 001-events.sql + 002-media.sql + 003 + 004 + 005 + 006 + 007-media-quality.sql', () => {
	const stmts = COFFRE_MIGRATIONS.flatMap(splitSqlStatements)
	it('17 instructions (5 évènements + 2 media + 2 suggestions + 3 cadeaux + 3 partages + 1 résumé + 1 qualité), toutes idempotentes (CREATE … IF NOT EXISTS)', () => {
		expect(stmts).toHaveLength(17)
		for (const s of stmts) expect(s).toMatch(/^CREATE (TABLE|(UNIQUE )?INDEX) IF NOT EXISTS /)
	})
	it('non destructive : ni DROP, ni ALTER, ni DELETE/TRUNCATE, aucune écriture sur users', () => {
		const all = stmts.join('\n').replace(/ON DELETE CASCADE/g, '')
		expect(all).not.toMatch(/\b(DROP|ALTER|DELETE|TRUNCATE|UPDATE|INSERT)\b/i)
		expect(stmts.every((x) => /^CREATE (TABLE|(UNIQUE )?INDEX) IF NOT EXISTS (media_quality|event_summaries|event_shares|events|event_media|events_|event_media_|media|suggestion_dismissals|gifts|gifts_)/.test(x))).toBe(true)
	})
	it('le découpage ignore les commentaires', () => {
		expect(splitSqlStatements('-- c\nSELECT 1;\n-- d;\nSELECT 2;\n')).toEqual(['SELECT 1', 'SELECT 2'])
	})
})

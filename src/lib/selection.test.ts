import { describe, expect, it, vi } from 'vitest';
import { toggleIn } from './selection'
import { isAllSelected, toggleAll, runInChunks, runEach, khmerDigits, shareText } from './selection-bulk'

describe('selection', () => {
	it('coche puis décoche sans muter l’ensemble d’origine', () => {
		const a = new Set<string>();
		const b = toggleIn(a, 'x');
		expect([...b]).toEqual(['x']);
		expect(a.size).toBe(0);
		expect(toggleIn(b, 'x').size).toBe(0);
	});

	it('tout sélectionner prend la liste affichée, tout désélectionner la vide', () => {
		const list = ['a', 'b', 'c'];
		expect(isAllSelected(new Set(['a']), list)).toBe(false);
		const all = toggleAll(new Set(['a']), list);
		expect([...all]).toEqual(list);
		expect(isAllSelected(all, list)).toBe(true);
		expect(toggleAll(all, list).size).toBe(0);
		expect(isAllSelected(new Set(), [])).toBe(false);
	});

	it('runInChunks découpe et s’arrête au premier échec, en disant ce qui a été fait', async () => {
		const fn = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('net'));
		const r = await runInChunks(['a', 'b', 'c', 'd', 'e'], 2, fn);
		expect(r.done).toEqual(['a', 'b']);
		expect(r.failed).toEqual(['c', 'd', 'e']);
		expect((r.error as Error).message).toBe('net');
		expect(fn).toHaveBeenCalledTimes(2);
	});

	it('runEach tente chaque élément et rend les échecs (jamais silencieux)', async () => {
		const r = await runEach(['a', 'b', 'c'], 2, async (p) => { if (p === 'b') throw new Error('x'); });
		expect(r.done.sort()).toEqual(['a', 'c']);
		expect(r.failed).toEqual(['b']);
	});

	it('chiffres khmers et texte de partage (un lien par ligne)', () => {
		expect(khmerDigits(30)).toBe('៣០');
		expect(shareText(['2026/10/11/a b.jpg', '2026/10/11/c.jpg']).split('\n')).toEqual([
			'https://lys.chetana.fr/api/coffre/preview?y=2026&m=10&d=11&f=a%20b.jpg',
			'https://lys.chetana.fr/api/coffre/preview?y=2026&m=10&d=11&f=c.jpg'
		]);
	});
});

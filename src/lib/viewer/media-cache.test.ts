import { describe, it, expect, vi } from 'vitest';
import { createMediaCache, preloadTargets } from './media-cache';

const setup = (o: { max?: number; ttl?: number } = {}) => {
	let t = 0;
	const load = vi.fn(async (_url: string) => {});
	const getUrl = vi.fn(async (name: string) => `https://s3/${name}`);
	const cache = createMediaCache({ max: o.max ?? 2, ttl: o.ttl ?? 1000, now: () => t, load });
	return { cache, load, getUrl, tick: (ms: number) => (t += ms) };
};

describe('cache mémoire des photos voisines', () => {
	it('une photo déjà chargée ne redemande ni URL ni image', async () => {
		const { cache, load, getUrl } = setup();
		await Promise.all([cache.ensure('a', getUrl), cache.ensure('a', getUrl)]);
		expect(await cache.ensure('a', getUrl)).toBe('https://s3/a');
		expect(getUrl).toHaveBeenCalledTimes(1);
		expect(load).toHaveBeenCalledTimes(1);
		expect(cache.ready('a')).toBe('https://s3/a');
	});
	it('borné : la moins récemment utilisée sort', async () => {
		const { cache, getUrl } = setup();
		await cache.ensure('a', getUrl);
		await cache.ensure('b', getUrl);
		await cache.ensure('a', getUrl); // « a » redevient récente
		await cache.ensure('c', getUrl);
		expect([cache.ready('a'), cache.ready('b'), cache.ready('c')]).toEqual(['https://s3/a', null, 'https://s3/c']);
	});
	it('une URL signée trop vieille est redemandée', async () => {
		const { cache, getUrl, tick } = setup();
		await cache.ensure('a', getUrl);
		tick(1001);
		expect(cache.ready('a')).toBeNull();
		await cache.ensure('a', getUrl);
		expect(getUrl).toHaveBeenCalledTimes(2);
	});
	it('un échec n’est pas mémorisé', async () => {
		const { cache, getUrl, load } = setup();
		load.mockRejectedValueOnce(new Error('réseau'));
		await expect(cache.ensure('a', getUrl)).rejects.toThrow();
		await cache.ensure('a', getUrl);
		expect(cache.ready('a')).toBe('https://s3/a');
	});
	it('précharge la suivante puis la précédente, et deux d’avance près de la fin', () => {
		expect(preloadTargets(2, 10)).toEqual([3, 1]);
		expect(preloadTargets(7, 10)).toEqual([8, 6, 9]);
		expect(preloadTargets(0, 2)).toEqual([1]);
		expect(preloadTargets(9, 10)).toEqual([8]);
	});
});

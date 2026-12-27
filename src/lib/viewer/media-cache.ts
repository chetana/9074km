// Photos voisines gardées décodées en mémoire (LRU bornée) : revenir en arrière ne recharge rien.
export function preloadTargets(index: number, length: number): number[] {
	const out = [index + 1, index - 1];
	if (index >= length - 4) out.push(index + 2);
	return out.filter((i) => i >= 0 && i < length);
}

interface Entry { at: number; url: string | null; img?: unknown; done: Promise<string> }

async function loadImage(url: string): Promise<HTMLImageElement> {
	const img = new Image();
	img.src = url;
	await img.decode();
	return img;
}

export function createMediaCache({ max = 8, ttl = 50 * 60_000, now = Date.now, load = loadImage as (url: string) => Promise<unknown> } = {}) {
	const entries = new Map<string, Entry>(); // ordre d'insertion = ancienneté d'usage
	function touch(key: string): Entry | null {
		const e = entries.get(key);
		if (!e) return null;
		entries.delete(key);
		if (now() - e.at > ttl) return null; // l'URL signée a expiré
		entries.set(key, e);
		return e;
	}
	return {
		/** URL de l'image déjà décodée, sinon null. */
		ready: (key: string) => touch(key)?.url ?? null,
		ensure(key: string, getUrl: (key: string) => Promise<string>): Promise<string> {
			const hit = touch(key);
			if (hit) return hit.done;
			const entry = { at: now(), url: null } as Entry;
			entry.done = (async () => {
				const url = await getUrl(key);
				entry.img = await load(url); // la référence garde l'image en mémoire tant que l'entrée vit
				return (entry.url = url);
			})();
			entry.done.catch(() => { if (entries.get(key) === entry) entries.delete(key); });
			entries.set(key, entry);
			while (entries.size > max) entries.delete(entries.keys().next().value!);
			return entry.done;
		},
		forget: (key: string) => void entries.delete(key)
	};
}

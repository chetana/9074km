// Durées des vidéos : rien n'est stocké en base, on lit l'en-tête de chaque fichier (preload="metadata"),
// une à une, et on garde le résultat par appareil. S'arrête au premier échec : le total serait faux.
const KEY = 'coffre-video-durations';
const MAX_VIDEOS = 60;

function readCache(): Record<string, number> {
	try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; }
}

function probe(url: string): Promise<number | null> {
	return new Promise((resolve) => {
		const v = document.createElement('video');
		const done = (d: number | null) => {
			clearTimeout(timer);
			v.onloadedmetadata = v.onerror = null;
			v.removeAttribute('src');
			v.load();
			resolve(d);
		};
		const timer = setTimeout(() => done(null), 8000);
		v.preload = 'metadata';
		v.onloadedmetadata = () => done(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null);
		v.onerror = () => done(null);
		v.src = url;
	});
}

export async function loadDurations(
	videos: string[],
	getUrl: (path: string) => Promise<string>,
	signal: AbortSignal
): Promise<Record<string, number>> {
	const cache = readCache();
	if (videos.length > MAX_VIDEOS) return cache;
	for (const p of videos) {
		if (cache[p]) continue;
		const d = await getUrl(p).then(probe).catch(() => null);
		if (d === null || signal.aborted) break;
		cache[p] = d;
		try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* stockage indisponible */ }
	}
	return cache;
}

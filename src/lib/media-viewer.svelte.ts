// Ce dont la visionneuse a besoin hors d'un jour précis (évènement, résultats de recherche) : URL signées,
// réactions du jour affiché, partage du lien.
import { SvelteMap } from 'svelte/reactivity';
import { signDownload, previewUrl, fetchReactions, saveReactions } from './api';
import { Semaphore } from './semaphore';

export function createMediaViewer(onError: (e: unknown) => void) {
	const semaphore = new Semaphore(3);
	const urls = new SvelteMap<string, string>();
	async function getUrl(name: string) {
		const c = urls.get(name);
		if (c) return c;
		const u = await semaphore.run(() => signDownload(name));
		urls.set(name, u);
		return u;
	}

	let dayReactions = $state<Record<string, Record<string, string[]>>>({});
	// Réactions du seul jour affiché : deux jours peuvent avoir des fichiers de même nom.
	let shownPath = $state<string | null>(null);

	// Réactions du jour affiché, chargées à la demande : sans elles, réagir écraserait celles du serveur.
	const loads = new Map<string, Promise<void>>();
	function ensureReactions(path: string) {
		const [y, m, d] = path.split('/');
		const key = `${y}-${m}-${d}`;
		let load = loads.get(key);
		if (!load) {
			load = fetchReactions(y, m, d).then(
				(r) => { dayReactions = { ...dayReactions, [key]: r }; },
				() => { loads.delete(key); throw new Error('reactions'); }
			);
			loads.set(key, load);
		}
		return load;
	}

	return {
		urls,
		getUrl,
		get reactions(): Record<string, string[]> {
			return shownPath ? (dayReactions[shownPath.split('/').slice(0, 3).join('-')] ?? {}) : {};
		},
		onIndexChange(path: string) {
			shownPath = path;
			void ensureReactions(path).catch(() => {});
		},
		async toggleReaction(path: string, emoji: string) {
			const [y, m, d, file] = path.split('/');
			const key = `${y}-${m}-${d}`;
			try { await ensureReactions(path); } catch (e) { onError(e); return; }
			const cur = dayReactions[key] ?? {};
			// La visionneuse passe le chemin complet ; la clé stockée est le nom du fichier.
			const list = cur[file] ?? [];
			const next = { ...cur, [file]: list.includes(emoji) ? list.filter((e) => e !== emoji) : [...list, emoji] };
			dayReactions = { ...dayReactions, [key]: next };
			try {
				await saveReactions(y, m, d, next);
			} catch (e) {
				// Annule cette seule bascule (d'autres ont pu suivre).
				const now = dayReactions[key] ?? {};
				const l = now[file] ?? [];
				dayReactions = { ...dayReactions, [key]: { ...now, [file]: l.includes(emoji) ? l.filter((x) => x !== emoji) : [...l, emoji] } };
				throw e;
			}
		},
		share(path: string) {
			const [y, m, d, f] = path.split('/');
			const url = previewUrl(y, m, d, f);
			if (navigator.share) void navigator.share({ url }).catch(() => {});
			else navigator.clipboard.writeText(url).catch(() => {});
		},
		copyLink(path: string) {
			const [y, m, d, f] = path.split('/');
			navigator.clipboard.writeText(previewUrl(y, m, d, f)).catch(() => {});
		}
	};
}

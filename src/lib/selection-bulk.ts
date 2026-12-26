// Logique pure de la sélection multiple (façon Photos) : bascule, tout sélectionner, actions par lots.
import { previewUrl } from './api';
import { mapLimit } from './upload-pool';

export const isAllSelected = (set: ReadonlySet<string>, list: string[]): boolean =>
	list.length > 0 && list.every((p) => set.has(p));

export const toggleAll = (set: ReadonlySet<string>, list: string[]): Set<string> =>
	isAllSelected(set, list) ? new Set() : new Set(list);

export interface BatchResult { done: string[]; failed: string[]; error?: unknown }

/** Lots successifs (limite de l'API) : on s'arrête au premier échec, le reste est rendu dans `failed`. */
export async function runInChunks(paths: string[], size: number, fn: (chunk: string[]) => Promise<unknown>): Promise<BatchResult> {
	for (let i = 0; i < paths.length; i += size) {
		try {
			await fn(paths.slice(i, i + size));
		} catch (error) {
			return { done: paths.slice(0, i), failed: paths.slice(i), error };
		}
	}
	return { done: paths, failed: [] };
}

/** Un appel par élément (suppression) : chacun est tenté, les échecs sont rendus un à un. */
export async function runEach(paths: string[], limit: number, fn: (path: string) => Promise<unknown>): Promise<BatchResult> {
	const done: string[] = [];
	const failed: string[] = [];
	let error: unknown;
	await mapLimit(paths, limit, async (p) => {
		try { await fn(p); done.push(p); } catch (e) { failed.push(p); error = e; }
	});
	return { done, failed, error };
}

export const khmerDigits = (n: number): string => String(n).replace(/\d/g, (d) => String.fromCharCode(0x17e0 + Number(d)));

export function shareText(paths: string[]): string {
	return paths.map((p) => { const [y, m, d, f] = p.split('/'); return previewUrl(y, m, d, f); }).join('\n');
}

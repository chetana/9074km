// Logique pure de la vidéo souvenir : pré-sélection, minutage, cadrage, format d'enregistrement. Sans DOM, testée.
export const MIN_PHOTOS = 8;
export const MAX_PHOTOS = 15;
export const DEFAULT_PHOTOS = 12;
export const DURATIONS = [15, 20, 30] as const;
export const FADE_S = 0.8;
export const FPS = 30;
export const WIDTH = 1280;
export const HEIGHT = 720;

const IMAGE = /\.(jpe?g|png|webp|gif|heic)$/i;
export const photosOnly = (paths: string[]) => paths.filter((p) => IMAGE.test(p));

export const minSelection = (available: number) => Math.min(MIN_PHOTOS, Math.max(1, available));

/** Couverture + photos réparties du début à la fin de l'évènement, rendues dans l'ordre chronologique. */
export function preselect(photos: string[], cover: string | null, n = DEFAULT_PHOTOS): string[] {
	const want = Math.min(n, photos.length);
	const chosen = new Set<string>(cover && photos.includes(cover) && want > 0 ? [cover] : []);
	const rest = photos.filter((p) => !chosen.has(p));
	const k = want - chosen.size;
	for (let i = 0; i < k; i++) chosen.add(rest[k === 1 ? Math.floor(rest.length / 2) : Math.round((i * (rest.length - 1)) / (k - 1))]);
	return photos.filter((p) => chosen.has(p));
}

export interface Frame {
	index: number; // diapo visible
	progress: number; // 0..1 du zoom de cette diapo
	next: number | null; // diapo qui apparaît en fondu
	alpha: number;
	nextProgress: number;
}

/** Image à dessiner à l'instant t (secondes). Chaque diapo dure total/count ; le fondu occupe sa fin. */
export function frameAt(t: number, count: number, total: number): Frame {
	const each = total / count;
	const fade = Math.min(FADE_S, each / 2);
	const index = Math.min(count - 1, Math.max(0, Math.floor(t / each)));
	const local = t - index * each;
	const progress = Math.min(1, (local + fade) / (each + fade));
	const into = local - (each - fade);
	if (index === count - 1 || into <= 0) return { index, progress, next: null, alpha: 0, nextProgress: 0 };
	return { index, progress, next: index + 1, alpha: Math.min(1, into / fade), nextProgress: into / (each + fade) };
}

/** MP4 (H.264) si le navigateur sait l'écrire, sinon WebM ; null = aucun format. */
export function pickMime(supported: (mime: string) => boolean, audio: boolean): string | null {
	const list = [
		audio ? 'video/mp4;codecs=avc1,mp4a.40.2' : 'video/mp4;codecs=avc1',
		audio ? 'video/webm;codecs=vp9,opus' : 'video/webm;codecs=vp9',
		audio ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8',
		'video/webm'
	];
	return list.find(supported) ?? null;
}

export const extensionFor = (mime: string) => (mime.startsWith('video/mp4') ? 'mp4' : 'webm');

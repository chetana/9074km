// Logique pure du diaporama « souvenir » : ordre, durées, avance/fin, horloge avec pause. Sans DOM, testée.
export const SLIDE_MS = 3500;
export const VIDEO_TAIL_MS = 800;
export const FADE_MS = 600;

const VIDEO = /\.(mp4|mov|webm|avi|mkv)$/i;
const IMAGE = /\.(jpe?g|png|webp|gif|heic)$/i;

export const isVideoPath = (p: string) => VIDEO.test(p);

/** Photos d'abord puis vidéos, chacune dans l'ordre chronologique (chemins AAAA/MM/JJ/fichier). */
export function slideOrder(paths: string[]): string[] {
	const sorted = [...paths].sort();
	return [...sorted.filter((p) => IMAGE.test(p)), ...sorted.filter(isVideoPath)];
}

export function slideDuration(path: string, videoSeconds?: number): number {
	if (!isVideoPath(path)) return SLIDE_MS;
	return videoSeconds && Number.isFinite(videoSeconds) ? videoSeconds * 1000 + VIDEO_TAIL_MS : SLIDE_MS;
}

export function stepSlide(index: number, delta: 1 | -1, count: number): { index: number; ended: boolean } {
	const next = index + delta;
	if (next >= count) return { index: count - 1, ended: true };
	return { index: Math.max(0, next), ended: false };
}

/** Minuterie d'une diapo : la pause conserve le temps restant. */
export function createSlideClock(onDone: () => void) {
	let timer: ReturnType<typeof setTimeout> | null = null;
	let remaining: number | null = null;
	let startedAt = 0;
	let paused = false;

	function clear() {
		if (timer !== null) clearTimeout(timer);
		timer = null;
	}
	function arm() {
		if (remaining === null) return;
		startedAt = Date.now();
		timer = setTimeout(() => {
			timer = null;
			remaining = null;
			onDone();
		}, remaining);
	}
	return {
		start(ms: number) {
			clear();
			remaining = ms;
			if (!paused) arm();
		},
		pause() {
			if (paused) return;
			paused = true;
			if (timer !== null && remaining !== null) remaining = Math.max(0, remaining - (Date.now() - startedAt));
			clear();
		},
		resume() {
			if (!paused) return;
			paused = false;
			arm();
		},
		stop() {
			clear();
			remaining = null;
		}
	};
}

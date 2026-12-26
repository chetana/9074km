// En-tête vivant d'un évènement : logique pure (photos du carrousel, compteurs, durée, dates). Sans DOM, testée.
import { MONTHS_FR, MONTHS_KH, DAYS_KH } from './i18n';
import { formatRange, dayHeadingLong } from './events-ui';
import { isVideoPath } from './slideshow';

export const HERO_MAX = 5;
export const HERO_MS = 6000;
const IMAGE = /\.(jpe?g|png|webp|gif|heic)$/i;

/**
 * Couverture puis les photos les mieux notées (nombre de réactions), à défaut les plus récentes.
 * « Doublons visuels » : pas d'analyse d'image, on écarte les voisines dans l'ordre chronologique (rafales).
 */
export function pickHeroPhotos(paths: string[], cover: string | null, scores: Record<string, number> = {}, max = HERO_MAX): string[] {
	const images = paths.filter((p) => IMAGE.test(p)).sort();
	const at = new Map(images.map((p, i) => [p, i]));
	const picked = cover && at.has(cover) ? [cover] : [];
	const ranked = [...images].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0) || b.localeCompare(a));
	// L'écart minimal se relâche tant qu'il manque des photos (petits évènements).
	for (let gap = Math.max(1, Math.floor(images.length / 10)); gap >= 1 && picked.length < max; gap = Math.floor(gap / 2)) {
		for (const p of ranked) {
			if (picked.length >= max) break;
			if (!picked.includes(p) && picked.every((q) => Math.abs(at.get(p)! - at.get(q)!) >= gap)) picked.push(p);
		}
	}
	return picked;
}

export function mediaCounts(paths: string[]): { photos: number; videos: number } {
	const videos = paths.filter(isVideoPath).length;
	return { photos: paths.length - videos, videos };
}

/** Durée totale des vidéos ; null s'il n'y en a pas ou si UNE seule est inconnue (on n'invente pas). */
export function videoTotalSeconds(paths: string[], known: Record<string, number>): number | null {
	const videos = paths.filter(isVideoPath);
	if (!videos.length || videos.some((p) => !(known[p] > 0))) return null;
	return videos.reduce((s, p) => s + known[p], 0);
}

export function formatDuration(seconds: number): { fr: string; kh: string } {
	const t = Math.round(seconds);
	const h = Math.floor(t / 3600);
	const m = Math.floor((t % 3600) / 60);
	const s = h ? 0 : t % 60;
	const parts: [number, string, string][] = [[h, 'h', 'ម៉ោង'], [m, 'min', 'នាទី'], [s, 's', 'វិនាទី']];
	const used = parts.filter(([n]) => n > 0);
	return { fr: used.map(([n, u]) => `${n} ${u}`).join(' '), kh: used.map(([n, , u]) => `${n} ${u}`).join(' ') };
}

const SHORT_CHIP = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];

export function dayChip(date: string): { fr: string; kh: string } {
	const [, m, d] = date.split('-').map(Number);
	return { fr: `${d} ${SHORT_CHIP[m - 1]}`, kh: `${d} ${MONTHS_KH[m - 1]}` };
}

/** Séparateur de jour : « samedi 26 décembre 2026 ». */
export function dayTitle(date: string): { fr: string; kh: string } {
	const h = dayHeadingLong(date);
	const y = date.slice(0, 4);
	return { fr: `${h.fr} ${y}`, kh: `${h.kh} ${y}` };
}

export function heroDate(start: string, end: string): { fr: string; kh: string } {
	if (start !== end) return formatRange(start, end);
	const [y, m, d] = start.split('-').map(Number);
	const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
	const weekday = dayHeadingLong(start).fr.split(' ')[0];
	return { fr: `${d} ${MONTHS_FR[m - 1].toLowerCase()} ${y} · ${weekday}`, kh: `${d} ${MONTHS_KH[m - 1]} ${y} · ${DAYS_KH[dow]}` };
}

/** Photo au hasard, différente de la précédente quand c'est possible. */
export function randomPhoto(paths: string[], previous: string | null, rand: () => number = Math.random): string | null {
	const images = paths.filter((p) => IMAGE.test(p));
	const pool = images.length > 1 ? images.filter((p) => p !== previous) : images;
	return pool.length ? pool[Math.floor(rand() * pool.length)] : null;
}

import { MONTHS_FR, MONTHS_KH } from './i18n';
import { G } from './gifts-i18n';
import type { ExifData } from './exif';
import type { GiftDTO, GiftGiver, GiftKind } from './gifts-types';

export const GIFT_KIND_LIST: GiftKind[] = ['attention', 'cadeau', 'souvenir'];
export const GIFT_GIVER_LIST: GiftGiver[] = ['chetana', 'lys', 'nous', 'autres'];

export const KIND_LABEL: Record<GiftKind, { fr: string; kh: string }> = {
	attention: G.kindAttention,
	cadeau: G.kindCadeau,
	souvenir: G.kindSouvenir,
};

/** Classe de badge D2 : lavis soleil / sauge / terracotta (contrastes AA vérifiés). */
export const KIND_TONE: Record<GiftKind, 'sun' | 'leaf' | 'terra'> = {
	attention: 'sun',
	cadeau: 'leaf',
	souvenir: 'terra',
};

/** Pastille « De … » : pour giver=autres le nom libre (giverLabel) remplace « autres ». */
export function giverLabel(g: Pick<GiftDTO, 'giver' | 'giverLabel'>): { fr: string; kh: string } {
	if (g.giver === 'autres') {
		const name = g.giverLabel?.trim();
		if (name) return { fr: `De ${name}`, kh: `ពី ${name}` };
		return { fr: G.giverAutres.fr, kh: G.giverAutres.kh };
	}
	if (g.giver === 'chetana') return { fr: G.giverChetana.fr, kh: G.giverChetana.kh };
	if (g.giver === 'lys') return { fr: G.giverLys.fr, kh: G.giverLys.kh };
	return { fr: G.giverNous.fr, kh: G.giverNous.kh };
}

const parts = (d: string) => {
	const [y, m, day] = d.split('-').map(Number);
	return { y, m, d: day };
};

/** « 24 décembre 2026 » / « 24 ធ្នូ 2026 », plus le repère de mois du fil. */
export function formatGiftDate(dateStart: string): {
	fr: string; kh: string; monthKey: string; monthFr: string; monthKh: string
} {
	const p = parts(dateStart);
	const monthFr = MONTHS_FR[p.m - 1] ?? '';
	const monthKh = MONTHS_KH[p.m - 1] ?? '';
	return {
		fr: `${p.d} ${monthFr.toLowerCase()} ${p.y}`,
		kh: `${p.d} ${monthKh} ${p.y}`,
		monthKey: `${p.y}-${String(p.m).padStart(2, '0')}`,
		monthFr: `${monthFr} ${p.y}`,
		monthKh: `${monthKh} ${p.y}`,
	};
}

/** Titre visible : FR d'abord, khmer si présent (lecteur khmer : khmer d'abord). */
export function giftTitles(g: Pick<GiftDTO, 'title' | 'titleKh'>, reader: 'fr' | 'kh'): {
	primary: string; primaryLang: 'fr' | 'km'; secondary: string | null; secondaryLang: 'fr' | 'km' | null
} {
	const fr = g.title;
	const kh = g.titleKh?.trim() || null;
	if (reader === 'kh') {
		if (kh) return { primary: kh, primaryLang: 'km', secondary: fr && fr !== kh ? fr : null, secondaryLang: fr && fr !== kh ? 'fr' : null };
		return { primary: fr, primaryLang: 'fr', secondary: null, secondaryLang: null };
	}
	return { primary: fr, primaryLang: 'fr', secondary: kh && kh !== fr ? kh : null, secondaryLang: kh && kh !== fr ? 'km' : null };
}

export interface GiftSlot {
	gift: GiftDTO;
	/** Premier cadeau de ce mois (repère de date sur le fil) ; les suivants du même mois n'en ont pas. */
	showMonth: boolean;
	monthFr: string;
	monthKh: string;
}

/** Ordonne date ASC puis id ASC et pose un repère de mois sur le premier cadeau de chaque mois. */
export function buildGiftSlots(list: GiftDTO[]): GiftSlot[] {
	const sorted = [...list].sort((a, b) => a.dateStart.localeCompare(b.dateStart) || a.id - b.id);
	const out: GiftSlot[] = [];
	let lastMonth = '';
	for (const gift of sorted) {
		const d = formatGiftDate(gift.dateStart);
		const showMonth = d.monthKey !== lastMonth;
		lastMonth = d.monthKey;
		out.push({ gift, showMonth, monthFr: d.monthFr, monthKh: d.monthKh });
	}
	return out;
}

/** Borne du curseur de chronologie (index dans les slots). */
export function clampSlotIndex(i: number, total: number): number {
	if (total <= 0) return 0;
	return Math.max(0, Math.min(total - 1, Math.round(i)));
}

/**
 * Date du cadeau proposée depuis l'EXIF des photos choisies : DateTimeOriginal de la première photo
 * qui en a une (AAAA-MM-JJ, heure murale locale), sinon null (on laisse la date à saisir).
 */
export function giftDateFromExif(files: File[], exif: Map<File, ExifData | null>): string | null {
	for (const f of files) {
		const day = exif.get(f)?.takenAt?.slice(0, 10);
		if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
	}
	return null;
}

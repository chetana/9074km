// Recherche et filtres du coffre : logique pure partagée entre l'API, l'interface et les tests.
import { MONTHS_FR, MONTHS_KH } from './i18n';
import { isVideoPath } from './slideshow';

export type MediaKindFilter = 'all' | 'image' | 'video';
export type SortOrder = 'asc' | 'desc';

export const QUERY_MAX = 80;
export const MAX_TERMS = 6;

const MARKS = /[\u0300-\u036f]/g;

/** Sans accents ni casse ; chiffres khmers ramenés aux chiffres arabes (le khmer lui-même est intact). */
export function foldText(s: string): string {
	return s.normalize('NFD').replace(MARKS, '').toLowerCase().replace(/[០-៩]/g, (c) => String(c.charCodeAt(0) - 0x17e0));
}

/** Un mot de la requête : texte à chercher et/ou contrainte de date. `text: null` = date uniquement. */
export interface Term {
	text: string | null;
	year?: number;
	month?: number;
	day?: number;
}

const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_NAMES = MONTHS_FR.map((fr, i) => [foldText(fr), MONTHS_EN[i], foldText(MONTHS_KH[i])]);

function monthOf(token: string): number | null {
	const t = token.replace(/\.$/, '');
	if (t.length < 3) return null;
	const hits = MONTH_NAMES.flatMap((names, i) => (names.some((n) => n === t) ? [i + 1] : []));
	if (hits.length) return hits[0];
	const prefix = MONTH_NAMES.flatMap((names, i) => (names.some((n) => n.startsWith(t)) ? [i + 1] : []));
	return prefix.length === 1 ? prefix[0] : null;
}

const inRange = (n: number, max: number) => n >= 1 && n <= max;

function parseToken(t: string): Term {
	let m = /^((?:19|20)\d\d)-(\d{1,2})(?:-(\d{1,2}))?$/.exec(t);
	if (m && inRange(+m[2], 12) && (m[3] === undefined || inRange(+m[3], 31))) {
		return { text: null, year: +m[1], month: +m[2], ...(m[3] === undefined ? {} : { day: +m[3] }) };
	}
	m = /^(\d{1,2})[/.](\d{1,2})(?:[/.]((?:19|20)\d\d))?$/.exec(t);
	if (m && inRange(+m[1], 31) && inRange(+m[2], 12)) {
		return { text: null, day: +m[1], month: +m[2], ...(m[3] === undefined ? {} : { year: +m[3] }) };
	}
	m = /^(\d{1,2})(?:er)?$/.exec(t);
	if (m && inRange(+m[1], 31)) return { text: null, day: +m[1] };
	if (/^(19|20)\d\d$/.test(t)) return { text: t, year: +t };
	const month = monthOf(t);
	return month === null ? { text: t } : { text: t, month };
}

export function parseQuery(q: string): Term[] {
	return foldText(q.slice(0, QUERY_MAX)).split(/\s+/).filter(Boolean).slice(0, MAX_TERMS).map(parseToken);
}

export const hasDate = (t: Term) => t.year !== undefined || t.month !== undefined || t.day !== undefined;

export interface SearchableEvent {
	names: { fr: string; en: string; kh: string };
	place: string | null;
	dates: { start: string; end: string };
}

/** Tous les mots correspondent au nom/lieu, ou à la date d'UN MÊME jour couvert par l'évènement. */
export function eventMatches(ev: SearchableEvent, terms: Term[]): boolean {
	if (!terms.length) return false;
	const hay = foldText([ev.names.fr, ev.names.en, ev.names.kh, ev.place ?? ''].join(' | '));
	// Seuls les mots absents du texte imposent une date : sinon inutile de parcourir les jours.
	const rest = terms.filter((t) => !(t.text !== null && hay.includes(t.text)));
	if (!rest.length) return true;
	if (!rest.every(hasDate)) return false;
	const start = Date.parse(`${ev.dates.start}T00:00:00Z`);
	const span = Math.min(Math.round((Date.parse(`${ev.dates.end}T00:00:00Z`) - start) / 86_400_000), 366);
	for (let i = 0; i <= span; i++) {
		const d = new Date(start + i * 86_400_000);
		const ok = rest.every(
			(t) =>
				(t.year === undefined || t.year === d.getUTCFullYear()) &&
				(t.month === undefined || t.month === d.getUTCMonth() + 1) &&
				(t.day === undefined || t.day === d.getUTCDate())
		);
		if (ok) return true;
	}
	return false;
}

/** Découpe `text` en morceaux, `hit` = correspond à un mot de la requête (accents et casse ignorés). */
export function highlight(text: string, q: string): { t: string; hit: boolean }[] {
	const needles = parseQuery(q).map((t) => t.text).filter((t): t is string => !!t);
	let folded = '';
	const origin: number[] = []; // position d'origine de chaque caractère replié
	let at = 0;
	for (const ch of text) {
		for (const f of foldText(ch)) {
			folded += f;
			for (let i = 0; i < f.length; i++) origin.push(at);
		}
		at += ch.length;
	}
	const mask = new Array<boolean>(text.length).fill(false);
	for (const n of needles) {
		for (let i = folded.indexOf(n); i >= 0; i = folded.indexOf(n, i + 1)) {
			const end = i + n.length < origin.length ? origin[i + n.length] : text.length;
			mask.fill(true, origin[i], end);
		}
	}
	const out: { t: string; hit: boolean }[] = [];
	for (let i = 0; i < text.length; i++) {
		const last = out[out.length - 1];
		if (last && last.hit === mask[i]) last.t += text[i];
		else out.push({ t: text[i], hit: mask[i] });
	}
	return out;
}

/** Type puis ordre chronologique sur des chemins AAAA/MM/JJ/fichier. */
export function filterMedia(paths: string[], kind: MediaKindFilter, sort: SortOrder): string[] {
	const out = paths.filter((p) => kind === 'all' || isVideoPath(p) === (kind === 'video')).sort();
	return sort === 'desc' ? out.reverse() : out;
}

export function mediaKindCounts(paths: string[]): Record<MediaKindFilter, number> {
	const video = paths.filter(isVideoPath).length;
	return { all: paths.length, image: paths.length - video, video };
}

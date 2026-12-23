// Logique pure de la page « Notre maison à Montévrain » (/horloge).
// Zéro dépendance DOM/Svelte : phase du ciel, couleurs, dates FR/KH, compteur
// « Ensemble depuis », compte à rebours de dates à fêter et persistance localStorage.
// L'heure est toujours lue dans le fuseau Europe/Paris (Montévrain, 77).

import { MONTHS_FR, MONTHS_KH, DAYS_FR, DAYS_KH } from './i18n';
import { skyForHour, type SkyStop, type SkyColors } from './sky';

export const MAISON_TZ = 'Europe/Paris';
export const PP_TZ = 'Asia/Phnom_Penh';
export const DEFAULT_TOGETHER_DATE = '2026-11-02';
export const TOGETHER_STORAGE_KEY = 'lys_maison_together_v1';
/** Ancien compteur « ensemble » (avant l'arrivée en France) : date de départ historique (i18n.COUPLE_START). */
export const DEFAULT_COUPLE_DATE = '2026-01-13';
export const COUPLE_STORAGE_KEY = 'lys_maison_couple_v1';
export const FEASTS_STORAGE_KEY = 'lys_maison_feasts_v1';

export type SkyPhase = 'dawn' | 'day' | 'dusk' | 'night';

export const PHASE_LABELS: Record<SkyPhase, { fr: string; kh: string }> = {
	dawn: { fr: 'Aube', kh: 'ព្រលឹម' },
	day: { fr: 'Plein jour', kh: 'ពេលថ្ងៃ' },
	dusk: { fr: 'Crépuscule', kh: 'ព្រលប់' },
	night: { fr: 'Nuit étoilée', kh: 'យប់មានផ្កាយ' },
};

// Paliers du ciel de Montévrain : mêmes heures de bascule que le ciel Paris historique (6/9/12/15/18/21),
// palette pastel plus douce et cohérente avec l'app. Interpolés continûment par skyForHour().
export const MAISON_STOPS: SkyStop[] = [
	{ h: 0,  top: '#3E3A78', mid: '#5B4C8A', bot: '#8A6284', night: true },
	{ h: 3,  top: '#443E80', mid: '#62508E', bot: '#946982', night: true },
	{ h: 6,  top: '#F4C7B8', mid: '#FFD9C0', bot: '#FFEBD2', night: false },
	{ h: 9,  top: '#BFE4F8', mid: '#E4F4F0', bot: '#FFF3DC', night: false },
	{ h: 12, top: '#C6E9FB', mid: '#EAF6F2', bot: '#FFF6E2', night: false },
	{ h: 15, top: '#CDE9F8', mid: '#F2EEE1', bot: '#FFE8C6', night: false },
	{ h: 18, top: '#F1B8C8', mid: '#FFC9AC', bot: '#FFD9A4', night: false },
	{ h: 21, top: '#5A4A88', mid: '#75548E', bot: '#995F80', night: true },
	{ h: 24, top: '#3E3A78', mid: '#5B4C8A', bot: '#8A6284', night: true },
];

function normHour(hour: number): number {
	const h = hour % 24;
	return h < 0 ? h + 24 : h;
}

export function phaseAt(hour: number): SkyPhase {
	const h = normHour(hour);
	if (h >= 6 && h < 9) return 'dawn';
	if (h >= 9 && h < 18) return 'day';
	if (h >= 18 && h < 21) return 'dusk';
	return 'night';
}

export interface MaisonSky extends SkyColors {
	phase: SkyPhase;
}

export function maisonSkyAt(hour: number): MaisonSky {
	const h = normHour(hour);
	const colors = skyForHour(MAISON_STOPS, h);
	return { ...colors, phase: phaseAt(h) };
}

/** Fenêtre allumée au crépuscule et la nuit (18h → 6h, heure de Paris). */
export function lampsLitAt(hour: number): boolean {
	const h = normHour(hour);
	return h >= 18 || h < 6;
}

/** Opacité des étoiles : 0 le jour, montée douce au crépuscule, 1 la nuit (5h → 6h extinction). */
export function starsOpacityAt(hour: number): number {
	const h = normHour(hour);
	if (h >= 21 || h < 5) return 1;
	if (h >= 18) return Math.min(1, (h - 18) / 3);
	if (h < 6) return Math.max(0, (6 - h) / 1);
	return 0;
}

// ── Fuseaux & dates ──────────────────────────────────────────────────────

export interface ZonedParts {
	year: number;
	month: number; // 0-11
	day: number;
	hour: number;
	minute: number;
	second: number;
	weekday: number; // 0 = lundi … 6 = dimanche
}

const WEEKDAY_SHORT: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

export function zonedParts(date: Date, tz: string): ZonedParts {
	const parts = new Intl.DateTimeFormat('en-GB', {
		timeZone: tz,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
		weekday: 'short',
		hourCycle: 'h23',
	}).formatToParts(date);
	const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '0';
	const year = parseInt(get('year'), 10);
	const month = parseInt(get('month'), 10) - 1;
	const day = parseInt(get('day'), 10);
	const weekday = WEEKDAY_SHORT[get('weekday')] ?? ((new Date(Date.UTC(year, month, day)).getUTCDay() + 6) % 7);
	return {
		year,
		month,
		day,
		hour: parseInt(get('hour'), 10) % 24,
		minute: parseInt(get('minute'), 10),
		second: parseInt(get('second'), 10),
		weekday,
	};
}

export function parisHour(date: Date): number {
	const p = zonedParts(date, MAISON_TZ);
	return p.hour + p.minute / 60 + p.second / 3600;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function formatTime(date: Date, tz: string = MAISON_TZ): string {
	const p = zonedParts(date, tz);
	return `${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}`;
}

export function formatTimeShort(date: Date, tz: string = MAISON_TZ): string {
	const p = zonedParts(date, tz);
	return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

export function formatDateFr(date: Date, tz: string = MAISON_TZ): string {
	const p = zonedParts(date, tz);
	return `${DAYS_FR[p.weekday].toLowerCase()} ${p.day} ${MONTHS_FR[p.month].toLowerCase()} ${p.year}`;
}

export function formatDateKh(date: Date, tz: string = MAISON_TZ): string {
	const p = zonedParts(date, tz);
	return `${DAYS_KH[p.weekday]} ${p.day} ${MONTHS_KH[p.month]} ${p.year}`;
}

// ── Dates civiles YYYY-MM-DD (validation, lecture, affichage) ────────────

export interface CivilDate {
	year: number;
	month: number; // 0-11
	day: number;
}

export function isLeapYear(year: number): boolean {
	return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
	return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month];
}

export function parseIsoDate(value: string): CivilDate | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!m) return null;
	const year = parseInt(m[1], 10);
	const month = parseInt(m[2], 10) - 1;
	const day = parseInt(m[3], 10);
	if (month < 0 || month > 11) return null;
	if (day < 1 || day > daysInMonth(year, month)) return null;
	return { year, month, day };
}

export function isValidIsoDate(value: string): boolean {
	return parseIsoDate(value) !== null;
}

export function toIsoDate(d: CivilDate): string {
	return `${d.year}-${pad2(d.month + 1)}-${pad2(d.day)}`;
}

function civilDayNumber(d: CivilDate): number {
	return Math.floor(Date.UTC(d.year, d.month, d.day) / 86_400_000);
}

function addMonthsClamped(date: CivilDate, months: number): CivilDate {
	const total = date.year * 12 + date.month + months;
	const year = Math.floor(total / 12);
	const month = ((total % 12) + 12) % 12;
	const day = Math.min(date.day, daysInMonth(year, month));
	return { year, month, day };
}

export function todayInParis(now: Date): CivilDate {
	const p = zonedParts(now, MAISON_TZ);
	return { year: p.year, month: p.month, day: p.day };
}

// ── « Ensemble depuis » ──────────────────────────────────────────────────

export interface TogetherInfo {
	/** jours calendaires complets depuis la date de départ (0 si à venir) */
	days: number;
	years: number;
	months: number;
	daysRemainder: number;
	/** true si la date de départ est dans le futur */
	future: boolean;
}

export function togetherSince(startIso: string, now: Date): TogetherInfo {
	const start = parseIsoDate(startIso);
	if (!start) return { days: 0, years: 0, months: 0, daysRemainder: 0, future: false };
	const today = todayInParis(now);
	const totalDays = civilDayNumber(today) - civilDayNumber(start);
	if (totalDays < 0) {
		return { days: 0, years: 0, months: 0, daysRemainder: 0, future: true };
	}
	// Décomposition en années puis mois entiers écoulés (bornée au quantième réel).
	let years = today.year - start.year;
	let anchor = addMonthsClamped(start, years * 12);
	if (civilDayNumber(anchor) > civilDayNumber(today)) {
		years -= 1;
		anchor = addMonthsClamped(start, years * 12);
	}
	let months = (today.year - anchor.year) * 12 + (today.month - anchor.month);
	let after = addMonthsClamped(anchor, months);
	while (civilDayNumber(after) > civilDayNumber(today) && months > 0) {
		months -= 1;
		after = addMonthsClamped(anchor, months);
	}
	const daysRemainder = civilDayNumber(today) - civilDayNumber(after);
	return { days: totalDays, years, months, daysRemainder, future: false };
}

export function togetherDetail(info: TogetherInfo): string {
	if (info.future) return 'à venir';
	const bits: string[] = [];
	if (info.years > 0) bits.push(`${info.years} ${info.years > 1 ? 'ans' : 'an'}`);
	if (info.months > 0) bits.push(`${info.months} mois`);
	if (info.daysRemainder > 0 || bits.length === 0) bits.push(`${info.daysRemainder} ${info.daysRemainder > 1 ? 'jours' : 'jour'}`);
	return bits.join(' ');
}

export function formatCivilFr(iso: string): string {
	const d = parseIsoDate(iso);
	if (!d) return '';
	return `${d.day} ${MONTHS_FR[d.month].toLowerCase()} ${d.year}`;
}

export function formatCivilKh(iso: string): string {
	const d = parseIsoDate(iso);
	if (!d) return '';
	return `${d.day} ${MONTHS_KH[d.month]} ${d.year}`;
}

// ── Dates à fêter (anniversaires récurrents chaque année) ────────────────

export interface Feast {
	id: string;
	label: string;
	/** date de référence YYYY-MM-DD ; le mois et le jour se répètent chaque année */
	date: string;
}

export const DEFAULT_FEASTS: Feast[] = [
	{ id: 'noel', label: 'Noël', date: '2026-12-25' },
	{ id: 'nouvel-an', label: 'Nouvel An', date: '2027-01-01' },
];

export const MAX_FEASTS = 12;

export interface NextFeast {
	days: number;
	iso: string;
	today: boolean;
}

/** Prochaine occurrence annuelle (mois/jour) à compter d'aujourd'hui à Paris. */
export function daysUntilNextFeast(dateIso: string, now: Date): NextFeast | null {
	const base = parseIsoDate(dateIso);
	if (!base) return null;
	const today = todayInParis(now);
	const todayNum = civilDayNumber(today);
	for (let add = 0; add <= 8; add++) {
		const year = today.year + add;
		// 29 février : on attend la prochaine année bissextile.
		if (base.month === 1 && base.day === 29 && !isLeapYear(year)) continue;
		const occurrence = { year, month: base.month, day: base.day };
		const diff = civilDayNumber(occurrence) - todayNum;
		if (diff >= 0) return { days: diff, iso: toIsoDate(occurrence), today: diff === 0 };
	}
	return null;
}

export function formatFeastDateFr(dateIso: string): string {
	const d = parseIsoDate(dateIso);
	if (!d) return '';
	return `${d.day} ${MONTHS_FR[d.month].toLowerCase()}`;
}

export function formatFeastDateKh(dateIso: string): string {
	const d = parseIsoDate(dateIso);
	if (!d) return '';
	return `${d.day} ${MONTHS_KH[d.month]}`;
}

export function makeFeastId(): string {
	const c = globalThis.crypto as Crypto | undefined;
	if (c && typeof c.randomUUID === 'function') return c.randomUUID();
	return `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

// ── Persistance localStorage (storage injectable pour les tests) ────────

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

function defaultStorage(): StorageLike | undefined {
	try {
		return typeof localStorage !== 'undefined' ? localStorage : undefined;
	} catch {
		return undefined;
	}
}

function loadDateSetting(key: string, fallback: string, storage: StorageLike | undefined): string {
	if (!storage) return fallback;
	try {
		const raw = storage.getItem(key);
		if (raw && isValidIsoDate(raw)) return raw;
	} catch { /* stockage inaccessible */ }
	return fallback;
}

function saveDateSetting(key: string, dateIso: string, storage: StorageLike | undefined): boolean {
	if (!isValidIsoDate(dateIso)) return false;
	if (!storage) return false;
	try {
		storage.setItem(key, dateIso);
		return true;
	} catch {
		return false;
	}
}

/** Compteur « En France depuis » (arrivée de Lys, 02/11/2026 par défaut) — réglage localStorage indépendant. */
export function loadTogetherDate(storage: StorageLike | undefined = defaultStorage()): string {
	return loadDateSetting(TOGETHER_STORAGE_KEY, DEFAULT_TOGETHER_DATE, storage);
}

export function saveTogetherDate(dateIso: string, storage: StorageLike | undefined = defaultStorage()): boolean {
	return saveDateSetting(TOGETHER_STORAGE_KEY, dateIso, storage);
}

/** Ancien compteur « Ensemble depuis » (depuis le début, 13/01/2026 par défaut) — réglage localStorage indépendant. */
export function loadCoupleDate(storage: StorageLike | undefined = defaultStorage()): string {
	return loadDateSetting(COUPLE_STORAGE_KEY, DEFAULT_COUPLE_DATE, storage);
}

export function saveCoupleDate(dateIso: string, storage: StorageLike | undefined = defaultStorage()): boolean {
	return saveDateSetting(COUPLE_STORAGE_KEY, dateIso, storage);
}

export function sanitizeLabel(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const label = raw.trim().replace(/\s+/g, ' ');
	if (!label || label.length > 60) return null;
	return label;
}

export function sanitizeFeasts(raw: unknown): Feast[] | null {
	if (!Array.isArray(raw)) return null;
	const out: Feast[] = [];
	const seenIds = new Set<string>();
	for (const item of raw) {
		if (!item || typeof item !== 'object') continue;
		const o = item as Record<string, unknown>;
		const label = sanitizeLabel(o.label);
		const date = typeof o.date === 'string' && isValidIsoDate(o.date) ? o.date : null;
		if (!label || !date) continue;
		let id = typeof o.id === 'string' && o.id.trim() ? o.id.trim().slice(0, 64) : makeFeastId();
		if (seenIds.has(id)) id = makeFeastId();
		seenIds.add(id);
		out.push({ id, label, date });
		if (out.length >= MAX_FEASTS) break;
	}
	return out;
}

export function loadFeasts(storage: StorageLike | undefined = defaultStorage()): Feast[] {
	if (!storage) return DEFAULT_FEASTS.map((f) => ({ ...f }));
	try {
		const raw = storage.getItem(FEASTS_STORAGE_KEY);
		if (raw === null) return DEFAULT_FEASTS.map((f) => ({ ...f }));
		const parsed = JSON.parse(raw);
		const clean = sanitizeFeasts(parsed);
		if (clean === null) return DEFAULT_FEASTS.map((f) => ({ ...f }));
		return clean;
	} catch {
		return DEFAULT_FEASTS.map((f) => ({ ...f }));
	}
}

export function saveFeasts(feasts: Feast[], storage: StorageLike | undefined = defaultStorage()): boolean {
	const clean = sanitizeFeasts(feasts);
	if (clean === null || !storage) return false;
	try {
		storage.setItem(FEASTS_STORAGE_KEY, JSON.stringify(clean));
		return true;
	} catch {
		return false;
	}
}

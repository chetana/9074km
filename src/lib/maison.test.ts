import { describe, it, expect } from 'vitest';
import {
	MAISON_TZ,
	PP_TZ,
	DEFAULT_TOGETHER_DATE,
	DEFAULT_COUPLE_DATE,
	COUPLE_STORAGE_KEY,
	TOGETHER_STORAGE_KEY,
	FEASTS_STORAGE_KEY,
	MAISON_STOPS,
	PHASE_LABELS,
	phaseAt,
	maisonSkyAt,
	lampsLitAt,
	starsOpacityAt,
	zonedParts,
	parisHour,
	formatTime,
	formatTimeShort,
	formatDateFr,
	formatDateKh,
	parseIsoDate,
	isValidIsoDate,
	togetherSince,
	togetherDetail,
	formatCivilFr,
	formatCivilKh,
	daysUntilNextFeast,
	DEFAULT_FEASTS,
	sanitizeFeasts,
	loadTogetherDate,
	saveTogetherDate,
	loadCoupleDate,
	saveCoupleDate,
	loadFeasts,
	saveFeasts,
	type StorageLike,
} from './maison';

function memStorage(init: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
	const data = new Map(Object.entries(init));
	return {
		data,
		getItem: (k) => data.get(k) ?? null,
		setItem: (k, v) => { data.set(k, v); },
		removeItem: (k) => { data.delete(k); },
	};
}

describe('phase du ciel de Montévrain', () => {
	it('découpe la journée en aube, jour, crépuscule et nuit', () => {
		expect(phaseAt(0)).toBe('night');
		expect(phaseAt(5.99)).toBe('night');
		expect(phaseAt(6)).toBe('dawn');
		expect(phaseAt(8.99)).toBe('dawn');
		expect(phaseAt(9)).toBe('day');
		expect(phaseAt(17.99)).toBe('day');
		expect(phaseAt(18)).toBe('dusk');
		expect(phaseAt(20.99)).toBe('dusk');
		expect(phaseAt(21)).toBe('night');
		expect(phaseAt(23.99)).toBe('night');
	});

	it('normalise les heures hors [0, 24)', () => {
		expect(phaseAt(24)).toBe('night');
		expect(phaseAt(30.5)).toBe('dawn');
		expect(phaseAt(-1)).toBe('night');
	});

	it('donne un libellé FR et khmer pour chaque phase', () => {
		for (const p of ['dawn', 'day', 'dusk', 'night'] as const) {
			expect(PHASE_LABELS[p].fr.length).toBeGreaterThan(2);
			expect(PHASE_LABELS[p].kh).toMatch(/[\u1780-\u17FF]/);
		}
	});
});

describe('couleurs du ciel', () => {
	it('couvre les 24 heures avec des couleurs hex valides', () => {
		for (let h = 0; h <= 24; h += 0.25) {
			const s = maisonSkyAt(h);
			expect(s.top).toMatch(/^#[0-9a-f]{6}$/i);
			expect(s.mid).toMatch(/^#[0-9a-f]{6}$/i);
			expect(s.bot).toMatch(/^#[0-9a-f]{6}$/i);
		}
	});

	it('interpole continûment entre deux paliers', () => {
		const mid = maisonSkyAt(7.5);
		expect(mid.top).not.toBe(MAISON_STOPS.find((s) => s.h === 6)!.top);
		expect(mid.top).not.toBe(MAISON_STOPS.find((s) => s.h === 9)!.top);
	});

	it('marque la nuit au coeur de la nuit et en plein jour non', () => {
		expect(maisonSkyAt(2).night).toBe(true);
		expect(maisonSkyAt(23).night).toBe(true);
		expect(maisonSkyAt(13).night).toBe(false);
	});

	it('associe la phase attendue à l\'heure', () => {
		expect(maisonSkyAt(7).phase).toBe('dawn');
		expect(maisonSkyAt(12).phase).toBe('day');
		expect(maisonSkyAt(19).phase).toBe('dusk');
		expect(maisonSkyAt(23).phase).toBe('night');
	});
});

describe('fenêtre allumée et étoiles', () => {
	it('allume la fenêtre du crépuscule au matin (18h → 6h)', () => {
		expect(lampsLitAt(17.99)).toBe(false);
		expect(lampsLitAt(18)).toBe(true);
		expect(lampsLitAt(23)).toBe(true);
		expect(lampsLitAt(3)).toBe(true);
		expect(lampsLitAt(5.99)).toBe(true);
		expect(lampsLitAt(6)).toBe(false);
		expect(lampsLitAt(12)).toBe(false);
	});

	it('fait apparaître les étoiles en douceur du crépuscule à la nuit', () => {
		expect(starsOpacityAt(12)).toBe(0);
		expect(starsOpacityAt(18)).toBe(0);
		expect(starsOpacityAt(19.5)).toBeCloseTo(0.5, 5);
		expect(starsOpacityAt(21)).toBe(1);
		expect(starsOpacityAt(2)).toBe(1);
		expect(starsOpacityAt(5.5)).toBeCloseTo(0.5, 5);
		expect(starsOpacityAt(6)).toBe(0);
	});

	it('ne laisse aucune étoile visible en plein jour', () => {
		for (let h = 6; h < 18; h += 0.5) expect(starsOpacityAt(h)).toBe(0);
	});
});

describe('heures et dates Europe/Paris', () => {
	const hiver = new Date('2026-12-23T22:30:00Z'); // Paris UTC+1 → 23:30 le 23
	const ete = new Date('2026-07-01T22:30:00Z'); // Paris UTC+2 → 00:30 le 2

	it('lit les composantes locales de Paris en heure d\'hiver et d\'été', () => {
		const p = zonedParts(hiver, MAISON_TZ);
		expect(p).toMatchObject({ year: 2026, month: 11, day: 23, hour: 23, minute: 30, second: 0, weekday: 2 });

		const s = zonedParts(ete, MAISON_TZ);
		expect(s).toMatchObject({ year: 2026, month: 6, day: 2, hour: 0, minute: 30, weekday: 3 });
	});

	it('formate l\'heure HH:mm:ss et HH:mm dans le bon fuseau', () => {
		expect(formatTime(hiver, MAISON_TZ)).toBe('23:30:00');
		expect(formatTime(ete, MAISON_TZ)).toBe('00:30:00');
		expect(formatTimeShort(hiver, PP_TZ)).toBe('05:30');
		expect(parisHour(hiver)).toBeCloseTo(23.5, 5);
	});

	it('formate la date du jour en français et en khmer', () => {
		expect(formatDateFr(hiver, MAISON_TZ)).toBe('mercredi 23 décembre 2026');
		expect(formatDateKh(hiver, MAISON_TZ)).toBe('ពុធ 23 ធ្នូ 2026');
		expect(formatDateFr(ete, MAISON_TZ)).toBe('jeudi 2 juillet 2026');
		expect(formatDateKh(ete, MAISON_TZ)).toBe('ព្រហស្បតិ៍ 2 កក្កដា 2026');
	});

	it('dimanche est bien indexé en fin de semaine', () => {
		const dim = new Date('2026-12-27T12:00:00Z');
		expect(zonedParts(dim, MAISON_TZ).weekday).toBe(6);
		expect(formatDateKh(dim, MAISON_TZ).startsWith('អាទិត្យ')).toBe(true);
	});
});

describe('validation des dates YYYY-MM-DD', () => {
	it('accepte les dates réelles et rejette les impossibles ou mal formées', () => {
		expect(parseIsoDate('2026-11-02')).toEqual({ year: 2026, month: 10, day: 2 });
		expect(isValidIsoDate('2024-02-29')).toBe(true);
		expect(isValidIsoDate('2026-02-29')).toBe(false);
		expect(isValidIsoDate('2026-02-30')).toBe(false);
		expect(isValidIsoDate('2026-13-01')).toBe(false);
		expect(isValidIsoDate('2026-00-10')).toBe(false);
		expect(isValidIsoDate('02/11/2026')).toBe(false);
		expect(isValidIsoDate('')).toBe(false);
	});
});

describe('compteur « Ensemble depuis »', () => {
	const now = new Date('2026-12-23T12:00:00Z'); // 13h à Paris

	it('compte les jours calendaires depuis la date de départ (défaut 02/11/2026)', () => {
		expect(DEFAULT_TOGETHER_DATE).toBe('2026-11-02');
		const info = togetherSince(DEFAULT_TOGETHER_DATE, now);
		expect(info.days).toBe(51);
		expect(info).toMatchObject({ years: 0, months: 1, daysRemainder: 21, future: false });
		expect(togetherDetail(info)).toBe('1 mois 21 jours');
	});

	it('vaut 0 le jour même et reste 0 si la date est dans le futur', () => {
		const same = togetherSince('2026-12-23', now);
		expect(same.days).toBe(0);
		expect(same.future).toBe(false);
		expect(togetherDetail(same)).toBe('0 jour');

		const future = togetherSince('2026-12-24', now);
		expect(future.days).toBe(0);
		expect(future.future).toBe(true);
		expect(togetherDetail(future)).toBe('à venir');
	});

	it('ne perd pas un jour au passage à l\'heure d\'été (calendaire, pas 24h brutes)', () => {
		const start = '2026-03-28';
		const after = new Date('2026-03-30T12:00:00Z');
		expect(togetherSince(start, after).days).toBe(2);
	});

	it('décompose correctement années, mois et jours (bissextile et fin de mois)', () => {
		const leap = togetherSince('2024-02-29', new Date('2025-03-01T12:00:00Z'));
		expect(leap).toMatchObject({ years: 1, months: 0, daysRemainder: 1 });

		const endOfMonth = togetherSince('2026-01-31', new Date('2026-03-01T12:00:00Z'));
		expect(endOfMonth.days).toBe(29);
		expect(endOfMonth.years).toBe(0);
		expect(endOfMonth.months).toBe(1);
		expect(endOfMonth.daysRemainder).toBe(1);

		const year = togetherSince('2025-12-23', new Date('2026-12-23T12:00:00Z'));
		expect(year).toMatchObject({ days: 365, years: 1, months: 0, daysRemainder: 0 });
		expect(togetherDetail(year)).toBe('1 an');
	});

	it('formate la date de départ en FR et khmer', () => {
		expect(formatCivilFr('2026-11-02')).toBe('2 novembre 2026');
		expect(formatCivilKh('2026-11-02')).toBe('2 វិច្ឆិកា 2026');
	});
});

describe('ancien compteur « Ensemble depuis » (depuis le début)', () => {
	const now = new Date('2026-12-23T12:00:00Z'); // 13h à Paris

	it('conserve la date de départ historique du 13/01/2026 et le total de jours d\'avant', () => {
		expect(DEFAULT_COUPLE_DATE).toBe('2026-01-13');
		const info = togetherSince(DEFAULT_COUPLE_DATE, now);
		expect(info.days).toBe(344);
		expect(info).toMatchObject({ years: 0, months: 11, daysRemainder: 10, future: false });
		expect(togetherDetail(info)).toBe('11 mois 10 jours');
		expect(formatCivilFr(DEFAULT_COUPLE_DATE)).toBe('13 janvier 2026');
	});

	it('est distinct du compteur d\'arrivée en France (02/11/2026)', () => {
		expect(DEFAULT_COUPLE_DATE).not.toBe(DEFAULT_TOGETHER_DATE);
		expect(togetherSince(DEFAULT_TOGETHER_DATE, now).days).toBe(51);
	});

	it('reste à 0 et signale « à venir » si la date est dans le futur', () => {
		expect(togetherSince('2027-01-01', now)).toMatchObject({ days: 0, future: true });
	});
});

describe('compte à rebours de dates à fêter', () => {
	const now = new Date('2026-12-23T12:00:00Z');

	it('calcule la prochaine occurrence annuelle, y compris le jour même', () => {
		expect(daysUntilNextFeast('2026-12-25', now)).toMatchObject({ days: 2, today: false });
		expect(daysUntilNextFeast('2026-12-23', now)).toMatchObject({ days: 0, today: true });
		expect(daysUntilNextFeast('2026-01-01', now)).toMatchObject({ days: 9, today: false, iso: '2027-01-01' });
		expect(daysUntilNextFeast('2026-12-22', now)?.days).toBe(364);
	});

	it('gère le 29 février en attendant la prochaine année bissextile', () => {
		const next = daysUntilNextFeast('2024-02-29', new Date('2026-03-01T12:00:00Z'));
		expect(next).not.toBeNull();
		expect(next!.iso).toBe('2028-02-29');
	});

	it('renvoie null pour une date invalide', () => {
		expect(daysUntilNextFeast('2026-02-30', now)).toBeNull();
	});

	it('propose Noël et Nouvel An par défaut', () => {
		expect(DEFAULT_FEASTS.map((f) => f.label)).toEqual(['Noël', 'Nouvel An']);
		for (const f of DEFAULT_FEASTS) expect(isValidIsoDate(f.date)).toBe(true);
	});
});

describe('persistance localStorage', () => {
	it('part des valeurs par défaut quand rien n\'est stocké', () => {
		const s = memStorage();
		expect(loadTogetherDate(s)).toBe('2026-11-02');
		expect(loadCoupleDate(s)).toBe('2026-01-13');
		expect(loadFeasts(s).map((f) => f.id)).toEqual(['noel', 'nouvel-an']);
	});

	it('sauvegarde et relit la date « Ensemble depuis », refuse une date invalide', () => {
		const s = memStorage();
		expect(saveTogetherDate('2026-12-01', s)).toBe(true);
		expect(s.data.get(TOGETHER_STORAGE_KEY)).toBe('2026-12-01');
		expect(loadTogetherDate(s)).toBe('2026-12-01');
		expect(saveTogetherDate('2026-02-30', s)).toBe(false);
		expect(loadTogetherDate(s)).toBe('2026-12-01');
	});

	it('sauvegarde la date de l\'ancien compteur séparément, sans mélanger les deux réglages', () => {
		const s = memStorage();
		expect(saveTogetherDate('2026-12-01', s)).toBe(true);
		expect(saveCoupleDate('2026-01-01', s)).toBe(true);
		expect(s.data.get(TOGETHER_STORAGE_KEY)).toBe('2026-12-01');
		expect(s.data.get(COUPLE_STORAGE_KEY)).toBe('2026-01-01');
		expect(loadTogetherDate(s)).toBe('2026-12-01');
		expect(loadCoupleDate(s)).toBe('2026-01-01');
		expect(saveCoupleDate('2026-02-30', s)).toBe(false);
		expect(loadCoupleDate(s)).toBe('2026-01-01');
	});

	it('retombe sur le défaut de chaque compteur si sa date stockée est corrompue', () => {
		expect(loadTogetherDate(memStorage({ [TOGETHER_STORAGE_KEY]: 'n\'importe quoi' }))).toBe('2026-11-02');
		expect(loadCoupleDate(memStorage({ [COUPLE_STORAGE_KEY]: '2026-02-30' }))).toBe('2026-01-13');
	});

	it('sauvegarde une liste de dates à fêter, y compris vide (suppression de tout)', () => {
		const s = memStorage();
		const list = [{ id: 'x', label: 'Anniversaire de Lys', date: '2027-01-15' }];
		expect(saveFeasts(list, s)).toBe(true);
		expect(loadFeasts(s)).toEqual(list);
		expect(saveFeasts([], s)).toBe(true);
		expect(loadFeasts(s)).toEqual([]);
	});

	it('nettoie les entrées corrompues et retombe sur les défauts si le JSON est illisible', () => {
		const s = memStorage({
			[FEASTS_STORAGE_KEY]: JSON.stringify([
				{ id: 'ok', label: '  Fête   des voisins ', date: '2027-05-01' },
				{ id: 'bad', label: '', date: '2027-05-01' },
				{ id: 'bad2', label: 'Impossible', date: '2027-02-30' },
				null,
			]),
		});
		expect(loadFeasts(s)).toEqual([{ id: 'ok', label: 'Fête des voisins', date: '2027-05-01' }]);
		expect(loadFeasts(memStorage({ [FEASTS_STORAGE_KEY]: '{oops' })).length).toBe(2);
	});

	it('rejette au-delà de 12 dates et déduplique les identifiants', () => {
		const many = Array.from({ length: 15 }, (_, i) => ({ id: 'same', label: `F${i}`, date: '2027-01-01' }));
		const clean = sanitizeFeasts(many)!;
		expect(clean.length).toBe(12);
		expect(new Set(clean.map((f) => f.id)).size).toBe(12);
	});
});

// Médias libres proposés à un évènement (item 836) : types + mémoire du « Ignorer ». Pur, sans DOM obligatoire.
export interface CandidateDay { day: string; photos: number; videos: number; paths: string[] }
export interface CandidatesDTO {
	total: number; // tous les candidats, avant plafond
	photos: number; // sur les chemins proposés
	videos: number;
	paths: string[];
	days: CandidateDay[];
}
export interface Ignored { paths: string[]; total: number }

/** Ignorée tant qu'aucun candidat nouveau n'apparaît (chemin inconnu, ou total en hausse au-delà du plafond). */
export function isIgnored(c: Pick<CandidatesDTO, 'paths' | 'total'>, ignored: Ignored | null): boolean {
	if (!ignored) return false;
	const known = new Set(ignored.paths);
	return c.total <= ignored.total && c.paths.every((p) => known.has(p));
}

const key = (eventId: number) => `coffre:candidates-ignored:${eventId}`;

export function readIgnored(eventId: number): Ignored | null {
	try {
		const v = JSON.parse(localStorage.getItem(key(eventId)) ?? 'null');
		return v && Array.isArray(v.paths) && typeof v.total === 'number' ? v : null;
	} catch {
		return null;
	}
}

export function writeIgnored(eventId: number, c: Pick<CandidatesDTO, 'paths' | 'total'>): void {
	try {
		localStorage.setItem(key(eventId), JSON.stringify({ paths: c.paths, total: c.total }));
	} catch {
		/* stockage plein ou bloqué : la carte reste masquée jusqu'à la fermeture */
	}
}

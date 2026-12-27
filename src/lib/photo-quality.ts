// Qualité photo (item 837) : empreinte, netteté, doublons, floues et meilleures couvertures. Pur, sans dépendance.

export interface PhotoMetrics {
	path: string;
	dhash: string; // 64 bits en hexadécimal
	sharpness: number; // variance du laplacien, image grise 256 px
	brightness: number; // moyenne 0-255
	width: number;
	height: number;
	bytes: number;
}

export type CoverReason = 'sharp' | 'exposed' | 'hires';
export interface CoverPick { path: string; score: number; reasons: CoverReason[] }
export interface DuplicateGroup { best: string; paths: string[] }
export interface QualityReport {
	scores: Record<string, number>;
	duplicates: DuplicateGroup[];
	blurry: string[];
	covers: CoverPick[];
}

export const DUPLICATE_BITS = 10; // sur 64
const MAX_BRIGHTNESS_GAP = 40; // deux photos de luminosité très différente ne sont pas des doublons
const BLUR_RATIO = 0.35; // flou : netteté < 35 % de la médiane de l'évènement
const DARK_BLUR_RATIO = 0.15; // photo de nuit : peu de contours, seuil bien plus tolérant
const DARK = 50;
const FULL_SIDE = 1600; // grand côté d'une photo envoyée par l'app

/** dHash d'une image grise 9×8 : un bit par couple de pixels voisins (gauche > droite). */
export function dHash(gray: Uint8Array): string {
	let hex = '';
	for (let y = 0; y < 8; y++) {
		let byte = 0;
		for (let x = 0; x < 8; x++) byte = (byte << 1) | (gray[y * 9 + x] > gray[y * 9 + x + 1] ? 1 : 0);
		hex += byte.toString(16).padStart(2, '0');
	}
	return hex;
}

const BITS = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

export function hamming(a: string, b: string): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) n += BITS[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
	return n;
}

export function laplacianVariance(gray: Uint8Array, width: number, height: number): number {
	let sum = 0, squares = 0, n = 0;
	for (let y = 1; y < height - 1; y++) {
		for (let x = 1; x < width - 1; x++) {
			const i = y * width + x;
			const v = gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width] - 4 * gray[i];
			sum += v;
			squares += v * v;
			n++;
		}
	}
	return n ? squares / n - (sum / n) ** 2 : 0;
}

/** Une image presque unie donne une empreinte quasi vide (ou pleine) qui ressemblerait à toutes les autres. */
const informative = (hash: string) => {
	const ones = hamming(hash, '0000000000000000');
	return ones >= 4 && ones <= 60;
};

/** Groupes de photos quasi identiques (≥ 2), par transitivité (union-find). Ordre : celui des chemins. */
export function duplicateGroups(items: PhotoMetrics[], maxBits = DUPLICATE_BITS): string[][] {
	const list = items.filter((p) => informative(p.dhash)).sort((a, b) => a.path.localeCompare(b.path));
	const parent = list.map((_, i) => i);
	const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
	for (let i = 0; i < list.length; i++) {
		for (let j = i + 1; j < list.length; j++) {
			if (Math.abs(list[i].brightness - list[j].brightness) <= MAX_BRIGHTNESS_GAP && hamming(list[i].dhash, list[j].dhash) <= maxBits) parent[root(j)] = root(i);
		}
	}
	const groups = new Map<number, string[]>();
	list.forEach((p, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), p.path]));
	return [...groups.values()].filter((g) => g.length > 1);
}

const sortedSharpness = (items: PhotoMetrics[]) => items.map((p) => p.sharpness).sort((a, b) => a - b);
function median(items: PhotoMetrics[]): number {
	const s = sortedSharpness(items);
	const mid = s.length >> 1;
	return s.length % 2 ? s[mid] : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

/** 0-100. `reference` = netteté d'une très bonne photo de l'évènement (90e centile). */
export function scorePhoto(p: PhotoMetrics, reference: number): number {
	const sharp = Math.sqrt(Math.min(1, p.sharpness / (reference || 1)));
	const b = p.brightness;
	const exposure = b < 70 ? Math.max(0, (b - 10) / 60) : b > 190 ? Math.max(0, (250 - b) / 60) : 1;
	// L'app réduit les envois à 1600 px (q75) : résolution et poids se jugent sur cette échelle.
	const resolution = Math.min(1, Math.max(p.width, p.height) / FULL_SIDE);
	const weight = Math.min(1, p.bytes / 400_000);
	return Math.round(100 * (0.55 * sharp + 0.2 * exposure + 0.15 * resolution + 0.1 * weight));
}

function scoresOf(items: PhotoMetrics[]): Record<string, number> {
	const s = sortedSharpness(items);
	const reference = s[Math.ceil((s.length - 1) * 0.9)] ?? 0;
	return Object.fromEntries(items.map((p) => [p.path, scorePhoto(p, reference)]));
}

/** Photos peu nettes par rapport au reste de l'évènement, de la pire à la moins pire. Suggestion seulement. */
export function findBlurry(items: PhotoMetrics[]): string[] {
	if (items.length < 2) return [];
	const mid = median(items);
	return items
		.filter((p) => p.sharpness < mid * (p.brightness < DARK ? DARK_BLUR_RATIO : BLUR_RATIO))
		.sort((a, b) => a.sharpness - b.sharpness)
		.map((p) => p.path);
}

function reasonsOf(p: PhotoMetrics, mid: number): CoverReason[] {
	const out: CoverReason[] = [];
	if (p.sharpness >= mid) out.push('sharp');
	if (p.brightness >= 70 && p.brightness <= 190) out.push('exposed');
	if (Math.max(p.width, p.height) >= FULL_SIDE) out.push('hires');
	return out;
}

export function qualityReport(items: PhotoMetrics[]): QualityReport {
	const scores = scoresOf(items);
	const byScore = (a: string, b: string) => scores[b] - scores[a] || a.localeCompare(b);
	const duplicates = duplicateGroups(items).map((g) => {
		const paths = [...g].sort(byScore);
		return { best: paths[0], paths };
	});
	const blurry = findBlurry(items);
	// Couvertures : ni floues, ni deux fois la même scène.
	const skip = new Set([...blurry, ...duplicates.flatMap((d) => d.paths.slice(1))]);
	const mid = median(items);
	const covers = items
		.filter((p) => !skip.has(p.path))
		.sort((a, b) => byScore(a.path, b.path))
		.slice(0, 3)
		.map((p) => ({ path: p.path, score: scores[p.path], reasons: reasonsOf(p, mid) }));
	return { scores, duplicates, blurry, covers };
}

export const coverPicks = (items: PhotoMetrics[]): CoverPick[] => qualityReport(items).covers;

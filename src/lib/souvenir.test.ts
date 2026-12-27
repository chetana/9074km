import { describe, it, expect } from 'vitest'
import { extensionFor, frameAt, minSelection, photosOnly, pickMime, preselect } from './souvenir'

const P = Array.from({ length: 30 }, (_, i) => `2026/10/10/p${String(i).padStart(2, '0')}.jpg`)

describe('vidéo souvenir', () => {
	it('pré-sélection : couverture + début et fin, sans doublon, ordre chronologique', () => {
		const s = preselect(P, P[7]);
		expect(s).toHaveLength(12);
		expect(new Set(s).size).toBe(12);
		expect(s).toContain(P[7]);
		expect(s[0]).toBe(P[0]);
		expect(s.at(-1)).toBe(P[29]);
		expect([...s].sort()).toEqual(s);
		expect(preselect(P.slice(0, 3), null)).toEqual(P.slice(0, 3));
		expect(preselect([], null)).toEqual([]);
		expect(preselect(P, null, 1)).toHaveLength(1);
	});
	it('vidéos exclues et minimum adapté aux petits évènements', () => {
		expect(photosOnly(['a.jpg', 'b.mp4', 'c.HEIC'])).toEqual(['a.jpg', 'c.HEIC']);
		expect([minSelection(30), minSelection(4), minSelection(0)]).toEqual([8, 4, 1]);
	});
	it('minutage : fondu en fin de diapo, pas de fondu après la dernière', () => {
		expect(frameAt(0, 10, 20)).toMatchObject({ index: 0, next: null, alpha: 0 });
		const mid = frameAt(1.6, 10, 20);
		expect(mid.next).toBe(1);
		expect(mid.alpha).toBeCloseTo(0.5);
		expect(frameAt(2, 10, 20).index).toBe(1);
		expect(frameAt(20, 10, 20)).toMatchObject({ index: 9, next: null, progress: 1 });
	});
	it('MP4 si possible, sinon WebM, sinon rien', () => {
		expect(pickMime(() => true, false)).toBe('video/mp4;codecs=avc1');
		expect(pickMime((m) => m.startsWith('video/webm'), true)).toBe('video/webm;codecs=vp9,opus');
		expect(pickMime(() => false, false)).toBeNull();
		expect(extensionFor('video/mp4;codecs=avc1')).toBe('mp4');
		expect(extensionFor('video/webm')).toBe('webm');
	});
});

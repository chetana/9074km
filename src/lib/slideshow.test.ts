import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSlideClock, isVideoPath, slideDuration, slideOrder, stepSlide, SLIDE_MS, VIDEO_TAIL_MS } from './slideshow';

describe('slideOrder', () => {
	it('met les photos d’abord puis les vidéos, chacune dans l’ordre chronologique', () => {
		const paths = ['2026/10/10/a.mp4', '2026/10/11/b.jpg', '2026/10/10/c.jpg', '2026/10/12/d.MOV'];
		expect(slideOrder(paths)).toEqual(['2026/10/10/c.jpg', '2026/10/11/b.jpg', '2026/10/10/a.mp4', '2026/10/12/d.MOV']);
	});
	it('ignore les fichiers qui ne sont ni photo ni vidéo', () => {
		expect(slideOrder(['2026/10/10/note.txt', '2026/10/10/a.jpg'])).toEqual(['2026/10/10/a.jpg']);
		expect(isVideoPath('x/clip.WEBM')).toBe(true);
	});
});

describe('slideDuration', () => {
	it('3,5 s par photo, durée réelle + 0,8 s par vidéo', () => {
		expect(slideDuration('a.jpg')).toBe(SLIDE_MS);
		expect(SLIDE_MS).toBe(3500);
		expect(slideDuration('a.mp4', 12)).toBe(12000 + VIDEO_TAIL_MS);
		expect(VIDEO_TAIL_MS).toBe(800);
	});
	it('durée de vidéo inconnue ou invalide : repli sur la durée d’une photo', () => {
		for (const d of [undefined, NaN, Infinity, 0]) expect(slideDuration('a.mp4', d)).toBe(SLIDE_MS);
	});
});

describe('stepSlide (avance et fin)', () => {
	it('avance, recule, reste au début', () => {
		expect(stepSlide(0, 1, 3)).toEqual({ index: 1, ended: false });
		expect(stepSlide(1, -1, 3)).toEqual({ index: 0, ended: false });
		expect(stepSlide(0, -1, 3)).toEqual({ index: 0, ended: false });
	});
	it('après la dernière : fin, sans dépasser', () => {
		expect(stepSlide(2, 1, 3)).toEqual({ index: 2, ended: true });
	});
});

describe('createSlideClock (pause)', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('déclenche à échéance une seule fois', () => {
		const done = vi.fn();
		createSlideClock(done).start(3500);
		vi.advanceTimersByTime(3499);
		expect(done).not.toHaveBeenCalled();
		vi.advanceTimersByTime(5000);
		expect(done).toHaveBeenCalledTimes(1);
	});
	it('la pause garde le temps restant', () => {
		const done = vi.fn();
		const c = createSlideClock(done);
		c.start(3500);
		vi.advanceTimersByTime(2000);
		c.pause();
		vi.advanceTimersByTime(60_000);
		expect(done).not.toHaveBeenCalled();
		c.resume();
		vi.advanceTimersByTime(1499);
		expect(done).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(done).toHaveBeenCalledTimes(1);
	});
	it('start pendant la pause reste en pause ; stop ne laisse aucun timer', () => {
		const done = vi.fn();
		const c = createSlideClock(done);
		c.pause();
		c.start(1000);
		vi.advanceTimersByTime(5000);
		expect(done).not.toHaveBeenCalled();
		c.resume();
		c.stop();
		vi.advanceTimersByTime(5000);
		expect(done).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(0);
	});
});

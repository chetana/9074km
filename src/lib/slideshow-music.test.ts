import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMusic } from './slideshow-music';

const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
const node = () => ({ connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), type: '', gain: param(), frequency: param(), detune: param() });
let ctx: any;
class FakeCtx {
	currentTime = 0;
	destination = {};
	createGain = vi.fn(node);
	createOscillator = vi.fn(node);
	createBiquadFilter = vi.fn(node);
	resume = vi.fn(async () => {});
	close = vi.fn(async () => {});
	constructor() { ctx = this; }
}

describe('musique douce', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('ne crée rien avant start, puis joue à bas niveau', () => {
		ctx = undefined;
		const m = createMusic(() => new FakeCtx() as unknown as AudioContext);
		expect(ctx).toBeUndefined();
		m.start();
		expect(ctx.resume).toHaveBeenCalled();
		expect(ctx.createOscillator).toHaveBeenCalled();
		const master = ctx.createGain.mock.results[0].value;
		expect(master.gain.linearRampToValueAtTime.mock.calls[0][0]).toBeLessThanOrEqual(0.1);
		m.stop();
	});
	it('stop coupe tout : contexte fermé, plus aucun timer', () => {
		const m = createMusic(() => new FakeCtx() as unknown as AudioContext);
		m.start();
		m.stop();
		vi.advanceTimersByTime(2000);
		expect(ctx.close).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(0);
	});
	it('sans WebAudio : start renvoie false sans erreur', () => {
		const m = createMusic(() => { throw new Error('no audio'); });
		expect(m.start()).toBe(false);
		m.stop();
	});
});

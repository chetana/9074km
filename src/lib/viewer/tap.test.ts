import { describe, it, expect, vi, afterEach } from 'vitest';
import { createTapDetector } from './tap';

afterEach(() => vi.useRealTimers());
const setup = () => {
	vi.useFakeTimers();
	const onSingle = vi.fn();
	const onDouble = vi.fn();
	return { d: createTapDetector({ onSingle, onDouble }), onSingle, onDouble };
};

describe('tap et double-tap', () => {
	it('un tap seul n’agit qu’après le délai', () => {
		const { d, onSingle } = setup();
		d.tap({ x: 10, y: 10 });
		expect(onSingle).not.toHaveBeenCalled();
		vi.advanceTimersByTime(300);
		expect(onSingle).toHaveBeenCalledTimes(1);
	});
	it('deux taps rapprochés = un double, jamais un simple', () => {
		const { d, onSingle, onDouble } = setup();
		d.tap({ x: 10, y: 10 });
		vi.advanceTimersByTime(100);
		d.tap({ x: 18, y: 12 });
		vi.advanceTimersByTime(500);
		expect(onDouble).toHaveBeenCalledWith({ x: 18, y: 12 });
		expect(onSingle).not.toHaveBeenCalled();
	});
	it('deux taps éloignés restent deux taps simples', () => {
		const { d, onSingle, onDouble } = setup();
		d.tap({ x: 10, y: 10 });
		d.tap({ x: 200, y: 10 });
		vi.advanceTimersByTime(500);
		expect(onDouble).not.toHaveBeenCalled();
		expect(onSingle).toHaveBeenCalledTimes(2);
	});
	it('cancel oublie le tap en attente', () => {
		const { d, onSingle } = setup();
		d.tap({ x: 1, y: 1 });
		d.cancel();
		vi.advanceTimersByTime(500);
		expect(onSingle).not.toHaveBeenCalled();
	});
});

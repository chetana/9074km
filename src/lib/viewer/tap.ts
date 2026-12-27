import type { Point } from './zoom';

/** Sépare tap simple et double-tap (doigt, stylet ou souris) : le simple attend la fin du délai. */
export function createTapDetector({ onSingle, onDouble, delay = 280, slop = 40 }: { onSingle: () => void; onDouble: (p: Point) => void; delay?: number; slop?: number }) {
	let last: Point | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const cancel = () => { clearTimeout(timer); last = null; };
	return {
		cancel,
		tap(p: Point) {
			if (last) {
				const near = Math.hypot(p.x - last.x, p.y - last.y) <= slop;
				cancel();
				if (near) return onDouble(p);
				onSingle();
			}
			last = p;
			timer = setTimeout(() => { last = null; onSingle(); }, delay);
		}
	};
}

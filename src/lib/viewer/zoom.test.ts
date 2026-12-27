import { describe, it, expect } from 'vitest';
import { IDENTITY, containSize, clampZoom, zoomAround, pinchZoom, rubberZoom, MAX_SCALE } from './zoom';

const box = { w: 400, h: 800 };
const content = { w: 400, h: 400 };

describe('zoom de la visionneuse', () => {
	it('taille affichée en « contain », sans agrandir au-delà de la boîte', () => {
		expect(containSize({ w: 1600, h: 800 }, box)).toEqual({ w: 400, h: 200 });
		expect(containSize({ w: 100, h: 200 }, box)).toEqual({ w: 400, h: 800 });
		expect(containSize({ w: 0, h: 0 }, box)).toEqual(box);
	});
	it('le point visé reste sous le doigt', () => {
		const z = zoomAround(IDENTITY, 2, { x: 100, y: -50 });
		expect(z).toEqual({ scale: 2, x: -100, y: 50 });
	});
	it('borne l’échelle à 1×–4× et le déplacement aux bords de l’image', () => {
		expect(clampZoom({ scale: 9, x: 0, y: 0 }, box, content).scale).toBe(MAX_SCALE);
		expect(clampZoom({ scale: 0.5, x: 30, y: 30 }, box, content)).toEqual(IDENTITY);
		// 2× : image 800×800 dans 400×800 → ±200 en x, rien en y
		expect(clampZoom({ scale: 2, x: 999, y: -999 }, box, content)).toEqual({ scale: 2, x: 200, y: 0 });
	});
	it('pincement : écartement ×2 autour du milieu, et le milieu qui glisse déplace l’image', () => {
		const start = { zoom: IDENTITY, dist: 100, mid: { x: 0, y: 0 } };
		expect(pinchZoom(start, 200, { x: 0, y: 0 })).toEqual({ scale: 2, x: 0, y: 0 });
		expect(pinchZoom(start, 200, { x: 30, y: 10 })).toEqual({ scale: 2, x: 30, y: 10 });
	});
	it('rebond : le dépassement pendant le geste est freiné, pas bloqué', () => {
		const r = rubberZoom({ scale: 2, x: 300, y: 0 }, box, content);
		expect(r.x).toBeGreaterThan(200);
		expect(r.x).toBeLessThan(300);
		expect(rubberZoom({ scale: 5, x: 0, y: 0 }, box, content).scale).toBeLessThan(5);
		expect(rubberZoom({ scale: 5, x: 0, y: 0 }, box, content).scale).toBeGreaterThan(MAX_SCALE);
	});
});

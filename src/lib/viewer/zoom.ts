// Géométrie pure du zoom : x/y = décalage de l'image depuis le centre de la boîte, appliqué AVANT l'échelle
// (transform: translate(x, y) scale(s), origine au centre). Les points visés sont relatifs à ce même centre.
export interface Zoom { scale: number; x: number; y: number }
export interface Point { x: number; y: number }
export interface Size { w: number; h: number }

export const MAX_SCALE = 4;
export const IDENTITY: Zoom = { scale: 1, x: 0, y: 0 };

/** Taille réellement peinte par object-fit: contain dans un élément qui remplit la boîte. */
export function containSize(natural: Size, box: Size): Size {
	if (!natural.w || !natural.h) return { ...box };
	const k = Math.min(box.w / natural.w, box.h / natural.h);
	return { w: natural.w * k, h: natural.h * k };
}

const limit = (scale: number, box: number, content: number) => Math.max(0, (content * scale - box) / 2);
const within = (v: number, max: number) => Math.min(max, Math.max(-max, v)) + 0; // + 0 : jamais de -0

export function clampZoom(z: Zoom, box: Size, content: Size): Zoom {
	const scale = Math.min(MAX_SCALE, Math.max(1, z.scale));
	return { scale, x: within(z.x, limit(scale, box.w, content.w)), y: within(z.y, limit(scale, box.h, content.h)) };
}

export function zoomAround(z: Zoom, scale: number, p: Point): Zoom {
	const k = scale / z.scale;
	return { scale, x: p.x - (p.x - z.x) * k + 0, y: p.y - (p.y - z.y) * k + 0 };
}

export function pinchZoom(start: { zoom: Zoom; dist: number; mid: Point }, dist: number, mid: Point): Zoom {
	const z = zoomAround(start.zoom, start.zoom.scale * (dist / Math.max(1, start.dist)), start.mid);
	return { scale: z.scale, x: z.x + mid.x - start.mid.x, y: z.y + mid.y - start.mid.y };
}

/** Pendant le geste : au-delà des bornes, on suit le doigt à 1/3 ; le relâcher revient avec clampZoom. */
export function rubberZoom(z: Zoom, box: Size, content: Size): Zoom {
	const c = clampZoom(z, box, content);
	const soft = (v: number, bound: number) => bound + (v - bound) * 0.35;
	return { scale: soft(z.scale, c.scale), x: soft(z.x, c.x), y: soft(z.y, c.y) };
}

// View Transitions, avec repli immédiat (navigateur sans l'API ou « moins d'animations »).
import { tick } from 'svelte';

type Target = () => HTMLElement | null | undefined;
const NAME = 'coffre-media';

function named(el: HTMLElement | null | undefined, on: boolean) {
	el?.style.setProperty('view-transition-name', on ? NAME : '');
}

export function transition(update: () => void, { from, to }: { from?: Target; to?: Target } = {}) {
	const doc = typeof document === 'undefined' ? null : document;
	if (!doc?.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return update();
	const a = from?.();
	let b: HTMLElement | null | undefined;
	named(a, true);
	doc.documentElement.dataset.vt = '';
	const t = doc.startViewTransition(async () => {
		named(a, false);
		update();
		await tick();
		b = to?.();
		// Au plus 150 ms : le rendu est figé tant qu'on attend.
		if (b instanceof HTMLImageElement) await Promise.race([b.decode().catch(() => {}), new Promise((r) => setTimeout(r, 150))]);
		named(b, true);
	});
	t.ready.catch(() => {}); // transition sautée (une autre démarre) : l'état est quand même appliqué
	void t.finished.finally(() => { named(b, false); delete doc.documentElement.dataset.vt; });
}

// Vignette → visionneuse (et retour) : seule la vignette visible à l'écran porte le nom, le temps de la transition.
function tileImg(path: string | null | undefined) {
	if (!path) return null;
	const all = document.querySelectorAll<HTMLElement>(`[data-media="${CSS.escape(path)}"] img`);
	const img = all[all.length - 1];
	const r = img?.getBoundingClientRect();
	return r && r.bottom > 0 && r.top < innerHeight ? img : null;
}
const viewerImg = () => document.querySelector<HTMLImageElement>('.viewer-backdrop img[data-current]');

export const morphOpen = (path: string, update: () => void) => transition(update, { from: () => tileImg(path), to: viewerImg });
export function morphClose(update: () => void) {
	const img = typeof document === 'undefined' ? null : viewerImg();
	transition(update, { from: () => img, to: () => tileImg(img?.getAttribute('alt')) });
}

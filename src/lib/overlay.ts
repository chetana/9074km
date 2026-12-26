// Plein écran : focus piégé + « retour » du téléphone qui ferme le plein écran au lieu de quitter l'évènement.
const FOCUSABLE = 'button:not([disabled]), [href], input, video[controls], [tabindex]:not([tabindex="-1"])';

export function focusTrap(node: HTMLElement) {
	const previous = document.activeElement as HTMLElement | null;
	node.focus();
	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Tab') return;
		const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
		if (items.length === 0) return e.preventDefault();
		const first = items[0];
		const last = items[items.length - 1];
		const active = document.activeElement;
		if (e.shiftKey && (active === first || active === node)) { e.preventDefault(); last.focus(); }
		else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
	}
	node.addEventListener('keydown', onKey);
	return {
		destroy() {
			node.removeEventListener('keydown', onKey);
			previous?.focus?.({ preventScroll: true });
		}
	};
}

/**
 * Ajoute une entrée d'historique pour le plein écran. « Retour » appelle onBack ; close() (bouton ✕) consomme l'entrée.
 * L'état de navigation du coffre est recopié : son écouteur popstate retrouve exactement la même vue.
 */
export function pushOverlayEntry(onBack: () => void) {
	let open = true;
	history.pushState({ ...(history.state ?? {}), overlay: true }, '');
	const pop = () => {
		open = false;
		window.removeEventListener('popstate', pop);
		onBack();
	};
	window.addEventListener('popstate', pop);
	return {
		close() {
			if (open) history.back();
		},
		/** Démontage sans action utilisateur (changement de vue) : retire seulement l'écouteur. */
		dispose() {
			open = false;
			window.removeEventListener('popstate', pop);
		}
	};
}

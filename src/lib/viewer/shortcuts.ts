export type ViewerAction = 'prev' | 'next' | 'close' | 'fullscreen' | 'download' | 'copy' | 'react' | 'help' | 'zoomIn' | 'zoomOut' | 'zoomReset';

const KEYS: Record<string, ViewerAction> = {
	arrowleft: 'prev', arrowright: 'next', escape: 'close', f: 'fullscreen', d: 'download', c: 'copy', r: 'react',
	'?': 'help', '+': 'zoomIn', '=': 'zoomIn', '-': 'zoomOut', '0': 'zoomReset'
};
const REPEATABLE: ViewerAction[] = ['prev', 'next', 'zoomIn', 'zoomOut'];

/** Action d'une touche ; null dans un champ (sauf Échap), sur une vidéo, ou avec un modificateur (raccourci du navigateur). */
export function viewerShortcut(e: KeyboardEvent): ViewerAction | null {
	if (e.ctrlKey || e.metaKey || e.altKey) return null;
	const action = KEYS[e.key.toLowerCase()];
	if (!action) return null;
	if (e.repeat && !REPEATABLE.includes(action)) return null;
	if (action !== 'close' && (e.target as Element | null)?.closest?.('input, textarea, select, video, [contenteditable="true"]')) return null;
	return action;
}

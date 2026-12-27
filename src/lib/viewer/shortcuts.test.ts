import { describe, it, expect } from 'vitest';
import { viewerShortcut } from './shortcuts';

const key = (k: string, o: Record<string, unknown> = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, repeat: false, target: null, ...o }) as unknown as KeyboardEvent;
const field = { closest: (s: string) => (s.includes('input') ? {} : null) };

describe('raccourcis clavier de la visionneuse', () => {
	it('associe les touches aux actions, majuscules comprises', () => {
		expect(['ArrowLeft', 'ArrowRight', 'Escape', 'f', 'D', 'c', 'R', '?', '+', '-', '0'].map((k) => viewerShortcut(key(k))))
			.toEqual(['prev', 'next', 'close', 'fullscreen', 'download', 'copy', 'react', 'help', 'zoomIn', 'zoomOut', 'zoomReset']);
		expect(viewerShortcut(key('z'))).toBeNull();
	});
	it('se tait avec Ctrl, Meta ou Alt', () => {
		for (const m of ['ctrlKey', 'metaKey', 'altKey']) expect(viewerShortcut(key('d', { [m]: true }))).toBeNull();
	});
	it('se tait dans un champ de saisie, sauf Échap', () => {
		expect(viewerShortcut(key('f', { target: field }))).toBeNull();
		expect(viewerShortcut(key('ArrowLeft', { target: field }))).toBeNull();
		expect(viewerShortcut(key('Escape', { target: field }))).toBe('close');
	});
	it('touche maintenue : la navigation répète, les bascules non', () => {
		expect(viewerShortcut(key('ArrowRight', { repeat: true }))).toBe('next');
		expect(viewerShortcut(key('r', { repeat: true }))).toBeNull();
	});
});

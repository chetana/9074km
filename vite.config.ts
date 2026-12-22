import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
	plugins: [
		sveltekit(),
		VitePWA({
			registerType: 'autoUpdate',
			manifest: false,
			workbox: {
				globPatterns: ['**/*.{js,css,ico,png,svg,webp}'],
				navigateFallback: null,
				importScripts: ['/push-sw.js'],
			}
		}),
	],
	test: {
		environment: 'node',
		// Les tests Postgres (TEST_PG_URL) partagent une base : pas de fichiers en parallèle.
		fileParallelism: false,
		include: ['src/**/*.test.ts'],
	},
});

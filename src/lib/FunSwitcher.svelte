<script lang="ts">
	import { Gamepad2, BookOpen } from 'lucide-svelte';

	// Bascule discrète entre les deux espaces « fun » : chaque espace garde sa propre route/vue.
	let { active, lang = 'fr' }: { active: 'scenarios' | 'histoires'; lang?: 'fr' | 'kh' } = $props();
	const t = (fr: string, kh: string) => (lang === 'kh' ? kh : fr);
</script>

<nav class="fun-switch" aria-label={t('Espaces jeux', 'កន្លែងល្បែង')}>
	<a href="/scenarios" class:active={active === 'scenarios'} aria-current={active === 'scenarios' ? 'page' : undefined}>
		<Gamepad2 size={18} strokeWidth={2} aria-hidden="true" />
		<span lang={lang === 'kh' ? 'km' : 'fr'}>{t('Scénarios', 'សេណារីយ៉ូ')}</span>
	</a>
	<a href="/histoires" class:active={active === 'histoires'} aria-current={active === 'histoires' ? 'page' : undefined}>
		<BookOpen size={18} strokeWidth={2} aria-hidden="true" />
		<span lang={lang === 'kh' ? 'km' : 'fr'}>{t('Histoires', 'រឿង')}</span>
	</a>
</nav>

<style>
	.fun-switch {
		display: inline-flex;
		align-self: flex-start;
		gap: 4px;
		padding: 4px;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--line, var(--border-soft));
		box-shadow: 0 2px 0 rgba(34, 53, 43, 0.04), 0 16px 28px -24px rgba(46, 106, 78, 0.5);
		max-width: 100%;
	}

	.fun-switch a {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 0 14px;
		border-radius: 999px;
		min-height: 44px;
		color: var(--text-secondary);
		text-decoration: none;
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.4;
		white-space: nowrap;
		transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
	}

	.fun-switch a:hover {
		background: var(--bg-2, var(--surface-2));
		color: var(--leaf-deep, var(--accent-deep));
	}

	.fun-switch a:active { transform: scale(0.96); }

	.fun-switch a:focus-visible {
		outline: 3px solid var(--focus, var(--accent-deep));
		outline-offset: 2px;
	}

	.fun-switch a.active {
		background: var(--leaf-wash, var(--raised));
		color: var(--leaf-deep, var(--accent-deep));
		font-family: var(--font-display);
		font-weight: 700;
	}

	@media (prefers-reduced-motion: reduce) {
		.fun-switch a {
			transition: none;
		}
		.fun-switch a:active { transform: none; }
	}
</style>

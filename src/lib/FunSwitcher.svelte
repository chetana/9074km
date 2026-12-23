<script lang="ts">
	import { Gamepad2, BookOpen } from 'lucide-svelte';

	// Bascule discrète entre les deux espaces « fun » : chaque espace garde sa propre route/vue.
	let { active, lang = 'fr' }: { active: 'scenarios' | 'histoires'; lang?: 'fr' | 'kh' } = $props();
	const t = (fr: string, kh: string) => (lang === 'kh' ? kh : fr);
</script>

<nav class="fun-switch" aria-label={t('Espaces jeux', 'កន្លែងល្បែង')}>
	<a href="/scenarios" class:active={active === 'scenarios'} aria-current={active === 'scenarios' ? 'page' : undefined}>
		<Gamepad2 size={16} strokeWidth={2} />
		<span lang={lang === 'kh' ? 'km' : 'fr'}>{t('Scénarios', 'សេណារីយ៉ូ')}</span>
	</a>
	<a href="/histoires" class:active={active === 'histoires'} aria-current={active === 'histoires' ? 'page' : undefined}>
		<BookOpen size={16} strokeWidth={2} />
		<span lang={lang === 'kh' ? 'km' : 'fr'}>{t('Histoires', 'រឿង')}</span>
	</a>
</nav>

<style>
	.fun-switch {
		display: inline-flex;
		align-self: flex-start;
		gap: 0.2rem;
		padding: 0.22rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface) 82%, transparent);
		border: 1px solid var(--border-soft);
		box-shadow: var(--shadow-sm);
		max-width: 100%;
	}

	.fun-switch a {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.45rem 0.75rem;
		border-radius: 999px;
		min-height: 36px;
		color: var(--text-secondary);
		text-decoration: none;
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1.6;
		white-space: nowrap;
		transition: background 0.18s ease, color 0.18s ease;
	}

	.fun-switch a:focus-visible {
		outline: 3px solid var(--accent-deep);
		outline-offset: 2px;
	}

	.fun-switch a.active {
		background: linear-gradient(150deg, var(--accent), var(--accent-warm));
		color: var(--on-accent);
		font-family: var(--font-display);
		font-weight: 600;
		box-shadow: var(--shadow-accent);
	}

	@media (prefers-reduced-motion: reduce) {
		.fun-switch a {
			transition: none;
		}
	}
</style>

<script lang="ts">
	import { ArrowLeft } from 'lucide-svelte';

	interface Props {
		year: string | null;
		month: string | null;
		day: string | null;
		fileCount?: number | null;
		onCoffre: () => void;
		onYear: () => void;
		onMonth: () => void;
		/** Vue d'un évènement ouverte : retour vers la liste des évènements. */
		onEventBack?: (() => void) | null;
	}

	let { year, month, day, fileCount = null, onCoffre, onYear, onMonth, onEventBack = null }: Props = $props();

	// Titre contextuel + un seul bouton retour, plutôt qu'une pile de pilules — le fil d'Ariane
	// complet reste affiché en sous-titre discret (plan de modernisation P6, 22/09/2026).
	const isRoot = $derived(!onEventBack && !year && !month && !day);
	const title = $derived(onEventBack ? 'Évènement' : (day ?? month ?? year ?? 'Coffre'));
	const onBack = $derived(onEventBack ?? (day ? onMonth : month ? onYear : year ? onCoffre : null));
	// À la racine, le titre « Coffre · ប្រអប់ » suffit : pas de sous-titre « Coffre » dupliqué.
	const trail = $derived(
		onEventBack ? 'Coffre › Évènements' : isRoot ? '' : ['Coffre', year, month].filter((p): p is string => !!p).join(' › ')
	);
</script>

<nav class="breadcrumb">
	{#if onBack}
		<button class="back-btn" onclick={onBack} aria-label="Retour"><ArrowLeft size={18} /></button>
	{/if}
	<div class="breadcrumb-txt">
		<span class="title">
			{#if onEventBack}Évènement · <span lang="km">ព្រឹត្តិការណ៍</span>{:else if !day && !month && !year}Coffre · <span lang="km">ប្រអប់</span>{:else}{title}{/if}{#if fileCount !== null}&thinsp;<span class="count">({fileCount})</span>{/if}
		</span>
		{#if trail && trail !== title}<span class="trail">{trail}</span>{/if}
	</div>
</nav>

<style>
	.breadcrumb {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex: 1;
		min-width: 0;
		overflow: hidden;
	}

	.back-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: var(--btn-tap);
		height: var(--btn-tap);
		flex-shrink: 0;
		border-radius: var(--radius-sm);
		color: var(--ink-soft, var(--text-secondary));
		transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
	}
	.back-btn:hover {
		background: var(--leaf-wash, var(--raised));
		color: var(--leaf-deep, var(--accent-text));
	}
	.back-btn:active { transform: scale(0.94); }

	.breadcrumb-txt {
		display: flex;
		flex-direction: column;
		gap: 0;
		min-width: 0;
		overflow: hidden;
	}

	.title {
		font-family: var(--font-display);
		font-size: var(--fs-xl);
		font-weight: 700;
		line-height: 1.15;
		color: var(--text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.title :lang(km) { font-size: var(--fs-xl); font-weight: 500; color: var(--text-secondary); }

	.trail {
		font-size: var(--fs-xs);
		color: var(--text-secondary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.count {
		font-size: var(--fs-sm);
		color: var(--muted-text);
		font-weight: 400;
	}
</style>

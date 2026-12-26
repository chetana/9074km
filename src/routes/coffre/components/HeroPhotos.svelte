<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Pause, Play } from 'lucide-svelte';
	import { ogImageUrl } from '$lib/api';
	import { HERO_MS } from '$lib/event-hero';
	import { T } from '$lib/events-i18n';

	// Fondu enchaîné lent. Seules la photo affichée, la précédente (qui s'efface) et la suivante sont dans la page.
	let { photos, suspended = false }: { photos: string[]; suspended?: boolean } = $props();

	let index = $state(0);
	let previous = $state(0);
	let held = $state(false);
	let tabHidden = $state(false);
	let still = $state(true); // prefers-reduced-motion (vrai tant qu'on ne sait pas)

	const animated = $derived(!still && photos.length > 1);
	const current = $derived(index < photos.length ? index : 0);
	const mounted = $derived(animated ? new Set([previous, current, (current + 1) % photos.length]) : new Set([0]));

	onMount(() => {
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		const motion = () => (still = mq.matches);
		const visibility = () => (tabHidden = document.visibilityState === 'hidden');
		motion();
		visibility();
		mq.addEventListener('change', motion);
		document.addEventListener('visibilitychange', visibility);
		return () => {
			mq.removeEventListener('change', motion);
			document.removeEventListener('visibilitychange', visibility);
		};
	});

	$effect(() => {
		if (!animated || held || tabHidden || suspended) return;
		const from = current;
		const t = setTimeout(() => {
			previous = from;
			index = (from + 1) % untrack(() => photos.length);
		}, HERO_MS);
		return () => clearTimeout(t);
	});
</script>

<div class="hero-photos" data-index={animated ? current : 0} data-count={photos.length}>
	{#each photos as p, i (p)}
		{#if mounted.has(i)}
			<img src={ogImageUrl(p, 800)} alt="" class:on={!animated || i === current} class:zoom={animated} />
		{/if}
	{/each}
</div>
{#if animated}
	<button class="dots" onclick={() => (held = !held)} aria-pressed={held} aria-label={held ? `${T.heroPlay.fr} · ${T.heroPlay.kh}` : `${T.heroPause.fr} · ${T.heroPause.kh}`}>
		{#if held}<Play size={14} aria-hidden="true" />{:else}<Pause size={14} aria-hidden="true" />{/if}
		<span aria-hidden="true">{current + 1}/{photos.length}</span>
	</button>
{/if}

<style>
	.hero-photos { position: absolute; inset: 0; }
	img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 1.2s ease, transform 0s linear 1.2s; }
	img.on { opacity: 1; }
	img.zoom.on { transform: scale(1.07); transition: opacity 1.2s ease, transform 7.2s linear; }
	.dots {
		position: absolute; top: var(--space-3); left: var(--space-3); z-index: 2; min-width: var(--btn-tap); height: var(--btn-tap);
		display: inline-flex; align-items: center; justify-content: center; gap: 4px; padding: 0 var(--space-3);
		border-radius: var(--radius-full); background: color-mix(in srgb, var(--surface) 88%, transparent);
		color: var(--text); font-size: var(--fs-md); box-shadow: var(--shadow-sm); font-variant-numeric: tabular-nums;
	}
</style>

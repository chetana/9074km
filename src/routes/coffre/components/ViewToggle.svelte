<script lang="ts">
	import { T } from '$lib/events-i18n';
	import { G } from '$lib/gifts-i18n';
	import type { CoffreView } from '$lib/gifts-types';

	interface Props {
		view: CoffreView;
		onChange: (v: CoffreView) => void;
	}
	let { view, onChange }: Props = $props();

	const tabs = [
		{ id: 'dates', label: T.datesTab },
		{ id: 'events', label: T.eventsTab },
		{ id: 'gifts', label: G.giftsTab }
	] as const;
</script>

<div class="toggle" role="group" aria-label="Vue du coffre · ទិដ្ឋភាពប្រអប់">
	{#each tabs as tab (tab.id)}
		<button class="seg" class:active={view === tab.id} aria-pressed={view === tab.id} onclick={() => onChange(tab.id)}>
			<span class="kh" lang="km">{tab.label.kh}</span>
			<span class="fr">{tab.label.fr}</span>
		</button>
	{/each}
</div>

<style>
	.toggle {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-1);
		margin: var(--space-3) auto 0;
		width: calc(100% - 2 * var(--space-4));
		max-width: 860px;
		padding: 4px;
		background: var(--surface);
		border: 1px solid var(--line, var(--border-soft));
		border-radius: 22px;
		box-shadow: 0 2px 0 rgba(34, 53, 43, 0.04), 0 14px 26px -22px rgba(46, 106, 78, 0.45);
		flex-shrink: 0;
		position: relative;
		z-index: 1;
	}
	.seg {
		min-height: var(--btn-tap);
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		border-radius: 18px;
		color: var(--text-secondary);
		padding: 4px var(--space-2);
		transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
	}
	.seg:hover {
		background: var(--bg-2, var(--surface-2));
		color: var(--leaf-deep, var(--accent-text));
	}
	.seg:active { transform: scale(0.96); }
	.seg:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
	.seg.active {
		background: var(--leaf-wash, var(--raised));
		color: var(--leaf-deep, var(--accent-text));
	}
	.kh {
		font-size: var(--fs-xl);
		font-weight: 600;
		line-height: var(--lh-kh);
	}
	.fr {
		font-family: var(--font-display);
		font-size: var(--fs-sm);
		font-weight: 600;
		line-height: 1.1;
		margin-top: -2px;
	}
	@media (max-width: 360px) {
		.seg { padding: 4px 2px; }
		.fr { font-size: var(--fs-xs); }
	}
	@media (prefers-reduced-motion: reduce) {
		.seg { transition: none; }
	}
</style>

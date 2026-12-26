<script lang="ts">
	import { X, ListChecks, ListX } from 'lucide-svelte';
	import { T } from '$lib/events-i18n';
	import { S } from '$lib/selection-i18n';
	import { fillT } from '$lib/events-ui';
	import { khmerDigits } from '$lib/selection-bulk';

	interface Label { fr: string; kh: string }
	export interface SelectionAction {
		id: string;
		label: Label;
		/** nom accessible plus précis que le libellé court */
		title?: Label;
		icon: typeof X;
		onclick: () => void;
		disabled?: boolean;
		danger?: boolean;
	}
	interface Props {
		count: number;
		hint?: Label | null;
		allSelected: boolean;
		onToggleAll?: (() => void) | null;
		onClose: () => void;
		actions: SelectionAction[];
	}
	let { count, hint = null, allSelected, onToggleAll = null, onClose, actions }: Props = $props();

	let barH = $state(0);
	// Les toasts se posent au-dessus de la barre flottante.
	$effect(() => {
		document.documentElement.style.setProperty('--selbar-h', `${barH ? barH + 8 : 0}px`);
		return () => document.documentElement.style.removeProperty('--selbar-h');
	});
	const all = $derived(allSelected ? S.deselectAll : T.selectAll);
</script>

<div class="selbar">
	<!-- Ancre de hauteur nulle : l'en-tête se pose par-dessus, la grille ne bouge pas sous le doigt. -->
	<div class="anchor">
		<div class="head">
			<button class="act ghost" onclick={onClose} aria-label="{S.quitSelection.fr} · {S.quitSelection.kh}"><X size={22} aria-hidden="true" /></button>
			<p class="count" aria-live="polite">
				{#if hint && count === 0}<span>{hint.fr}</span><span class="kh" lang="km">{hint.kh}</span>
				{:else}<span>{fillT(S.selectedN.fr, { n: count })}</span><span class="kh" lang="km">{S.selectedN.kh.replace('{n}', khmerDigits(count))}</span>{/if}
			</p>
			{#if onToggleAll}
				<button class="all" onclick={onToggleAll} aria-label="{all.fr} · {all.kh}">
					{#if allSelected}<ListX size={18} aria-hidden="true" />{:else}<ListChecks size={18} aria-hidden="true" />{/if}
					<span class="all-txt"><span>{allSelected ? 'Aucun' : 'Tout'}</span><span class="kh" lang="km">{allSelected ? 'គ្មាន' : 'ទាំងអស់'}</span></span>
				</button>
			{/if}
		</div>
	</div>
	<div class="bar" role="toolbar" aria-label="{S.selectionActions.fr} · {S.selectionActions.kh}" bind:offsetHeight={barH}>
		{#each actions as a (a.id)}
			{@const Icon = a.icon}
			{@const name = a.title ?? a.label}
			<button class="act {a.id}" class:danger={a.danger} disabled={a.disabled} onclick={a.onclick} aria-label="{name.fr} · {name.kh}">
				<Icon size={22} aria-hidden="true" /><span>{a.label.fr}</span><span class="kh" lang="km">{a.label.kh}</span>
			</button>
		{/each}
	</div>
</div>

<style>
	.selbar { display: contents; }
	.anchor { position: sticky; top: 0; height: 0; z-index: 5; flex-shrink: 0; }
	.head {
		position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center; gap: var(--space-2);
		padding: var(--space-2) var(--space-3); min-height: 4rem;
		background: color-mix(in srgb, var(--surface) 90%, transparent); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
		border-bottom: 1px solid var(--border); box-shadow: var(--shadow-sm);
	}
	.count { flex: 1; min-width: 0; display: flex; flex-direction: column; font-weight: 600; font-size: var(--fs-md); line-height: 1.25; color: var(--text); }
	.count .kh { font-size: var(--fs-lg); font-weight: 400; line-height: var(--lh-kh); }
	.all { min-height: var(--btn-tap); min-width: var(--btn-tap); display: flex; align-items: center; gap: var(--space-1); padding: 0 var(--space-3); border-radius: var(--radius-full); background: var(--raised); color: var(--text); font-weight: 600; font-size: var(--fs-sm); flex-shrink: 0; }
	.all-txt { display: flex; flex-direction: column; line-height: 1.2; text-align: left; }
	.all .kh { font-size: 1rem; line-height: var(--lh-kh); }
	.bar {
		position: fixed; z-index: 40; left: var(--space-2); right: var(--space-2); margin: 0 auto; max-width: 34rem;
		bottom: calc(var(--dock-h, 0px) + 8px + var(--dock-gap, 8px) + env(safe-area-inset-bottom, 0px));
		display: flex; gap: 2px; padding: 5px;
		background: color-mix(in srgb, var(--surface) 86%, transparent); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
		border: 1px solid var(--border); border-radius: 1.4rem; box-shadow: var(--shadow-lg);
	}
	.act { min-width: var(--btn-tap); min-height: var(--btn-tap); display: flex; align-items: center; justify-content: center; border-radius: var(--radius-md); color: var(--text); }
	.act.ghost { flex-shrink: 0; color: var(--text-secondary); }
	.bar .act { flex: 1 1 0; flex-direction: column; gap: 1px; min-height: 3.75rem; padding: var(--space-1) 1px; font-size: var(--fs-sm); font-weight: 600; line-height: 1.2; }
	.bar .act .kh { font-size: 1rem; font-weight: 400; line-height: var(--lh-kh); white-space: nowrap; }
	.bar .act:hover:not(:disabled) { background: var(--raised); }
	.bar .act.danger { color: var(--terra-deep); }
	.bar .act.danger:hover:not(:disabled) { background: var(--terra-wash); }
	.act:focus-visible, .all:focus-visible { outline: 3px solid var(--focus); outline-offset: -2px; }
	.act:disabled { opacity: 0.4; }
</style>

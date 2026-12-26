<script lang="ts">
	import BottomSheet from '$lib/BottomSheet.svelte';
	import { focusTrap } from '$lib/overlay';
	import { T } from '$lib/events-i18n';

	interface Label { fr: string; kh: string }
	interface Props {
		open: boolean;
		title: Label;
		note: Label;
		confirm: Label;
		danger?: boolean;
		onConfirm: () => void;
		onclose: () => void;
	}
	let { open, title, note, confirm, danger = false, onConfirm, onclose }: Props = $props();

	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.preventDefault();
		e.stopPropagation();
		onclose();
	}
</script>

<BottomSheet {open} {onclose}>
	<!-- Focus sur « Annuler » (premier bouton) : jamais de destruction sur un Entrée réflexe. -->
	<div class="confirm" class:danger role="alertdialog" aria-modal="true" aria-label="{title.fr} · {title.kh}" tabindex="-1" use:focusTrap onkeydown={onKey}>
		<p class="q">{title.fr}</p>
		<p class="q kh" lang="km">{title.kh}</p>
		<p class="note">{note.fr}</p>
		<p class="note kh" lang="km">{note.kh}</p>
		<div class="btns">
			<button class="btn cancel" onclick={onclose}><span>{T.cancel.fr}</span><span class="kh" lang="km">{T.cancel.kh}</span></button>
			<button class="btn ok" onclick={onConfirm}><span>{confirm.fr}</span><span class="kh" lang="km">{confirm.kh}</span></button>
		</div>
	</div>
</BottomSheet>

<style>
	.confirm { display: flex; flex-direction: column; gap: var(--space-2); text-align: center; outline: none; }
	.q { font-family: var(--font-display); font-size: var(--fs-xl); color: var(--text); }
	.q.kh { font-family: inherit; line-height: var(--lh-kh); color: var(--text-secondary); }
	.note { font-size: var(--fs-md); color: var(--text-secondary); }
	.note.kh { font-size: 1rem; line-height: var(--lh-kh); }
	.btns { display: flex; gap: var(--space-2); margin-top: var(--space-2); }
	.btn { flex: 1; min-height: 3.5rem; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: var(--space-1) var(--space-2); border-radius: var(--radius-md); font-weight: 600; line-height: 1.25; background: var(--raised); color: var(--text); }
	.btn .kh { font-size: 1rem; line-height: var(--lh-kh); }
	.ok { background: var(--leaf-deep, var(--accent-deep)); color: #fff; }
	.danger .ok { background: var(--terra-deep); }
</style>

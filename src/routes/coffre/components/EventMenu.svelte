<script lang="ts">
	// Menu ⋯ d'un évènement, chargé à la première ouverture (budget du bundle initial).
	import { Pencil, Trash2, Image as ImageIcon, Images, Link2, FileArchive, Clapperboard, Sparkles } from 'lucide-svelte';
	import { onMount } from 'svelte';
	import { fetchDatesMediaCount, attachDatesMedia } from '$lib/events-api';
	import { eventsStore } from '$lib/events.svelte';
	import { toasts } from '$lib/toast.svelte';
	import BottomSheet from '$lib/BottomSheet.svelte';
	import { T } from '$lib/events-i18n';
	import { S } from '$lib/share-i18n';
	import { Q } from '$lib/quality-i18n';

	type Extra = 'share' | 'zip' | 'video' | 'quality';
	interface Props {
		eventId: number;
		onClose: () => void;
		onEdit: () => void;
		onCoverPick: () => void;
		onAutoCover: () => void;
		onAttached: () => Promise<void>;
		guardOnline: () => boolean;
		fail: (e: unknown) => void;
		onDelete: () => void;
		onExtra: (x: Extra) => void;
	}
	let { eventId, onClose, onEdit, onCoverPick, onAutoCover, onAttached, guardOnline, fail, onDelete, onExtra }: Props = $props();

	// Compteur calculé côté serveur à l'ouverture du menu ; l'action est désactivée à 0 (ou inconnu).
	let rangeCount = $state<number | null>(null);
	onMount(() => { fetchDatesMediaCount(eventId).then((n) => (rangeCount = n)).catch(() => {}); });
	let confirmingRange = $state(false);
	let confirmingDelete = $state(false); // confirmation avant de supprimer (le toast Annuler 5 s reste ensuite)
	async function attachRange() {
		onClose();
		if (!guardOnline()) return;
		try {
			const n = await attachDatesMedia(eventId);
			if (n === 0) toasts.push({ message: T.addByDatesNone.fr, messageKh: T.addByDatesNone.kh });
			else toasts.push({ message: T.addByDatesDone.fr.replace('{n}', String(n)), messageKh: T.addByDatesDone.kh.replace('{n}', String(n)) });
			await onAttached();
			void eventsStore.load();
		} catch (e) { fail(e); }
	}
	const extras = [{ id: 'quality', label: Q.title, Icon: Sparkles }, { id: 'share', label: S.share, Icon: Link2 }, { id: 'video', label: S.video, Icon: Clapperboard }, { id: 'zip', label: S.zip, Icon: FileArchive }] as const;
</script>

<BottomSheet open onclose={onClose}>
	<div class="menu">
		<button class="mi" onclick={() => { onClose(); onEdit(); }}><Pencil size={20} /><span class="mi-txt"><span>{T.edit.fr}</span><span class="kh" lang="km">{T.edit.kh}</span></span></button>
		<button class="mi" onclick={() => { onClose(); onCoverPick(); }}><ImageIcon size={20} /><span class="mi-txt"><span>{T.cover.fr}</span><span class="kh" lang="km">{T.cover.kh}</span></span></button>
		<button class="mi" onclick={() => { onClose(); onAutoCover(); }}><ImageIcon size={20} /><span class="mi-txt"><span>{T.autoCover.fr}</span><span class="kh" lang="km">{T.autoCover.kh}</span></span></button>
		{#if confirmingRange}
			<div class="confirm" role="alertdialog" aria-label={T.addByDates.fr}>
				<p class="confirm-q">{T.addByDatesQ.fr.replace('{n}', String(rangeCount ?? 0))}</p>
				<p class="confirm-q kh" lang="km">{T.addByDatesQ.kh.replace('{n}', String(rangeCount ?? 0))}</p>
				<p class="confirm-note">{T.addByDatesNote.fr} · <span lang="km">{T.addByDatesNote.kh}</span></p>
				<div class="confirm-btns">
					<button class="mi" onclick={attachRange}><Images size={20} /><span class="mi-txt"><span>{T.addConfirm.fr}</span><span class="kh" lang="km">{T.addConfirm.kh}</span></span></button>
					<button class="mi" onclick={() => (confirmingRange = false)}><span class="mi-txt"><span>{T.cancel.fr}</span><span class="kh" lang="km">{T.cancel.kh}</span></span></button>
				</div>
			</div>
		{:else}
			<button class="mi add-range" disabled={!rangeCount} onclick={() => (confirmingRange = true)}><Images size={20} /><span class="mi-txt"><span>{T.addByDates.fr} ({rangeCount ?? '…'})</span><span class="kh" lang="km">{T.addByDates.kh}</span></span></button>
		{/if}
		{#each extras as item (item.id)}
			<button class="mi" data-extra={item.id} onclick={() => onExtra(item.id)}>
				<item.Icon size={20} aria-hidden="true" /><span class="mi-txt"><span>{item.label.fr}</span><span class="kh" lang="km">{item.label.kh}</span></span>
			</button>
		{/each}
		{#if confirmingDelete}
			<div class="confirm" role="alertdialog" aria-label={T.confirmDelete.fr}>
				<p class="confirm-q">{T.confirmDelete.fr}</p>
				<p class="confirm-q kh" lang="km">{T.confirmDelete.kh}</p>
				<p class="confirm-note">{T.deleteNote.fr} · <span lang="km">{T.deleteNote.kh}</span></p>
				<div class="confirm-btns">
					<button class="mi danger solid" onclick={() => { onClose(); onDelete(); }}><Trash2 size={20} /><span class="mi-txt"><span>{T.delete.fr}</span><span class="kh" lang="km">{T.delete.kh}</span></span></button>
					<button class="mi" onclick={() => (confirmingDelete = false)}><span class="mi-txt"><span>{T.cancel.fr}</span><span class="kh" lang="km">{T.cancel.kh}</span></span></button>
				</div>
			</div>
		{:else}
			<button class="mi danger" onclick={() => (confirmingDelete = true)}><Trash2 size={20} /><span class="mi-txt"><span>{T.delete.fr}</span><span class="kh" lang="km">{T.delete.kh}</span></span></button>
		{/if}
	</div>
</BottomSheet>

<style>
	.menu { display: flex; flex-direction: column; gap: var(--space-1); }
	.mi { display: flex; align-items: center; gap: var(--space-3); min-height: 3.25rem; padding: 0 var(--space-3); border-radius: var(--radius-md); font-size: var(--fs-lg); text-align: left; background: var(--surface-2); }
	.mi .kh { font-size: var(--fs-xl); color: var(--text-secondary); line-height: var(--lh-kh); }
	.mi-txt { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }
	.mi.solid .kh, .mi.danger.solid .mi-txt .kh { color: white; }
	.mi:disabled { opacity: 0.55; }
	.mi.danger { color: var(--accent-text); }
	.mi.danger.solid { background: var(--accent-deep); color: white; }
	.confirm { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border-radius: var(--radius-md); background: var(--raised); text-align: center; }
	.confirm-q { font-family: var(--font-display); font-size: var(--fs-xl); }
	.confirm-q.kh { font-family: inherit; color: var(--text-secondary); line-height: var(--lh-kh); }
	.confirm-note { font-size: var(--fs-md); color: var(--text-secondary); }
	.confirm-note span { font-size: 1rem; }
	.confirm-btns { display: flex; flex-direction: column; gap: var(--space-1); }
</style>

<script lang="ts">
	// Tout ce qui ne sert qu'en mode sélection (barre, confirmations, actions) : chargé à la première sélection.
	// Les actions continuent après la fermeture du panneau : elles ne lisent les props qu'avant d'attendre.
	import { Image as ImageIcon, X, ArrowRightLeft, Share2, Trash2 } from 'lucide-svelte';
	import SelectionBar, { type SelectionAction } from './SelectionBar.svelte';
	import ConfirmSheet from './ConfirmSheet.svelte';
	import DeleteMediaConfirm from './DeleteMediaConfirm.svelte';
	import EventPicker from './EventPickerLazy.svelte';
	import { deleteObject, invalidateListCache } from '$lib/api';
	import { toggleAll, isAllSelected, runInChunks, runEach, khmerDigits, shareText } from '$lib/selection-bulk';
	import { removeEventMedia, addEventMedia, patchEvent } from '$lib/events-api';
	import { eventsStore } from '$lib/events.svelte';
	import { T } from '$lib/events-i18n';
	import { S } from '$lib/selection-i18n';
	import { toasts } from '$lib/toast.svelte';
	import { fillT, type ReaderLang } from '$lib/events-ui';
	import type { EventDTO } from '$lib/events-types';

	interface Props {
		eventId: number;
		readerLang: ReaderLang;
		selected: Set<string>;
		flat: string[];
		coverPick: boolean;
		onSelect: (next: Set<string>) => void;
		onClear: () => void;
		onGone: (gone: Set<string>) => void;
		onReload: () => Promise<void>;
		onCover: (path: string) => void;
		onCreateFor: (paths: string[]) => void;
		guardOnline: () => boolean;
		fail: (e: unknown) => void;
	}
	let { eventId, readerLang, selected, flat, coverPick, onSelect, onClear, onGone, onReload, onCover, onCreateFor, guardOnline, fail }: Props = $props();

	let confirmKind = $state<'remove' | 'delete' | null>(null);
	let moveOpen = $state(false);
	let busy = $state(false); // une action en cours : pas de double envoi

	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape' || e.defaultPrevented) return;
		if (confirmKind) confirmKind = null;
		else if (moveOpen) moveOpen = false;
		else onClear();
	}

	const CHUNK = 500; // limite de l'API

	/** Détache de l'évènement : les fichiers restent au coffre. Envoi immédiat ; « Annuler » rattache. */
	async function removeSelected() {
		confirmKind = null;
		if (busy || selected.size === 0 || !guardOnline()) return;
		busy = true;
		const covers: string[] = [];
		const res = await runInChunks([...selected], CHUNK, async (chunk) => {
			const { cover } = await removeEventMedia(eventId, chunk);
			if (cover) covers.push(cover);
		});
		busy = false;
		if (res.done.length) {
			const gone = new Set(res.done);
			onGone(gone);
			toasts.push({
				message: fillT(S.removed.fr, { n: res.done.length }), messageKh: S.removed.kh.replace('{n}', khmerDigits(res.done.length)),
				actionLabel: T.cancel.fr, actionLabelKh: T.cancel.kh, duration: 7000,
				onAction: () => void restore(res.done, covers[0] ?? null)
			});
		}
		// Échec : ce qui n'est pas parti reste sélectionné, avec un toast d'erreur.
		if (res.failed.length) { onSelect(new Set(res.failed)); fail(res.error); }
		else onClear();
		await onReload();
		void eventsStore.load();
	}

	/** Annule un retrait : mode « keep » (une photo rangée ailleurs entre-temps n'est pas reprise), puis la couverture choisie. */
	async function restore(gone: string[], cover: string | null) {
		if (!guardOnline()) return;
		const res = await runInChunks(gone, CHUNK, (chunk) => addEventMedia(eventId, chunk, 'keep'));
		if (res.failed.length) fail(res.error);
		else if (cover) {
			const cur = eventsStore.byId(eventId);
			if (cur) {
				try { eventsStore.upsert(await patchEvent(eventId, { ifVersion: cur.version, coverPath: cover })); }
				catch (e) { fail(e); }
			}
		}
		window.dispatchEvent(new CustomEvent('coffre:event-media'));
		void eventsStore.load();
	}

	/** Supprime les fichiers du coffre (irréversible), après la confirmation dédiée. */
	async function deleteSelected() {
		confirmKind = null;
		if (busy || selected.size === 0 || !guardOnline()) return;
		busy = true;
		const res = await runEach([...selected], 4, deleteObject);
		if (res.done.length) {
			const gone = new Set(res.done);
			onGone(gone);
			// Le serveur détache déjà, en « best effort » : on le redit pour ne pas laisser de tuile fantôme.
			await runInChunks(res.done, CHUNK, (chunk) => removeEventMedia(eventId, chunk));
			for (const day of new Set(res.done.map((p) => p.slice(0, 11)))) invalidateListCache(day);
			toasts.push({ message: fillT(S.deletedMediaN.fr, { n: res.done.length }), messageKh: S.deletedMediaN.kh.replace('{n}', khmerDigits(res.done.length)) });
		}
		busy = false;
		if (res.failed.length) {
			onSelect(new Set(res.failed));
			toasts.push({ message: fillT(S.deleteFailedN.fr, { n: res.failed.length }), messageKh: S.deleteFailedN.kh.replace('{n}', khmerDigits(res.failed.length)) });
		} else onClear();
		await onReload();
		void eventsStore.load();
	}

	function askRemove() {
		if (selected.size > 1) confirmKind = 'remove';
		else void removeSelected();
	}

	async function shareSelected() {
		const text = shareText([...selected]);
		try {
			if (navigator.share) await navigator.share(selected.size === 1 ? { url: text } : { text });
			else {
				await navigator.clipboard.writeText(text);
				toasts.push({ message: S.linksCopied.fr, messageKh: S.linksCopied.kh });
			}
		} catch (e) {
			if ((e as Error)?.name !== 'AbortError') fail(e);
		}
	}

	async function moveTo(target: EventDTO) {
		moveOpen = false;
		if (busy || !guardOnline()) return;
		busy = true;
		const res = await runInChunks([...selected], CHUNK, (chunk) => addEventMedia(target.id, chunk));
		busy = false;
		if (res.failed.length) { onSelect(new Set(res.failed)); fail(res.error); }
		else {
			onClear();
			toasts.push({ message: T.moved.fr, messageKh: T.moved.kh });
		}
		await onReload();
		void eventsStore.load();
	}

	const actions = $derived.by((): SelectionAction[] => {
		const none = selected.size === 0 || busy;
		const cover: SelectionAction = {
			id: 'cover', label: T.cover, icon: ImageIcon, disabled: selected.size !== 1 || busy,
			onclick: () => onCover([...selected][0])
		};
		if (coverPick) return [cover];
		return [
			{ id: 'share', label: S.share, icon: Share2, disabled: none, onclick: () => void shareSelected() },
			...(selected.size === 1 ? [cover] : []),
			{ id: 'move', label: S.move, title: T.moveTo, icon: ArrowRightLeft, disabled: none, onclick: () => (moveOpen = true) },
			{ id: 'remove', label: T.remove, title: S.removeFromEvent, icon: X, disabled: none, onclick: askRemove },
			{ id: 'delete', label: T.delete, title: T.deleteForever, icon: Trash2, disabled: none, danger: true, onclick: () => (confirmKind = 'delete') }
		];
	});
</script>

<svelte:window onkeydown={onKey} />

<SelectionBar
	count={selected.size}
	hint={coverPick ? T.coverHint : null}
	allSelected={isAllSelected(selected, flat)}
	onToggleAll={coverPick ? null : () => onSelect(toggleAll(selected, flat))}
	onClose={onClear}
	{actions}
/>

<ConfirmSheet
	open={confirmKind === 'remove'}
	title={{ fr: fillT(S.removeQ.fr, { n: selected.size }), kh: S.removeQ.kh.replace('{n}', khmerDigits(selected.size)) }}
	note={S.removeNote}
	confirm={S.removeFromEvent}
	onConfirm={() => void removeSelected()}
	onclose={() => (confirmKind = null)}
/>
<DeleteMediaConfirm open={confirmKind === 'delete'} count={selected.size} onConfirm={() => void deleteSelected()} onclose={() => (confirmKind = null)} />
<EventPicker
	open={moveOpen}
	mode="move"
	date={null}
	excludeId={eventId}
	{readerLang}
	onPick={(t) => void moveTo(t)}
	onCreate={() => { const picked = [...selected]; onClear(); onCreateFor(picked); }}
	onclose={() => (moveOpen = false)}
/>

<script lang="ts">
	import { untrack } from 'svelte';
	import { ImagePlus, Trash2, Upload } from 'lucide-svelte';
	import BottomSheet from '$lib/BottomSheet.svelte';
	import { createGift, patchGift, uploadGiftPhotos, GiftApiError, type GiftBody } from '$lib/gifts-api';
	import type { GiftDTO, GiftGiver, GiftKind } from '$lib/gifts-types';
	import { G } from '$lib/gifts-i18n';
	import { KIND_LABEL, KIND_TONE, GIFT_GIVER_LIST, GIFT_KIND_LIST, giverLabel, giftDateFromExif } from '$lib/gifts-ui';
	import { giftImageUrl } from '$lib/gifts-api';
	import { loadExif } from '$lib/upload-exif';
	import { toasts } from '$lib/toast.svelte';

	interface Props {
		open: boolean;
		gift: GiftDTO | null; // null = création
		onclose: () => void;
		onSaved: (gift: GiftDTO, created: boolean) => void;
	}
	let { open, gift, onclose, onSaved }: Props = $props();

	let dateStart = $state('');
	let title = $state('');
	let titleKh = $state('');
	let story = $state('');
	let storyKh = $state('');
	let giver = $state<GiftGiver>('nous');
	let giverLabelInput = $state('');
	let kind = $state<GiftKind>('cadeau');
	let media = $state<string[]>([]);
	let dateProposed = $state(false); // date issue de l'EXIF de la photo choisie (modifiable)
	let uploading = $state(false);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let titleEl: HTMLInputElement | undefined = $state();
	let fileEl: HTMLInputElement | undefined = $state();

	const todayISO = () => new Date().toLocaleDateString('sv');

	const giverText = (g: GiftGiver) => giverLabel({ giver: g, giverLabel: g === 'autres' ? '' : null });

	$effect(() => {
		if (!open) return;
		untrack(() => {
			error = null;
			saving = false;
			uploading = false;
			dateProposed = false;
			if (gift) {
				dateStart = gift.dateStart;
				title = gift.title;
				titleKh = gift.titleKh ?? '';
				story = gift.story ?? '';
				storyKh = gift.storyKh ?? '';
				giver = gift.giver;
				giverLabelInput = gift.giverLabel ?? '';
				kind = gift.kind;
				media = [...gift.media];
			} else {
				dateStart = '';
				title = '';
				titleKh = '';
				story = '';
				storyKh = '';
				giver = 'nous';
				giverLabelInput = '';
				kind = 'cadeau';
				media = [];
			}
		});
		if (!gift) setTimeout(() => titleEl?.focus(), 360);
	});

	const cpLen = (s: string) => Array.from(s).length;
	const trimmed = (s: string) => s.trim();

	async function onFiles(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const files = Array.from(input.files ?? []);
		input.value = '';
		if (files.length === 0 || uploading) return;
		if (media.length + files.length > 20) {
			error = G.tooManyPhotos.fr;
			return;
		}
		error = null;
		uploading = true;
		try {
			// EXIF lu sur les fichiers ORIGINAUX avant compression ; la 1re photo qui a une date propose la date du cadeau.
			const load = await loadExif(files);
			const proposed = giftDateFromExif(files, load.map);
			if (proposed && dateStart === '' && !dateProposed) {
				dateStart = proposed;
				dateProposed = true;
			}
			const r = await uploadGiftPhotos(files, dateStart || todayISO(), load.map);
			media = [...media, ...r.paths];
			if (r.failed > 0) {
				toasts.push({ message: G.photosFailed.fr, messageKh: G.photosFailed.kh });
			}
		} catch (e2) {
			error = e2 instanceof GiftApiError && e2.status === 0 ? G.offlineAction.fr : G.genericError.fr;
		} finally {
			uploading = false;
		}
	}

	function removePhoto(i: number) {
		media = media.filter((_, idx) => idx !== i);
	}

	async function save() {
		if (saving || uploading) return;
		if (!dateStart) { error = G.needDate.fr; return; }
		if (!trimmed(title)) { error = G.needTitle.fr; return; }
		if (cpLen(trimmed(title)) > 100) { error = G.genericError.fr; return; }
		if (typeof navigator !== 'undefined' && navigator.onLine === false) {
			error = G.offlineAction.fr;
			return;
		}
		error = null;
		saving = true;
		const body: GiftBody = {
			dateStart,
			title: trimmed(title),
			titleKh: trimmed(titleKh) || null,
			story: trimmed(story) || null,
			storyKh: trimmed(storyKh) || null,
			giver,
			giverLabel: giver === 'autres' ? trimmed(giverLabelInput) || null : null,
			kind,
			media: [...media],
		};
		try {
			if (!gift) {
				const created = await createGift(body);
				onSaved(created, true);
			} else {
				const updated = await patchGift(gift.id, body);
				onSaved(updated, false);
			}
		} catch (e) {
			if (e instanceof GiftApiError && e.status === 0) error = G.offlineAction.fr;
			else error = G.genericError.fr;
		} finally {
			saving = false;
		}
	}
</script>

<BottomSheet {open} {onclose}>
	<form class="form" onsubmit={(e) => { e.preventDefault(); void save(); }}>
		<div class="head">
			<h2 class="title">{gift ? G.editGift.fr : G.newGift.fr}</h2>
			<p class="title-kh kh" lang="km">{gift ? G.editGift.kh : G.newGift.kh}</p>
		</div>

		<div class="field">
			<label class="date-field">
				<span class="lbl">{G.fieldDate.fr} · <span class="kh" lang="km">{G.fieldDate.kh}</span></span>
				<input type="date" bind:value={dateStart} oninput={() => (dateProposed = false)} required />
			</label>
			{#if dateProposed}
				<p class="date-hint" role="status">
					{G.dateFromPhoto.fr} · <span class="kh" lang="km">{G.dateFromPhoto.kh}</span>
				</p>
			{/if}
		</div>

		<label class="field">
			<span class="lbl">{G.fieldTitle.fr} · <span class="kh" lang="km">{G.fieldTitle.kh}</span></span>
			<input bind:this={titleEl} bind:value={title} maxlength="100" autocomplete="off" />
		</label>

		<label class="field">
			<span class="lbl">{G.fieldTitleKh.fr} · <span class="kh" lang="km">{G.fieldTitleKh.kh}</span></span>
			<input bind:value={titleKh} maxlength="120" lang="km" class="kh-input" autocomplete="off" />
		</label>

		<label class="field">
			<span class="lbl">{G.fieldStory.fr} · <span class="kh" lang="km">{G.fieldStory.kh}</span></span>
			<textarea bind:value={story} maxlength="1000" rows="3"></textarea>
		</label>

		<label class="field">
			<span class="lbl">{G.fieldStoryKh.fr} · <span class="kh" lang="km">{G.fieldStoryKh.kh}</span></span>
			<textarea bind:value={storyKh} maxlength="1000" rows="3" lang="km" class="kh-input"></textarea>
		</label>

		<div class="field">
			<span class="lbl">{G.fieldGiver.fr} · <span class="kh" lang="km">{G.fieldGiver.kh}</span></span>
			<div class="chips two">
				{#each GIFT_GIVER_LIST as g (g)}
					{@const lbl = giverText(g)}
					<button type="button" class="chip" class:on={giver === g} aria-pressed={giver === g} onclick={() => (giver = g)}>
						<span class="chip-fr">{lbl.fr}</span>
						<span class="chip-kh kh" lang="km">{lbl.kh}</span>
					</button>
				{/each}
			</div>
		</div>

		{#if giver === 'autres'}
			<label class="field">
				<span class="lbl">{G.fieldGiverLabel.fr} · <span class="kh" lang="km">{G.fieldGiverLabel.kh}</span></span>
				<input bind:value={giverLabelInput} maxlength="80" autocomplete="off" />
			</label>
		{/if}

		<div class="field">
			<span class="lbl">{G.fieldKind.fr} · <span class="kh" lang="km">{G.fieldKind.kh}</span></span>
			<div class="chips three">
				{#each GIFT_KIND_LIST as k (k)}
					<button type="button" class="chip kind tone-{KIND_TONE[k]}" class:on={kind === k} aria-pressed={kind === k} onclick={() => (kind = k)}>
						<span class="chip-fr">{KIND_LABEL[k].fr}</span>
						<span class="chip-kh kh" lang="km">{KIND_LABEL[k].kh}</span>
					</button>
				{/each}
			</div>
		</div>

		<div class="field">
			<span class="lbl">{G.fieldPhotos.fr} · <span class="kh" lang="km">{G.fieldPhotos.kh}</span></span>
			{#if media.length > 0}
				<div class="thumbs">
					{#each media as path, i (path)}
						<div class="thumb">
							<img src={giftImageUrl(path, 200)} alt="" />
							{#if i === 0}
								<span class="cover-tag">{G.coverHint.fr}</span>
							{/if}
							<button type="button" class="rm" aria-label="{G.removePhoto.fr} · {G.removePhoto.kh}" onclick={() => removePhoto(i)}>
								<Trash2 size={16} aria-hidden="true" />
							</button>
						</div>
					{/each}
				</div>
			{:else}
				<p class="muted">{G.noPhotos.fr} · <span class="kh" lang="km">{G.noPhotos.kh}</span></p>
			{/if}
			<input bind:this={fileEl} class="file-input" type="file" accept="image/jpeg,image/png,image/webp" multiple onchange={onFiles} aria-label="{G.addPhotos.fr} · {G.addPhotos.kh}" />
			<button type="button" class="add-photos" disabled={uploading || media.length >= 20} onclick={() => fileEl?.click()}>
				{#if uploading}<Upload size={18} aria-hidden="true" /><span>{G.uploading.fr} · <span class="kh" lang="km">{G.uploading.kh}</span></span>
				{:else}<ImagePlus size={18} aria-hidden="true" /><span>{G.addPhotos.fr} · <span class="kh" lang="km">{G.addPhotos.kh}</span></span>{/if}
			</button>
		</div>

		{#if error}<p class="err" role="alert">{error}</p>{/if}

		<button class="save" type="submit" disabled={saving || uploading}>
			{G.save.fr} · <span class="kh" lang="km">{G.save.kh}</span>
		</button>
		<button class="cancel" type="button" onclick={onclose}>
			{G.cancel.fr} · <span class="kh" lang="km">{G.cancel.kh}</span>
		</button>
	</form>
</BottomSheet>

<style>
	.form { display: flex; flex-direction: column; gap: var(--space-3); }
	.head { text-align: center; }
	.title { font-family: var(--font-display); font-size: var(--fs-2xl); color: var(--text); }
	.title-kh { font-size: var(--fs-xl); color: var(--text-secondary); line-height: var(--lh-kh); }
	.field { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; }
	.date-field { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; }
	.date-hint {
		align-self: flex-start;
		padding: 0.2rem 0.6rem;
		border-radius: var(--radius-sm);
		background: var(--leaf-wash);
		border: 1px solid var(--leaf-line);
		color: var(--leaf-deep);
		font-size: var(--fs-sm);
	}
	.date-hint .kh { font-size: 1rem; line-height: var(--lh-kh); }
	.lbl { font-size: var(--fs-md); color: var(--text-secondary); font-weight: 600; }
	.lbl .kh { font-size: var(--fs-xl); }
	input:not([type='file']), textarea {
		min-height: var(--btn-tap);
		padding: 0.5rem var(--space-3);
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		font-size: 1rem;
		width: 100%;
		min-width: 0;
		color: var(--text);
	}
	textarea { resize: vertical; line-height: 1.45; }
	input:focus-visible, textarea:focus-visible, .chip:focus-visible, .add-photos:focus-visible, .save:focus-visible, .cancel:focus-visible, .rm:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.kh-input { font-size: 1.125rem; line-height: var(--lh-kh); }
	.chips { display: grid; gap: var(--space-2); }
	.chips.two { grid-template-columns: 1fr 1fr; }
	.chips.three { grid-template-columns: repeat(3, 1fr); }
	.chip {
		min-height: 48px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0 0.25rem;
		padding: 0.3rem 0.4rem;
		border-radius: var(--radius-md);
		background: var(--surface-2);
		border: 2px solid transparent;
		color: var(--text);
		line-height: 1.15;
		transition: background-color 0.16s ease, border-color 0.16s ease;
	}
	.chip-fr { font-size: var(--fs-sm); font-weight: 600; }
	.chip-kh { font-size: 1rem; color: var(--text-secondary); line-height: var(--lh-kh); }
	.chip.on { border-color: var(--leaf-deep); background: var(--leaf-wash); }
	.chip.on .chip-kh { color: var(--leaf-deep); }
	.chip.kind.tone-sun.on { background: var(--sun-wash); border-color: var(--sun-ink); }
	.chip.kind.tone-leaf.on { background: var(--leaf-wash); border-color: var(--leaf-deep); }
	.chip.kind.tone-terra.on { background: var(--terra-wash); border-color: var(--terra-deep); }
	.thumbs { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-2); }
	.thumb { position: relative; aspect-ratio: 1; border-radius: var(--radius-sm); overflow: hidden; background: var(--surface-2); border: 1px solid var(--line); }
	.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
	.cover-tag {
		position: absolute; left: 4px; bottom: 4px; right: 4px;
		padding: 2px 4px; border-radius: 6px; background: color-mix(in srgb, var(--surface) 88%, transparent);
		color: var(--leaf-deep); font-size: 0.65rem; line-height: 1.1; text-align: center; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
	}
	.rm {
		position: absolute; top: 0; right: 0; width: 44px; height: 44px; display: grid; place-items: center;
		background: color-mix(in srgb, var(--surface) 90%, transparent); color: var(--terra-deep); border-bottom-left-radius: 12px;
	}
	.muted { font-size: var(--fs-sm); color: var(--text-secondary); }
	.muted .kh { font-size: 1rem; }
	.file-input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
	.add-photos {
		min-height: var(--btn-tap);
		display: flex; align-items: center; justify-content: center; gap: var(--space-2);
		border-radius: var(--radius-full);
		background: var(--leaf-wash);
		border: 1px solid var(--leaf-line);
		color: var(--leaf-deep);
		font-weight: 600; font-size: var(--fs-md);
	}
	.add-photos .kh { font-size: 1rem; }
	.add-photos:disabled { opacity: 0.6; }
	.err { color: var(--terra-deep); font-size: var(--fs-lg); font-weight: 600; text-align: center; }
	.save {
		min-height: 48px; border-radius: var(--radius-full);
		background: var(--leaf); color: #fff; font-weight: 600; font-size: var(--fs-lg);
		display: flex; align-items: center; justify-content: center; gap: var(--space-1);
	}
	.save .kh, .cancel .kh { font-size: var(--fs-xl); }
	.save:disabled { opacity: 0.6; }
	.cancel { min-height: var(--btn-tap); color: var(--text-secondary); font-size: var(--fs-lg); display: flex; align-items: center; justify-content: center; gap: var(--space-1); }
	@media (prefers-reduced-motion: reduce) {
		.chip { transition: none; }
	}
</style>

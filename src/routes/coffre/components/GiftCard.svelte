<script lang="ts">
	import { ChevronLeft, ChevronRight, Gift, Pencil, Trash2 } from 'lucide-svelte';
	import type { GiftSlot } from '$lib/gifts-ui';
	import { KIND_LABEL, KIND_TONE, formatGiftDate, giverLabel, giftTitles } from '$lib/gifts-ui';
	import { giftImageUrl } from '$lib/gifts-api';
	import { G } from '$lib/gifts-i18n';
	import type { ReaderLang } from '$lib/events-ui';

	interface Props {
		slot: GiftSlot;
		readerLang: ReaderLang;
		onEdit: (gift: GiftSlot['gift']) => void;
		onDelete: (gift: GiftSlot['gift']) => void;
	}
	let { slot, readerLang, onEdit, onDelete }: Props = $props();

	const gift = $derived(slot.gift);
	const date = $derived(formatGiftDate(gift.dateStart));
	const titles = $derived(giftTitles(gift, readerLang));
	const giver = $derived(giverLabel(gift));
	const kind = $derived(KIND_LABEL[gift.kind]);
	const tone = $derived(KIND_TONE[gift.kind]);
	const media = $derived(gift.media);
	const photoCount = $derived(media.length);
	let photoIndex = $state(0);
	const idx = $derived(photoCount > 0 ? Math.min(photoIndex, photoCount - 1) : 0);

	function stepPhoto(delta: number) {
		if (photoCount < 2) return;
		photoIndex = (idx + delta + photoCount) % photoCount;
	}
</script>

<article class="card" aria-label={gift.title} data-gift-id={gift.id}>
	<div class="photo-wrap" class:no-photo={photoCount === 0}>
		{#if photoCount > 0}
			<img class="photo" src={giftImageUrl(media[idx], 600)} alt="" loading="lazy" />
			{#if photoCount > 1}
				<span class="pile" aria-hidden="true"></span>
				<div class="photo-nav">
					<button type="button" class="pbtn" aria-label="{G.prevPhoto.fr} · {G.prevPhoto.kh}" onclick={() => stepPhoto(-1)}>
						<ChevronLeft size={18} aria-hidden="true" />
					</button>
					<span class="pcounter" aria-live="polite">{idx + 1}/{photoCount}</span>
					<button type="button" class="pbtn" aria-label="{G.nextPhoto.fr} · {G.nextPhoto.kh}" onclick={() => stepPhoto(1)}>
						<ChevronRight size={18} aria-hidden="true" />
					</button>
				</div>
			{/if}
		{:else}
			<Gift size={46} strokeWidth={1.6} aria-hidden="true" class="empty-icon" />
		{/if}
		<span class="badge tone-{tone}">
			<span class="b-fr">{kind.fr}</span>
			<span class="kh b-kh" lang="km">{kind.kh}</span>
		</span>
		<div class="card-actions">
			<button type="button" class="ibtn" aria-label="{G.editAction.fr} · {G.editAction.kh}" title="{G.editAction.fr} · {G.editAction.kh}" onclick={() => onEdit(gift)}>
				<Pencil size={18} aria-hidden="true" />
			</button>
			<button type="button" class="ibtn danger" aria-label="{G.deleteAction.fr} · {G.deleteAction.kh}" title="{G.deleteAction.fr} · {G.deleteAction.kh}" onclick={() => onDelete(gift)}>
				<Trash2 size={18} aria-hidden="true" />
			</button>
		</div>
		{#if photoCount > 1}
			<span class="photos-pill">{G.photosCount.fr.replace('{n}', String(photoCount))}</span>
		{/if}
	</div>

	<div class="body">
		<div class="date-row">
			<time class="date-fr" datetime={gift.dateStart}>{date.fr}</time>
			<span class="date-kh kh" lang="km">{date.kh}</span>
		</div>
		<h3 class="title" lang={titles.primaryLang}>{titles.primary}</h3>
		{#if titles.secondary}
			<p class="title2" lang={titles.secondaryLang ?? undefined}>{titles.secondary}</p>
		{/if}
		{#if gift.story}
			<p class="story" lang="fr">{gift.story}</p>
		{/if}
		{#if gift.storyKh && gift.storyKh !== gift.story}
			<p class="story kh" lang="km">{gift.storyKh}</p>
		{/if}
		<div class="foot">
			<span class="giver">
				<span>{giver.fr}</span>
				{#if giver.kh && giver.kh !== giver.fr}
					<span class="kh giver-kh" lang="km">{giver.kh}</span>
				{/if}
			</span>
		</div>
	</div>
</article>

<style>
	.card {
		width: 100%;
		display: flex;
		flex-direction: column;
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: 26px;
		box-shadow: 0 18px 34px -26px rgba(46, 106, 78, 0.45), 0 2px 6px rgba(34, 53, 43, 0.05);
		overflow: hidden;
		color: var(--text);
	}
	.photo-wrap {
		position: relative;
		aspect-ratio: 4 / 5;
		width: 100%;
		background: var(--surface-2);
		overflow: hidden;
	}
	.photo-wrap.no-photo {
		display: grid;
		place-items: center;
		background: linear-gradient(160deg, var(--leaf-wash), var(--sun-wash));
	}
	.empty-icon { color: var(--leaf-deep); }
	.photo {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.pile {
		position: absolute;
		right: 10px;
		top: 10px;
		width: 42px;
		height: 42px;
		border-radius: 12px;
		background: color-mix(in srgb, var(--sun) 80%, white);
		border: 2px solid var(--card);
		box-shadow: 0 4px 10px rgba(34, 53, 43, 0.15);
		pointer-events: none;
	}
	.badge {
		position: absolute;
		top: 10px;
		left: 10px;
		max-width: calc(100% - 120px);
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.4rem;
		padding: 0.25rem 0.65rem;
		border-radius: var(--radius-full);
		font-weight: 600;
		font-size: var(--fs-sm);
		line-height: 1.25;
		box-shadow: 0 2px 6px rgba(34, 53, 43, 0.08);
	}
	.badge .b-kh { font-size: 1rem; line-height: var(--lh-kh); }
	.tone-sun { background: var(--sun-wash); color: var(--sun-ink); border: 1px solid var(--gold-deep); }
	.tone-leaf { background: var(--leaf-wash); color: var(--leaf-deep); border: 1px solid var(--leaf-line); }
	.tone-terra { background: var(--terra-wash); color: var(--terra-deep); border: 1px solid var(--terra-line); }
	.card-actions {
		position: absolute;
		top: 6px;
		right: 6px;
		display: flex;
		gap: 4px;
	}
	.ibtn {
		width: var(--btn-tap);
		height: var(--btn-tap);
		min-width: 44px;
		min-height: 44px;
		display: grid;
		place-items: center;
		border-radius: var(--radius-full);
		background: color-mix(in srgb, var(--surface) 92%, transparent);
		color: var(--leaf-deep);
		border: 1px solid var(--line);
		box-shadow: 0 2px 6px rgba(34, 53, 43, 0.12);
		transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
	}
	.ibtn:hover { background: var(--leaf-wash); }
	.ibtn:active { transform: scale(0.94); }
	.ibtn.danger { color: var(--terra-deep); }
	.ibtn.danger:hover { background: var(--terra-wash); }
	.ibtn:focus-visible,
	.pbtn:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.photo-nav {
		position: absolute;
		left: 8px;
		right: 8px;
		bottom: 8px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
	}
	.pbtn {
		width: 44px;
		height: 44px;
		display: grid;
		place-items: center;
		border-radius: var(--radius-full);
		background: color-mix(in srgb, var(--surface) 92%, transparent);
		color: var(--leaf-deep);
		border: 1px solid var(--line);
	}
	.pbtn:hover { background: var(--leaf-wash); }
	.pcounter {
		padding: 0.15rem 0.55rem;
		border-radius: var(--radius-full);
		background: color-mix(in srgb, var(--surface) 92%, transparent);
		color: var(--text);
		font-size: var(--fs-sm);
		font-weight: 600;
		border: 1px solid var(--line);
	}
	.photos-pill {
		position: absolute;
		top: 54px;
		right: 10px;
		padding: 0.1rem 0.5rem;
		border-radius: var(--radius-full);
		background: color-mix(in srgb, var(--surface) 90%, transparent);
		color: var(--text-secondary);
		font-size: var(--fs-xs);
		border: 1px solid var(--line);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding: 0.85rem 0.95rem 0.95rem;
		flex: 1;
	}
	.date-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.5rem;
	}
	.date-fr {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--leaf-deep);
	}
	.date-kh {
		font-size: 1rem;
		color: var(--text-secondary);
		line-height: var(--lh-kh);
	}
	.title {
		font-family: var(--font-display);
		font-size: var(--fs-xl);
		font-weight: 600;
		line-height: 1.25;
		color: var(--text);
		overflow-wrap: anywhere;
	}
	.title:lang(km) { line-height: var(--lh-kh); }
	.title2 {
		font-size: 1.0625rem;
		color: var(--text-secondary);
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.title2:lang(km) { font-size: 1.125rem; line-height: var(--lh-kh); }
	.story {
		font-size: var(--fs-sm);
		color: var(--text-secondary);
		line-height: 1.45;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
		white-space: pre-line;
	}
	.story:lang(km) { font-size: 1rem; line-height: var(--lh-kh); -webkit-line-clamp: 2; line-clamp: 2; }
	.foot { margin-top: auto; padding-top: 0.4rem; display: flex; }
	.giver {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.4rem;
		padding: 0.2rem 0.65rem;
		border-radius: var(--radius-full);
		background: var(--surface-2);
		border: 1px solid var(--line);
		color: var(--leaf-deep);
		font-size: var(--fs-sm);
		font-weight: 600;
		max-width: 100%;
	}
	.giver-kh { font-size: 1rem; font-weight: 500; line-height: var(--lh-kh); color: var(--text-secondary); }

	@media (prefers-reduced-motion: reduce) {
		.ibtn, .pbtn { transition: none; }
	}
</style>

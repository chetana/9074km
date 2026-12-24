<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { Plus, Gift, CloudOff, ChevronLeft, ChevronRight, CalendarDays } from 'lucide-svelte';
	import BottomSheet from '$lib/BottomSheet.svelte';
	import { toasts } from '$lib/toast.svelte';
	import { giftsStore } from '$lib/gifts.svelte';
	import { deleteGift } from '$lib/gifts-api';
	import { G } from '$lib/gifts-i18n';
	import { buildGiftSlots, clampSlotIndex, formatGiftDate } from '$lib/gifts-ui';
	import type { GiftDTO } from '$lib/gifts-types';
	import type { ReaderLang } from '$lib/events-ui';
	import GiftCard from './GiftCard.svelte';
	import GiftForm from './GiftForm.svelte';

	interface Props {
		readerLang: ReaderLang;
	}
	let { readerLang }: Props = $props();

	const slots = $derived(buildGiftSlots(giftsStore.list));
	const total = $derived(slots.length);
	let current = $state(0);
	const currentGift = $derived(slots[clampSlotIndex(current, total)]?.gift ?? null);
	const currentDate = $derived(currentGift ? formatGiftDate(currentGift.dateStart) : null);

	let viewportEl: HTMLDivElement | undefined = $state();
	let atStart = $state(true);
	let atEnd = $state(true);
	let anchoredFor = -1;

	// Formulaire (création / édition) et confirmation de suppression.
	let formOpen = $state(false);
	let formGift = $state<GiftDTO | null>(null);
	let deleteTarget = $state<GiftDTO | null>(null);

	const prefersReduced = () =>
		typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

	function slotNodes(): HTMLElement[] {
		const track = viewportEl?.querySelector('.track');
		return track ? Array.from(track.querySelectorAll<HTMLElement>('.slot')) : [];
	}
	let edgeTick = false;
	function syncEdges() {
		if (!viewportEl) return;
		atStart = viewportEl.scrollLeft <= 2;
		atEnd = viewportEl.scrollLeft + viewportEl.clientWidth >= viewportEl.scrollWidth - 4;
	}
	function onScroll() {
		if (!viewportEl) return;
		const nodes = slotNodes();
		if (nodes.length === 0) return;
		const center = viewportEl.scrollLeft + viewportEl.clientWidth / 2;
		let best = 0;
		let bestD = Infinity;
		nodes.forEach((el, i) => {
			const c = el.offsetLeft + el.offsetWidth / 2;
			const d = Math.abs(c - center);
			if (d < bestD) { bestD = d; best = i; }
		});
		current = best;
		if (!edgeTick) {
			edgeTick = true;
			requestAnimationFrame(() => { edgeTick = false; syncEdges(); });
		}
	}

	function scrollToCard(i: number, smooth = true) {
		const n = total;
		if (!viewportEl || n === 0) return;
		const idx = clampSlotIndex(i, n);
		const el = slotNodes()[idx];
		if (!el) return;
		const left = el.offsetLeft - (viewportEl.clientWidth - el.offsetWidth) / 2;
		viewportEl.scrollTo({ left: Math.max(0, left), behavior: smooth && !prefersReduced() ? 'smooth' : ('instant' as ScrollBehavior) });
		current = idx;
	}

	function step(delta: number) {
		scrollToCard(clampSlotIndex(current + delta, total));
	}

	function onScrub(e: Event) {
		const v = Number((e.currentTarget as HTMLInputElement).value);
		scrollToCard(clampSlotIndex(v, total), false);
	}

	function onViewportKey(e: KeyboardEvent) {
		if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
			e.preventDefault();
			step(e.key === 'ArrowRight' ? 1 : -1);
		} else if (e.key === 'Home') {
			e.preventDefault();
			scrollToCard(0);
		} else if (e.key === 'End') {
			e.preventDefault();
			scrollToCard(total - 1);
		}
	}

	// À l'arrivée (ou quand la liste grandit) : on ouvre sur le cadeau le plus récent, tout à droite.
	$effect(() => {
		const n = slots.length;
		if (!viewportEl || n === 0 || anchoredFor === n) return;
		anchoredFor = n;
		tick().then(() => {
			if (!viewportEl) return;
			viewportEl.scrollTo({ left: viewportEl.scrollWidth, behavior: 'instant' as ScrollBehavior });
			current = n - 1;
			syncEdges();
		});
	});

	function openCreate() {
		formGift = null;
		formOpen = true;
	}
	function openEdit(g: GiftDTO) {
		formGift = g;
		formOpen = true;
	}
	function onSaved(saved: GiftDTO) {
		formOpen = false;
		giftsStore.upsert(saved);
		toasts.push({ message: G.saved.fr, messageKh: G.saved.kh });
	}

	async function confirmDelete() {
		const target = deleteTarget;
		deleteTarget = null;
		if (!target) return;
		if (typeof navigator !== 'undefined' && navigator.onLine === false) {
			toasts.push({ message: G.offlineAction.fr, messageKh: G.offlineAction.kh });
			return;
		}
		try {
			await deleteGift(target.id);
			giftsStore.remove(target.id);
			toasts.push({ message: G.deleted.fr, messageKh: G.deleted.kh });
		} catch {
			toasts.push({ message: G.genericError.fr, messageKh: G.genericError.kh });
		}
	}

	onMount(() => {
		void giftsStore.load();
		const onResize = () => syncEdges();
		window.addEventListener('resize', onResize);
		return () => window.removeEventListener('resize', onResize);
	});
</script>

<div class="gifts">
	<div class="top">
		<p class="count" role="status">
			{#if total > 0}
				{G.giftsCount.fr.replace('{n}', String(total))} · <span class="kh" lang="km">{G.giftsCount.kh.replace('{n}', String(total))}</span>
			{/if}
		</p>
		<button class="add-btn" type="button" onclick={openCreate} aria-label="{G.addGift.fr} · {G.addGift.kh}" title="{G.addGift.fr} · {G.addGift.kh}">
			<Plus size={20} aria-hidden="true" />
			<span class="add-fr">Cadeau</span>
			<span class="add-kh kh" lang="km">{G.giftsTab.kh}</span>
		</button>
	</div>

	{#if giftsStore.offline && total > 0}
		<div class="banner" role="status">
			<CloudOff size={16} aria-hidden="true" />
			<span>{G.offline.fr} · <span class="kh" lang="km">{G.offline.kh}</span></span>
		</div>
	{/if}

	{#if giftsStore.loading && total === 0}
		<div class="timeline-wrap" aria-busy="true" aria-label="{G.loading.fr} · {G.loading.kh}">
			<div class="skeleton-row">
				<div class="card-ghost"></div>
				<div class="card-ghost"></div>
			</div>
		</div>
	{:else if giftsStore.failed && total === 0}
		<div class="state" role="alert">
			<CloudOff size={42} class="state-icon" aria-hidden="true" />
			<p class="state-title">{G.loadError.fr}</p>
			<p class="kh state-kh" lang="km">{G.loadError.kh}</p>
			<button class="primary" type="button" onclick={() => giftsStore.load()}>
				{G.retry.fr} · <span class="kh" lang="km">{G.retry.kh}</span>
			</button>
		</div>
	{:else if total === 0}
		<div class="state empty">
			<div class="empty-badge"><Gift size={38} strokeWidth={1.7} aria-hidden="true" /></div>
			<p class="state-title">{G.noGifts.fr}</p>
			<p class="kh state-kh" lang="km">{G.noGifts.kh}</p>
			<p class="hint">{G.noGiftsHint.fr}</p>
			<p class="hint kh" lang="km">{G.noGiftsHint.kh}</p>
			<button class="primary" type="button" onclick={openCreate}>
				<Plus size={18} aria-hidden="true" />
				<span>{G.noGiftsCta.fr}</span> <span class="kh" lang="km">{G.noGiftsCta.kh}</span>
			</button>
		</div>
	{:else}
		<div class="timeline-wrap">
			<div class="arrows">
				<button class="arrow" type="button" disabled={atStart} aria-label="{G.prevGift.fr} · {G.prevGift.kh}" title="{G.prevGift.fr} · {G.prevGift.kh}" onclick={() => step(-1)}>
					<ChevronLeft size={22} aria-hidden="true" />
				</button>
				<span class="swipe-hint">{G.scrollHint.fr} · <span class="kh" lang="km">{G.scrollHint.kh}</span></span>
				<button class="arrow" type="button" disabled={atEnd} aria-label="{G.nextGift.fr} · {G.nextGift.kh}" title="{G.nextGift.fr} · {G.nextGift.kh}" onclick={() => step(1)}>
					<ChevronRight size={22} aria-hidden="true" />
				</button>
			</div>

			<div
				class="viewport"
				bind:this={viewportEl}
				onscroll={onScroll}
				onkeydown={onViewportKey}
				role="region"
				aria-label="{G.timelineLabel.fr} · {G.timelineLabel.kh}"
				tabindex="0"
			>
				<div class="track">
					<div class="ribbon" aria-hidden="true"></div>
					{#each slots as slot (slot.gift.id)}
						<div class="slot">
							<div class="marker" class:is-empty={!slot.showMonth} aria-hidden={!slot.showMonth}>
								{#if slot.showMonth}
									<span class="marker-fr">{slot.monthFr}</span>
									<span class="marker-kh kh" lang="km">{slot.monthKh}</span>
								{/if}
							</div>
							<div class="node tone-{slot.gift.kind}" aria-hidden="true"></div>
							<GiftCard {slot} {readerLang} onEdit={openEdit} onDelete={(g) => (deleteTarget = g)} />
						</div>
					{/each}
				</div>
			</div>

			<div class="scrubber">
				<div class="scrub-head">
					<CalendarDays size={16} aria-hidden="true" />
					<span class="scrub-date" aria-live="polite">
						{#if currentDate}
							<span>{currentDate.fr}</span> · <span class="kh" lang="km">{currentDate.kh}</span>
						{/if}
					</span>
				</div>
				<input
					class="range"
					type="range"
					min="0"
					max={Math.max(0, total - 1)}
					step="1"
					value={current}
					oninput={onScrub}
					aria-label="{G.scrubberLabel.fr} · {G.scrubberLabel.kh}"
					aria-valuetext={currentDate ? `${currentDate.fr} · ${currentDate.kh}` : ''}
				/>
			</div>
		</div>
	{/if}
</div>

<GiftForm open={formOpen} gift={formGift} onclose={() => (formOpen = false)} onSaved={onSaved} />

<BottomSheet open={deleteTarget !== null} onclose={() => (deleteTarget = null)}>
	<div class="confirm" role="alertdialog" aria-label={G.deleteConfirm.fr}>
		<p class="confirm-q">{G.deleteConfirm.fr}</p>
		<p class="confirm-q kh" lang="km">{G.deleteConfirm.kh}</p>
		<p class="confirm-note">{G.deleteNote.fr} · <span class="kh" lang="km">{G.deleteNote.kh}</span></p>
		<div class="confirm-btns">
			<button class="confirm-cancel" type="button" onclick={() => (deleteTarget = null)}>
				{G.cancel.fr} · <span class="kh" lang="km">{G.cancel.kh}</span>
			</button>
			<button class="confirm-del" type="button" onclick={() => void confirmDelete()}>
				{G.deleteAction.fr} · <span class="kh" lang="km">{G.deleteAction.kh}</span>
			</button>
		</div>
	</div>
</BottomSheet>

<style>
	.gifts {
		padding: var(--space-3) 0 calc(var(--nav-height) + env(safe-area-inset-bottom, 0px) + var(--space-8));
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
		max-width: 100%;
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: 0 var(--space-4);
	}
	.count {
		font-size: var(--fs-md);
		color: var(--text-secondary);
		padding: 2px var(--space-3);
		border-radius: var(--radius-full);
		background: var(--surface);
		border: 1px solid var(--line);
	}
	.count .kh { font-size: 1rem; }
	.add-btn {
		min-height: var(--btn-tap);
		min-width: var(--btn-tap);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-1);
		padding: 0 var(--space-4);
		border-radius: var(--radius-full);
		background: var(--leaf);
		color: #fff;
		font-weight: 600;
		box-shadow: var(--shadow-accent);
		flex-shrink: 0;
		transition: background-color 0.16s ease, transform 0.12s ease;
	}
	.add-btn:hover { background: var(--leaf-deep); }
	.add-btn:active { transform: scale(0.96); }
	.add-btn:focus-visible, .arrow:focus-visible, .primary:focus-visible, .range:focus-visible, .viewport:focus-visible, .confirm-cancel:focus-visible, .confirm-del:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.add-fr { font-size: var(--fs-md); }
	.add-kh { font-size: 1rem; line-height: var(--lh-kh); }
	.banner {
		margin: 0 var(--space-4);
		display: flex; align-items: center; gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		background: var(--peach); color: var(--peach-text);
		border-radius: var(--radius-md); font-size: var(--fs-md);
	}
	.banner .kh { font-size: 1rem; }
	.timeline-wrap { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; }
	.arrows {
		display: flex; align-items: center; justify-content: space-between; gap: var(--space-2);
		padding: 0 var(--space-4);
	}
	.arrow {
		width: var(--btn-tap); height: var(--btn-tap); min-width: 44px; min-height: 44px;
		display: grid; place-items: center; flex-shrink: 0;
		border-radius: var(--radius-full);
		background: var(--surface); border: 1px solid var(--line); color: var(--leaf-deep);
		transition: background-color 0.16s ease, opacity 0.16s ease;
	}
	.arrow:hover:not(:disabled) { background: var(--leaf-wash); }
	.arrow:disabled { opacity: 0.4; cursor: default; }
	.swipe-hint { font-size: var(--fs-sm); color: var(--text-secondary); text-align: center; }
	.swipe-hint .kh { font-size: 1rem; }
	.viewport {
		overflow-x: auto;
		overflow-y: hidden;
		-webkit-overflow-scrolling: touch;
		scroll-snap-type: x mandatory;
		scroll-behavior: smooth;
		scrollbar-width: none;
		min-width: 0;
	}
	.viewport::-webkit-scrollbar { display: none; }
	.track {
		position: relative;
		display: flex;
		align-items: flex-start;
		gap: 20px;
		width: max-content;
		padding: 8px var(--space-4) 20px;
	}
	.ribbon {
		position: absolute;
		left: 0;
		right: 0;
		top: 78px;
		height: 6px;
		border-radius: 999px;
		background: linear-gradient(90deg, var(--leaf-line) 0%, var(--leaf) 45%, var(--sun) 100%);
		opacity: 0.95;
		pointer-events: none;
	}
	.slot {
		position: relative;
		z-index: 1;
		flex: 0 0 auto;
		width: clamp(260px, 78vw, 320px);
		display: flex;
		flex-direction: column;
		align-items: center;
		scroll-snap-align: center;
	}
	.marker {
		height: 68px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-end;
		gap: 0;
		text-align: center;
		line-height: 1.15;
	}
	.marker-fr { font-family: var(--font-display); font-weight: 600; font-size: var(--fs-md); color: var(--text); }
	.marker-kh { font-size: 1rem; color: var(--text-secondary); line-height: var(--lh-kh); }
	.node {
		width: 18px;
		height: 18px;
		margin: 4px 0 12px;
		border-radius: 50%;
		background: var(--card);
		border: 4px solid var(--leaf);
		box-shadow: 0 0 0 4px var(--card);
	}
	.node.tone-attention { border-color: var(--gold-deep); }
	.node.tone-souvenir { border-color: var(--terra); }
	.scrubber {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 0 var(--space-4);
	}
	.scrub-head {
		display: flex; align-items: center; gap: var(--space-2);
		color: var(--leaf-deep); font-size: var(--fs-sm); font-weight: 600;
		min-height: 24px;
	}
	.scrub-date .kh { font-size: 1rem; font-weight: 500; color: var(--text-secondary); }
	.range {
		width: 100%;
		min-height: var(--btn-tap);
		height: 44px;
		accent-color: var(--leaf);
		cursor: pointer;
	}
	.state {
		display: flex; flex-direction: column; align-items: center; gap: var(--space-2);
		padding: var(--space-10, 2.5rem) var(--space-4); text-align: center; color: var(--text-secondary);
	}
	.state-icon { color: var(--terra-deep); }
	.empty-badge {
		width: 4.5rem; height: 4.5rem; border-radius: 50%;
		display: grid; place-items: center;
		background: linear-gradient(150deg, var(--leaf-wash), var(--sun-wash));
		color: var(--leaf-deep); margin-bottom: var(--space-1);
	}
	.state-title { font-family: var(--font-display); font-size: var(--fs-2xl); color: var(--text); font-weight: 600; }
	.state-kh { font-size: var(--fs-xl); line-height: var(--lh-kh); }
	.hint { font-size: var(--fs-sm); color: var(--text-secondary); max-width: 32rem; }
	.hint.kh { font-size: 1rem; line-height: var(--lh-kh); }
	.primary {
		min-height: var(--btn-tap);
		margin-top: var(--space-2);
		padding: 0 var(--space-6);
		display: inline-flex; align-items: center; justify-content: center; gap: var(--space-1);
		border-radius: var(--radius-full);
		background: var(--leaf); color: #fff; font-weight: 600; font-size: var(--fs-lg);
		box-shadow: var(--shadow-accent);
	}
	.primary .kh { font-size: var(--fs-xl); line-height: var(--lh-kh); }
	.skeleton-row { display: flex; gap: 20px; padding: 8px var(--space-4); overflow: hidden; }
	.card-ghost {
		flex: 0 0 clamp(260px, 78vw, 320px);
		aspect-ratio: 4 / 5;
		border-radius: 26px;
		background: linear-gradient(90deg, var(--card) 25%, var(--leaf-wash) 50%, var(--card) 75%);
		background-size: 200% 100%;
		animation: shimmer 1.4s linear infinite;
	}
	.confirm { display: flex; flex-direction: column; gap: var(--space-2); text-align: center; }
	.confirm-q { font-family: var(--font-display); font-size: var(--fs-xl); color: var(--text); font-weight: 600; }
	.confirm-q.kh { font-size: var(--fs-xl); line-height: var(--lh-kh); }
	.confirm-note { font-size: var(--fs-sm); color: var(--text-secondary); }
	.confirm-note .kh { font-size: 1rem; }
	.confirm-btns { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); margin-top: var(--space-2); }
	.confirm-cancel, .confirm-del {
		min-height: 48px; border-radius: var(--radius-full); font-weight: 600; font-size: var(--fs-md);
		display: inline-flex; align-items: center; justify-content: center; gap: var(--space-1);
	}
	.confirm-cancel { background: var(--surface-2); color: var(--text); border: 1px solid var(--line); }
	.confirm-del { background: var(--terra); color: #fff; }
	.confirm-cancel .kh, .confirm-del .kh { font-size: 1rem; }

	@media (prefers-reduced-motion: reduce) {
		.viewport { scroll-behavior: auto; }
		.card-ghost { animation: none; }
		.add-btn, .arrow { transition: none; }
	}
</style>

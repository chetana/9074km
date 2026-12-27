<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { Search, X, ChevronLeft, ChevronRight, MapPin, Images, CalendarHeart } from 'lucide-svelte';
	import { ogImageUrl } from '$lib/api';
	import { fetchSearch, type SearchResult } from '$lib/coffre-search-api';
	import { highlight, QUERY_MAX, type MediaKindFilter, type SortOrder } from '$lib/coffre-search';
	import { createMediaViewer } from '$lib/media-viewer.svelte';
	import { pushOverlayEntry } from '$lib/overlay';
	import { displayNames, groupPathsByDay, colorStyle, fillT, type ReaderLang } from '$lib/events-ui';
	import { dayTitle, heroDate } from '$lib/event-hero';
	import { isVideoPath } from '$lib/slideshow';
	import { T } from '$lib/events-i18n';
	import { S } from '$lib/coffre-search-i18n';
	import { toasts } from '$lib/toast.svelte';
	import FileTile from './FileTile.svelte';
	import FileViewer, { loadViewer } from './FileViewerLazy.svelte';
	import { morphOpen, morphClose } from '$lib/view-transition';

	interface Props {
		/** Conservé par la page : on retrouve sa recherche en revenant d'un résultat. */
		search: { q: string; kind: MediaKindFilter; sort: SortOrder; all: boolean };
		readerLang: ReaderLang;
		onClose: () => void;
		onOpenEvent: (id: number) => void;
		onOpenDay: (date: string) => void;
	}
	let { search = $bindable(), readerLang, onClose, onOpenEvent, onOpenDay }: Props = $props();

	const DEBOUNCE_MS = 250;
	let result = $state<SearchResult | null>(null);
	let shownFor = $state(''); // requête à laquelle correspondent les résultats affichés
	let loading = $state(false);
	let failed = $state(false);
	let attempt = $state(0);
	const q = $derived(search.q.trim());

	$effect(() => {
		const query = q;
		const { kind, sort, all } = search;
		void attempt;
		failed = false;
		if (!query) {
			result = null;
			loading = false;
			return;
		}
		loading = true;
		const ctrl = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const r = await fetchSearch(query, kind, sort, all, ctrl.signal);
				if (ctrl.signal.aborted) return;
				result = r;
				shownFor = query;
				loading = false;
			} catch {
				if (ctrl.signal.aborted) return;
				result = null;
				failed = true;
				loading = false;
			}
		}, DEBOUNCE_MS);
		return () => { clearTimeout(timer); ctrl.abort(); };
	});

	const paths = $derived(result?.media.map((m) => m.path) ?? []);
	const days = $derived.by(() => {
		const out = groupPathsByDay(paths);
		return search.sort === 'asc' ? out : out.reverse().map((d) => ({ date: d.date, paths: d.paths.reverse() }));
	});
	const flat = $derived(days.flatMap((d) => d.paths));
	const empty = $derived(!!result && result.eventsTotal === 0 && result.mediaTotal === 0);

	const media = createMediaViewer(() => toasts.push({ message: T.genericError.fr, messageKh: T.genericError.kh }));
	// Les vignettes de vidéos ont besoin de l'URL signée ; les images passent par og-image.
	$effect(() => {
		for (const p of flat.filter(isVideoPath).slice(0, 12)) if (!media.urls.has(p)) media.getUrl(p).catch(() => {});
	});

	let viewerIndex = $state<number | null>(null);
	let overlay: ReturnType<typeof pushOverlayEntry> | null = null;
	async function openViewer(i: number) {
		await loadViewer();
		overlay?.dispose();
		overlay = pushOverlayEntry(() => { morphClose(() => (viewerIndex = null)); overlay = null; });
		morphOpen(flat[i], () => (viewerIndex = i));
	}
	onDestroy(() => overlay?.dispose());

	let input = $state<HTMLInputElement>();
	function clear() {
		search = { ...search, q: '', all: false };
		input?.focus();
	}
	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape' || viewerIndex !== null) return; // la visionneuse gère son propre Échap
		e.preventDefault();
		onClose();
	}
	onMount(() => {
		void loadViewer();
		window.addEventListener('keydown', onKey);
		// En revenant d'un résultat on ne rouvre pas le clavier du téléphone.
		if (!search.q) input?.focus();
		return () => window.removeEventListener('keydown', onKey);
	});

	const kindTabs = [{ id: 'all', label: T.filterAll }, { id: 'image', label: T.filterPhotos }, { id: 'video', label: T.filterVideos }] as const;
	const sortTabs = [{ id: 'desc', label: T.newest }, { id: 'asc', label: T.oldest }] as const;
	const inReader = (l: { fr: string; kh: string }) => (readerLang === 'kh' ? l.kh : l.fr);
	const readerHtmlLang = $derived(readerLang === 'kh' ? 'km' : 'fr');
</script>

{#snippet marked(text: string)}
	{#each highlight(text, shownFor) as part, i (i)}{#if part.hit}<mark>{part.t}</mark>{:else}{part.t}{/if}{/each}
{/snippet}

<div class="search-panel" role="search" aria-label="{T.searchCoffre.fr} · {T.searchCoffre.kh}">
	<div class="top">
		<button class="round" onclick={onClose} aria-label="{S.searchClose.fr} · {S.searchClose.kh}"><ChevronLeft size={22} aria-hidden="true" /></button>
		<div class="field">
			<Search size={18} aria-hidden="true" />
			<input
				bind:this={input}
				type="text"
				inputmode="search"
				enterkeyhint="search"
				autocomplete="off"
				maxlength={QUERY_MAX}
				value={search.q}
				oninput={(e) => (search = { ...search, q: e.currentTarget.value, all: false })}
				onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
				placeholder="{T.search.fr} · {T.search.kh}"
				aria-label="{T.searchCoffre.fr} · {T.searchCoffre.kh}"
			/>
			{#if search.q}
				<button class="clear" onclick={clear} aria-label="{S.searchClear.fr} · {S.searchClear.kh}"><X size={18} aria-hidden="true" /></button>
			{/if}
		</div>
	</div>

	<div class="filters">
		<div class="segs" role="group" aria-label="{T.filterType.fr} · {T.filterType.kh}">
			{#each kindTabs as t (t.id)}
				<button class="fseg" aria-pressed={search.kind === t.id} onclick={() => (search = { ...search, kind: t.id, all: false })}>
					<span>{t.label.fr}</span><span class="kh" lang="km">{t.label.kh}</span>
				</button>
			{/each}
		</div>
		<div class="segs" role="group" aria-label="{T.sortLabel.fr} · {T.sortLabel.kh}">
			{#each sortTabs as t (t.id)}
				<button class="fseg" aria-pressed={search.sort === t.id} onclick={() => (search = { ...search, sort: t.id })}>
					<span>{t.label.fr}</span><span class="kh" lang="km">{t.label.kh}</span>
				</button>
			{/each}
		</div>
	</div>

	<div class="results" aria-busy={loading}>
		<p class="status" role="status">{#if loading}{S.searching.fr} · <span lang="km">{S.searching.kh}</span>{/if}</p>
		{#if !q}
			<div class="state">
				<Search size={34} strokeWidth={1.6} aria-hidden="true" />
				<p>{S.searchHint.fr}</p>
				<p class="kh" lang="km">{S.searchHint.kh}</p>
			</div>
		{:else if failed}
			<div class="state">
				<p>{S.searchError.fr}</p>
				<p class="kh" lang="km">{S.searchError.kh}</p>
				<button class="pill" onclick={() => attempt++}>{T.retry.fr} <span class="kh" lang="km">{T.retry.kh}</span></button>
			</div>
		{:else if result && empty}
			<div class="state">
				<p class="state-title">{S.noResults.fr.replace('{q}', shownFor)}</p>
				<p class="kh" lang="km">{S.noResults.kh.replace('{q}', shownFor)}</p>
				<p class="hint">{S.noResultsHint.fr}</p>
				<p class="kh hint" lang="km">{S.noResultsHint.kh}</p>
				{#if search.kind !== 'all'}
					<button class="pill" onclick={() => (search = { ...search, kind: 'all' })}>{S.removeFilters.fr} <span class="kh" lang="km">{S.removeFilters.kh}</span></button>
				{/if}
			</div>
		{:else if result}
			{#if result.events.length}
				<section class="sec-events" aria-labelledby="search-events">
					<h2 id="search-events"><span>{T.eventsTab.fr}</span><span class="kh" lang="km">{T.eventsTab.kh}</span><span class="count">{result.eventsTotal}</span></h2>
					<ul>
						{#each result.events as ev (ev.id)}
							{@const names = displayNames(ev, readerLang)}
							<li>
								<button class="card" onclick={() => onOpenEvent(ev.id)}>
									<span class="cover" style={colorStyle(ev.color)}>
										{#if ev.cover}<img src={ogImageUrl(ev.cover, 200)} alt="" loading="lazy" />{:else if ev.emoji}<span aria-hidden="true">{ev.emoji}</span>{:else}<CalendarHeart size={26} aria-hidden="true" />{/if}
									</span>
									<span class="info">
										<span class="name" lang={names.primaryLang}>{@render marked(names.primary)}</span>
										{#if names.secondary}<span class="name2" lang={names.secondaryLang}>{@render marked(names.secondary)}</span>{/if}
										<span class="meta" lang={readerHtmlLang}>{inReader(heroDate(ev.dates.start, ev.dates.end))}</span>
										<span class="meta">
											{#if ev.place}<MapPin size={13} aria-hidden="true" /> <span>{@render marked(ev.place)}</span> ·{/if}
											<Images size={13} aria-hidden="true" /> <span>{ev.count}</span>
										</span>
										<span class="go"><span class="go-txt"><span>{S.openEvent.fr}</span><span class="kh" lang="km">{S.openEvent.kh}</span></span><ChevronRight size={16} aria-hidden="true" /></span>
									</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if result.media.length}
				<section class="sec-media" aria-labelledby="search-media">
					<h2 id="search-media"><span>{S.mediaSection.fr}</span><span class="kh" lang="km">{S.mediaSection.kh}</span><span class="count">{result.mediaTotal}</span></h2>
					{#each days as d (d.date)}
						{@const h = dayTitle(d.date)}
						<button class="day" onclick={() => onOpenDay(d.date)} aria-label="{S.openDay.fr} · {h.fr}">
							<span class="d-txt"><span>{h.fr}</span><span class="kh" lang="km">{h.kh}</span></span>
							<ChevronRight size={18} aria-hidden="true" />
						</button>
						<div class="grid">
							{#each d.paths as p (p)}
								<div class="cell">
									<FileTile name={p} signedUrl={media.urls.get(p) ?? null} uploader={null} reactions={[]} selected={false} selectionMode={false} thumbWidth={300} onTap={() => openViewer(flat.indexOf(p))} onLongPress={() => {}} />
								</div>
							{/each}
						</div>
					{/each}
					{#if result.mediaTotal > result.media.length}
						{#if search.all}
							<p class="hint center">{fillT(inReader(S.truncated), { n: result.media.length, m: result.mediaTotal })}</p>
						{:else}
							<button class="pill more" onclick={() => (search = { ...search, all: true })}>{fillT(S.seeAll.fr, { n: result.mediaTotal })} <span class="kh" lang="km">{fillT(S.seeAll.kh, { n: result.mediaTotal })}</span></button>
						{/if}
					{/if}
				</section>
			{/if}
		{/if}
	</div>
</div>

{#if viewerIndex !== null}
	<FileViewer
		items={flat.map((p) => ({ name: p, signedUrl: media.urls.get(p) ?? null }))}
		initialIndex={viewerIndex}
		reactions={media.reactions}
		hasPrevDay={false}
		hasNextDay={false}
		onClose={() => overlay?.close()}
		onIndexChange={media.onIndexChange}
		onReactionToggle={media.toggleReaction}
		onGetUrl={media.getUrl}
		onShare={media.share}
		onCopyLink={media.copyLink}
		onPrevDay={() => {}}
		onNextDay={() => {}}
	/>
{/if}

<style>
	.search-panel { position: absolute; inset: 0; z-index: 20; display: flex; flex-direction: column; background: var(--bg); }
	.top { display: flex; align-items: center; gap: var(--space-2); padding: calc(0.65rem + env(safe-area-inset-top, 0px)) var(--space-3) 0; width: 100%; max-width: 920px; margin: 0 auto; }
	.round { width: var(--btn-tap); height: var(--btn-tap); flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-full); color: var(--text); }
	.field { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--space-2); padding-left: var(--space-3); min-height: 3rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-full); color: var(--text-secondary); box-shadow: var(--shadow-sm); }
	.field:focus-within { outline: 3px solid var(--focus); outline-offset: 1px; }
	input { flex: 1; min-width: 0; min-height: var(--btn-tap); border: 0; background: none; color: var(--text); font-size: 16px; outline: none; }
	.clear { width: var(--btn-tap); height: var(--btn-tap); flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-full); }
	.filters { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); padding: var(--space-3) var(--space-3) 0; }
	.segs { display: flex; gap: 2px; padding: 3px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-full); }
	.fseg { min-height: var(--btn-tap); min-width: var(--btn-tap); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2px var(--space-3); border-radius: var(--radius-full); color: var(--text-secondary); font-size: var(--fs-md); line-height: 1.2; }
	.fseg .kh { font-size: var(--fs-base); line-height: var(--lh-kh); }
	.fseg[aria-pressed='true'] { background: var(--raised); color: var(--text); font-weight: 600; }
	button:focus-visible { outline: 3px solid var(--focus); outline-offset: 1px; }
	.results { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; width: 100%; max-width: 920px; margin: 0 auto; padding: 0 var(--space-3) calc(var(--nav-height) + env(safe-area-inset-bottom, 0px) + var(--space-8)); }
	.status { min-height: 1.5rem; text-align: center; font-size: var(--fs-md); color: var(--muted-text); }
	.status span { font-size: var(--fs-base); }
	h2 { display: flex; align-items: baseline; gap: var(--space-2); margin: var(--space-2) var(--space-1); font-family: var(--font-display); font-size: var(--fs-xl); color: var(--text); }
	h2 .kh { font-size: var(--fs-lg); color: var(--text-secondary); line-height: var(--lh-kh); }
	h2 .count { margin-left: auto; font-size: var(--fs-md); color: var(--muted-text); font-family: Inter, sans-serif; font-weight: 400; }
	ul { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr)); gap: var(--space-2); margin: 0 0 var(--space-4); padding: 0; }
	li { display: flex; }
	.card { width: 100%; display: flex; gap: var(--space-3); padding: var(--space-2); text-align: left; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md); box-shadow: var(--shadow-sm); color: var(--text); }
	.cover { width: 5.5rem; min-height: 5.5rem; flex-shrink: 0; display: grid; place-items: center; overflow: hidden; border-radius: var(--radius-sm); background: var(--ev-bg); color: var(--ev-fg); font-size: 2rem; position: relative; }
	.cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
	.info { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
	.name { font-family: var(--font-display); font-size: var(--fs-lg); font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
	.name:lang(km), .name2:lang(km) { line-height: var(--lh-kh); }
	.name2 { font-size: var(--fs-lg); color: var(--text-secondary); overflow-wrap: anywhere; }
	.meta { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; font-size: var(--fs-md); color: var(--text-secondary); }
	.meta:lang(km) { font-size: 1rem; }
	.go { display: flex; align-items: center; gap: var(--space-1); font-size: var(--fs-md); font-weight: 600; color: var(--accent-text); }
	.go-txt { display: flex; flex-wrap: wrap; column-gap: var(--space-2); min-width: 0; }
	.go .kh { font-size: var(--fs-base); line-height: var(--lh-kh); }
	mark { background: color-mix(in srgb, var(--gold) 55%, transparent); color: inherit; border-radius: 3px; }
	.day { width: 100%; min-height: var(--btn-tap); display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); margin: var(--space-2) 0; padding: var(--space-2) var(--space-3); background: var(--surface-2); border-left: 4px solid var(--accent); border-radius: var(--radius-md); text-align: left; color: var(--text); }
	.d-txt { display: flex; flex-direction: column; font-family: var(--font-display); font-size: var(--fs-lg); font-weight: 600; line-height: 1.3; }
	.d-txt .kh { font-size: var(--fs-lg); font-weight: 400; color: var(--text-secondary); line-height: var(--lh-kh); }
	.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-1); }
	@media (min-width: 700px) { .grid { grid-template-columns: repeat(6, 1fr); } }
	.cell { aspect-ratio: 1; min-width: 0; }
	.state { display: flex; flex-direction: column; align-items: center; gap: var(--space-2); padding: var(--space-8) var(--space-4); text-align: center; color: var(--text-secondary); }
	.state .kh { font-size: var(--fs-lg); line-height: var(--lh-kh); }
	.state-title { font-family: var(--font-display); font-size: var(--fs-xl); color: var(--text); overflow-wrap: anywhere; }
	.hint { font-size: var(--fs-md); color: var(--text-secondary); }
	.center { text-align: center; margin-top: var(--space-3); }
	.pill { min-height: var(--btn-tap); display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--space-2); padding: var(--space-1) var(--space-6); border-radius: var(--radius-full); background: var(--accent); color: var(--on-accent); font-weight: 600; }
	.pill .kh { font-size: var(--fs-base); }
	.more { display: flex; margin: var(--space-4) auto 0; }
</style>

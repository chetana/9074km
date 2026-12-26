<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { Ellipsis, MapPin, Pencil, Trash2, Image as ImageIcon, X, ArrowRightLeft, WifiOff, Images, Play, Sparkles } from 'lucide-svelte';
	import BottomSheet from '$lib/BottomSheet.svelte';
	import { fetchReactions } from '$lib/api';
	import { createMediaViewer } from '$lib/media-viewer.svelte';
	import { filterMedia, mediaKindCounts, type MediaKindFilter, type SortOrder } from '$lib/coffre-search';
	import { eventsStore } from '$lib/events.svelte';
	import {
		fetchEventMedia, cachedEventMedia, removeEventMedia, addEventMedia, patchEvent, deleteEvent, EventApiError, fetchDatesMediaCount, attachDatesMedia
	} from '$lib/events-api';
	import type { EventDTO } from '$lib/events-types';
	import { T } from '$lib/events-i18n';
	import { toasts } from '$lib/toast.svelte';
	import { displayNames, groupPathsByDay, colorStyle, fillT, type ReaderLang } from '$lib/events-ui';
	import { pickHeroPhotos, mediaCounts, videoTotalSeconds, formatDuration, dayChip, dayTitle, heroDate, randomPhoto } from '$lib/event-hero';
	import { loadDurations } from '$lib/video-durations';
	import HeroPhotos from './HeroPhotos.svelte';
	import FileTile from './FileTile.svelte';
	import FileViewer from './FileViewer.svelte';
	import EventPicker from './EventPicker.svelte';
	import { pushOverlayEntry } from '$lib/overlay';
	import { slideOrder, isVideoPath } from '$lib/slideshow';

	interface Props {
		eventId: number;
		readerLang: ReaderLang;
		onBack: () => void;
		onEdit: (ev: EventDTO) => void;
		onCreateFor: (paths: string[]) => void; // « Nouvel évènement » depuis « Déplacer vers… »
	}
	let { eventId, readerLang, onBack, onEdit, onCreateFor }: Props = $props();

	const ev = $derived(eventsStore.byId(eventId));
	let paths = $state<string[]>([]);
	let hidden = $state(new Set<string>()); // retirés en attente de confirmation (toast Annuler)
	let loading = $state(true);
	let failed = $state(false);
	let offline = $state(false);
	let menuOpen = $state(false);
	let rangeCount = $state<number | null>(null); // photos non classées des dates (serveur) ; null = inconnu
	let confirmingRange = $state(false);
	let confirmingDelete = $state(false); // confirmation dans le menu avant de supprimer (le toast Annuler 5 s reste ensuite)
	let moveOpen = $state(false);
	let selected = $state(new Set<string>());
	let coverPick = $state(false);
	let viewerIndex = $state<number | null>(null);

	const visible = $derived(paths.filter((p) => !hidden.has(p)));
	const allDays = $derived(groupPathsByDay(visible)); // en-tête : l'évènement entier

	// Filtres locaux (grille, visionneuse, diaporama). La barre disparaît pendant une sélection : on ne peut donc
	// jamais avoir de photo sélectionnée mais cachée par un filtre.
	let kindFilter = $state<MediaKindFilter>('all');
	let sortOrder = $state<SortOrder>('asc');
	const kindCounts = $derived(mediaKindCounts(visible));
	const activeKind = $derived<MediaKindFilter>(kindCounts[kindFilter] > 0 ? kindFilter : 'all');
	const days = $derived.by(() => {
		const out = groupPathsByDay(filterMedia(visible, activeKind, 'asc'));
		return sortOrder === 'asc' ? out : out.reverse().map((d) => ({ date: d.date, paths: d.paths.reverse() }));
	});
	const kindTabs = [{ id: 'all', label: T.filterAll }, { id: 'image', label: T.filterPhotos }, { id: 'video', label: T.filterVideos }] as const;
	const sortTabs = [{ id: 'desc', label: T.newest }, { id: 'asc', label: T.oldest }] as const;
	const selectionMode = $derived(selected.size > 0 || coverPick);

	const media = createMediaViewer((e) => fail(e));
	const urlCache = media.urls;
	const getUrl = media.getUrl;

	// Les vignettes de vidéos ont besoin de l'URL signée ; les images passent par og-image.
	$effect(() => {
		for (const p of visible.filter((x) => /\.(mp4|mov|webm|avi|mkv)$/i.test(x)).slice(0, 12)) {
			if (!urlCache.has(p)) getUrl(p).catch(() => {});
		}
	});

	async function loadMedia() {
		loading = true;
		failed = false;
		try {
			paths = await fetchEventMedia(eventId);
			offline = false;
		} catch (e) {
			offline = e instanceof EventApiError && e.status === 0;
			if (paths.length === 0) failed = !offline;
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		const c = cachedEventMedia(eventId);
		if (c) paths = c;
		if (!eventsStore.hydrated || !ev) void eventsStore.load();
		void loadMedia();
	});

	function toggle(p: string) {
		const s = new Set(selected);
		if (s.has(p)) s.delete(p); else s.add(p);
		selected = s;
	}
	function clearSelection() { selected = new Set(); coverPick = false; }

	function tap(p: string, idx: number) {
		if (selectionMode) toggle(p); else void openViewer(idx);
	}

	function guardOnline(): boolean {
		if (typeof navigator !== 'undefined' && navigator.onLine === false) {
			toasts.push({ message: T.offlineAction.fr, messageKh: T.offlineAction.kh });
			return false;
		}
		return true;
	}

	function fail(e: unknown) {
		if (e instanceof EventApiError && e.status === 409 && e.current) {
			eventsStore.upsert(e.current);
			toasts.push({ message: T.conflict.fr, messageKh: T.conflict.kh });
		} else {
			toasts.push({ message: T.genericError.fr, messageKh: T.genericError.kh });
		}
	}

	// Retrait : masqué tout de suite, requête envoyée à l'expiration du toast (Annuler 5 s).
	function removeSelected() {
		if (!guardOnline()) return;
		const gone = [...selected];
		hidden = new Set([...hidden, ...gone]);
		clearSelection();
		toasts.push({
			message: T.removed.fr, messageKh: T.removed.kh, actionLabel: T.cancel.fr, actionLabelKh: T.cancel.kh, duration: 5000,
			onAction: () => { const h = new Set(hidden); gone.forEach((g) => h.delete(g)); hidden = h; },
			onExpire: async () => {
				try { await removeEventMedia(eventId, gone); await loadMedia(); void eventsStore.load(); }
				catch (e) { const h = new Set(hidden); gone.forEach((g) => h.delete(g)); hidden = h; fail(e); }
			}
		});
	}

	async function moveTo(target: EventDTO) {
		moveOpen = false;
		if (!guardOnline()) return;
		const moving = [...selected];
		try {
			await addEventMedia(target.id, moving);
			clearSelection();
			toasts.push({ message: T.moved.fr, messageKh: T.moved.kh });
			await loadMedia();
			void eventsStore.load();
		} catch (e) { fail(e); }
	}

	const IMAGE = /\.(jpe?g|png|webp|gif|heic)$/i;

	async function setCover(path: string | null) {
		// Une vidéo ne peut pas être couverture (les vignettes passent par og-image/sharp, qui ne lit que les images).
		if (path && !IMAGE.test(path)) {
			toasts.push({ message: T.coverVideo.fr, messageKh: T.coverVideo.kh });
			return;
		}
		if (!ev || !guardOnline()) return;
		try {
			const updated = await patchEvent(ev.id, { ifVersion: ev.version, coverPath: path });
			eventsStore.upsert(updated);
			clearSelection();
			toasts.push({ message: T.coverSet.fr, messageKh: T.coverSet.kh });
		} catch (e) { fail(e); }
	}

	// Compteur calculé côté serveur à l'ouverture du menu ; l'action est désactivée à 0 (ou inconnu).
	$effect(() => {
		if (!menuOpen) return;
		rangeCount = null;
		fetchDatesMediaCount(eventId).then((n) => (rangeCount = n)).catch(() => (rangeCount = null));
	});

	async function attachRange() {
		confirmingRange = false;
		menuOpen = false;
		if (!guardOnline()) return;
		try {
			const n = await attachDatesMedia(eventId);
			if (n === 0) toasts.push({ message: T.addByDatesNone.fr, messageKh: T.addByDatesNone.kh });
			else toasts.push({ message: T.addByDatesDone.fr.replace('{n}', String(n)), messageKh: T.addByDatesDone.kh.replace('{n}', String(n)) });
			await loadMedia();
			void eventsStore.load();
		} catch (e) { fail(e); }
	}

	function startCoverPick() { menuOpen = false; selected = new Set(); coverPick = true; }

	function confirmCover() {
		const [p] = [...selected];
		if (p) void setCover(p);
	}

	function deleteThisEvent() {
		menuOpen = false;
		if (!ev || !guardOnline()) return;
		const snapshot = ev;
		eventsStore.remove(snapshot.id);
		onBack();
		toasts.push({
			message: T.deleted.fr, messageKh: T.deleted.kh, actionLabel: T.cancel.fr, actionLabelKh: T.cancel.kh, duration: 5000,
			onAction: () => eventsStore.upsert(snapshot),
			onExpire: async () => {
				try { await deleteEvent(snapshot.id); }
				catch (e) { eventsStore.upsert(snapshot); fail(e); }
			}
		});
	}

	// Plein écran (visionneuse ou diaporama) : une entrée d'historique, « retour » revient à l'évènement.
	let slideshowOpen = $state(false);
	let overlay: ReturnType<typeof pushOverlayEntry> | null = null;
	function openOverlay() {
		overlay?.dispose();
		overlay = pushOverlayEntry(() => {
			viewerIndex = null;
			slideshowOpen = false;
			overlay = null;
		});
	}
	const closeOverlay = () => overlay?.close();
	onDestroy(() => overlay?.dispose());

	function openViewer(i: number) {
		viewerIndex = i;
		openOverlay();
	}
	// Chargé à la demande (comme le mode tri) : il ne pèse rien tant qu'on ne le lance pas.
	let Slideshow = $state<typeof import('./Slideshow.svelte').default | null>(null);
	async function openSlideshow() {
		try { Slideshow ??= (await import('./Slideshow.svelte')).default; } catch (e) { fail(e); return; }
		if (slideshowOpen) return;
		slideshowOpen = true;
		openOverlay();
	}

	const flat = $derived(days.flatMap((d) => d.paths));
	const names = $derived(ev ? displayNames(ev, readerLang) : null);
	const range = $derived(ev ? heroDate(ev.dates.start, ev.dates.end) : null);

	// --- En-tête vivant ---
	const inReader = (l: { fr: string; kh: string }) => (readerLang === 'kh' ? l.kh : l.fr);
	const readerHtmlLang = $derived(readerLang === 'kh' ? 'km' : 'fr');

	// Notes = réactions des 7 derniers jours de l'évènement, lues une fois (un fichier par jour côté serveur).
	let heroScores = $state<Record<string, number>>({});
	let scored = false;
	$effect(() => {
		if (scored || allDays.length === 0 || visible.length <= 5) return;
		scored = true;
		const recent = allDays.slice(-7);
		// Lecture à part du cache de la visionneuse : celui-ci doit rester frais au moment de réagir.
		void Promise.allSettled(recent.map(async ({ date, paths: ps }) => {
			const [y, m, d] = date.split('-');
			const r = await fetchReactions(y, m, d);
			return ps.map((p) => [p, Object.values(r[p.split('/')[3]] ?? []).length] as const).filter(([, n]) => n > 0);
		})).then((results) => {
			const scores = Object.fromEntries(results.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])));
			heroScores = scores;
		});
	});
	const heroPhotos = $derived(pickHeroPhotos(visible, ev?.cover ?? null, heroScores));

	let durations = $state<Record<string, number>>({});
	const videoKey = $derived(visible.filter(isVideoPath).join('|'));
	$effect(() => {
		if (!videoKey) return;
		const ctl = new AbortController();
		void loadDurations(videoKey.split('|'), getUrl, ctl.signal).then((d) => { if (!ctl.signal.aborted) durations = d; });
		return () => ctl.abort();
	});
	const counts = $derived.by(() => {
		const { photos, videos } = mediaCounts(visible);
		const out: string[] = [];
		if (photos || !videos) out.push(fillT(inReader(T.photosN), { n: photos }));
		if (videos) out.push(fillT(inReader(T.videosN), { n: videos }));
		const total = videoTotalSeconds(visible, durations);
		if (total !== null) out.push(inReader(formatDuration(total)));
		return out.join(' · ');
	});

	let lastRandom: string | null = null;
	function surprise() {
		const p = randomPhoto(flat, lastRandom);
		if (!p) return;
		lastRandom = p;
		openViewer(flat.indexOf(p));
	}

	// --- Jours : chips collantes ---
	let scroller = $state<HTMLElement>();
	let chipBar = $state<HTMLElement>();
	let activeDay = $state<string | null>(null);
	let locked = false; // après un clic sur une chip, le défilement programmé ne change pas la chip active
	const shownDay = $derived(days.some((d) => d.date === activeDay) ? activeDay : (days[0]?.date ?? null));

	const sectionTop = (el: Element) => el.getBoundingClientRect().top - scroller!.getBoundingClientRect().top;

	function onScroll() {
		if (locked || !scroller || !chipBar) return;
		const sections = [...scroller.querySelectorAll<HTMLElement>('section[data-day]')];
		const line = chipBar.offsetHeight + 24;
		let cur = sections[0];
		for (const s of sections) if (sectionTop(s) <= line) cur = s;
		if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) cur = sections[sections.length - 1];
		activeDay = cur?.dataset.day ?? null;
	}
	const unlock = () => (locked = false);

	function goToDay(date: string) {
		const s = scroller?.querySelector(`section[data-day="${date}"]`);
		if (!s || !scroller || !chipBar) return;
		locked = true;
		activeDay = date;
		const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		scroller.scrollTo({ top: scroller.scrollTop + sectionTop(s) - chipBar.offsetHeight, behavior: smooth ? 'smooth' : 'auto' });
	}

	// La chip active reste visible dans la barre horizontale.
	$effect(() => {
		const chip = chipBar?.querySelector<HTMLElement>(`[data-chip="${shownDay}"]`);
		if (chip && chipBar) chipBar.scrollTo({ left: chip.offsetLeft - (chipBar.clientWidth - chip.offsetWidth) / 2 });
	});
</script>

<div class="event-view" bind:this={scroller} onscroll={onScroll} onwheel={unlock} ontouchstart={unlock} onpointerdown={unlock} onkeydown={unlock} role="presentation">
	{#if ev && names && range}
		<header class="hero" style={colorStyle(ev.color)}>
			<HeroPhotos photos={heroPhotos.length ? heroPhotos : ev.cover ? [ev.cover] : []} suspended={viewerIndex !== null || slideshowOpen || menuOpen} />
			<span class="veil"></span>
			<button class="round more" onclick={() => (menuOpen = true)} aria-label="{T.more.fr} · {T.more.kh}"><Ellipsis size={22} /></button>
			<div class="hero-txt">
				{#if ev.emoji}<span class="emoji" aria-hidden="true">{ev.emoji}</span>{/if}
				<h2 class="title" lang={names.primaryLang}>{names.primary}</h2>
				{#if names.secondary}<p class="title2" lang={names.secondaryLang}>{names.secondary}</p>{/if}
				<p class="meta">
					<span lang={readerHtmlLang}>{inReader(range)}</span>
					{#if ev.place}· <MapPin size={14} aria-hidden="true" /> {ev.place}{/if}
				</p>
				{#if visible.length > 0}
					<p class="meta counts">
						<Images size={14} aria-hidden="true" /> <span lang={readerHtmlLang}>{counts}</span>
						{#if allDays.length > 1}<span class="badge" lang={readerHtmlLang}>{fillT(inReader(T.overDays), { n: allDays.length })}</span>{/if}
					</p>
				{/if}
				{#if ev.namesPending}<p class="pending">{T.translating.fr} · <span lang="km">{T.translating.kh}</span></p>{/if}
			</div>
		</header>
	{:else}
		<header class="hero plain"></header>
	{/if}

	{#if offline}
		<div class="banner" role="status"><WifiOff size={16} aria-hidden="true" /> {T.offline.fr} · <span lang="km">{T.offline.kh}</span></div>
	{/if}

	{#if ev && visible.length > 0 && !selectionMode}
		<div class="playbar">
			<button class="play" onclick={openSlideshow} aria-label="{T.slideshow.fr} · {T.slideshow.kh}">
				<Play size={20} fill="currentColor" aria-hidden="true" />
				<span>{T.slideshow.fr}</span><span class="kh" lang="km">{T.slideshow.kh}</span>
			</button>
			{#if heroPhotos.length > 0 && activeKind !== 'video'}
				<button class="surprise" onclick={surprise} aria-label="{T.surprise.fr} · {T.surprise.kh}">
					<Sparkles size={18} aria-hidden="true" />
					<span class="s-txt"><span>{T.surprise.fr}</span><span class="kh" lang="km">{T.surprise.kh}</span></span>
				</button>
			{/if}
		</div>
	{/if}

	{#if selectionMode}
		<div class="selbar">
			<span class="count">
				{#if coverPick && selected.size === 0}<span>{T.coverHint.fr}</span><span class="kh" lang="km">{T.coverHint.kh}</span>
				{:else}{selected.size} {T.selected.fr}{/if}
			</span>
			<div class="acts">
				{#if coverPick}
					<button class="act" disabled={selected.size !== 1} onclick={confirmCover}><ImageIcon size={20} /><span>{T.cover.fr}</span><span class="kh" lang="km">{T.cover.kh}</span></button>
				{:else}
					<button class="act" onclick={removeSelected}><X size={20} /><span>{T.remove.fr}</span><span class="kh" lang="km">{T.remove.kh}</span></button>
					<button class="act" onclick={() => (moveOpen = true)}><ArrowRightLeft size={20} /><span>{T.moveTo.fr.replace('…', '')}</span><span class="kh" lang="km">{T.moveTo.kh.replace('…', '')}</span></button>
					<button class="act" disabled={selected.size !== 1} onclick={() => { const [p] = [...selected]; void setCover(p); }}><ImageIcon size={20} /><span>{T.cover.fr}</span><span class="kh" lang="km">{T.cover.kh}</span></button>
				{/if}
				<button class="act ghost" onclick={clearSelection}><span>{T.cancel.fr}</span><span class="kh" lang="km">{T.cancel.kh}</span></button>
			</div>
		</div>
	{/if}

	{#if ev && visible.length > 0 && !selectionMode}
		<div class="filters">
			<div class="segs" role="group" aria-label="{T.filterType.fr} · {T.filterType.kh}">
				{#each kindTabs as t (t.id)}
					<button class="fseg" aria-pressed={activeKind === t.id} disabled={kindCounts[t.id] === 0} onclick={() => (kindFilter = t.id)}>
						<span>{t.label.fr} <span class="n">{kindCounts[t.id]}</span></span><span class="kh" lang="km">{t.label.kh}</span>
					</button>
				{/each}
			</div>
			<div class="segs" role="group" aria-label="{T.sortLabel.fr} · {T.sortLabel.kh}">
				{#each sortTabs as t (t.id)}
					<button class="fseg" aria-pressed={sortOrder === t.id} onclick={() => (sortOrder = t.id)}>
						<span>{t.label.fr}</span><span class="kh" lang="km">{t.label.kh}</span>
					</button>
				{/each}
			</div>
		</div>
	{/if}

	<div class="body">
		{#if loading && paths.length === 0}
			<div class="grid" aria-busy="true">{#each [1, 2, 3, 4, 5, 6] as n (n)}<div class="cell ghost"></div>{/each}</div>
		{:else if failed}
			<div class="state">
				<p>{T.loadError.fr}</p><p class="kh" lang="km">{T.loadError.kh}</p>
				<button class="retry" onclick={loadMedia}>{T.retry.fr} <span class="kh" lang="km">{T.retry.kh}</span></button>
			</div>
		{:else if visible.length === 0}
			<div class="state">
				<p class="state-title">{T.emptyEvent.fr}</p>
				<p class="kh" lang="km">{T.emptyEvent.kh}</p>
				<p class="hint">{T.emptyEventHint.fr}</p>
				<p class="kh hint" lang="km">{T.emptyEventHint.kh}</p>
			</div>
		{:else}
			{#if days.length > 1 && !selectionMode}
				<nav class="daychips" bind:this={chipBar} aria-label="{T.daysNav.fr} · {T.daysNav.kh}">
					{#each days as d (d.date)}
						{@const c = dayChip(d.date)}
						<button class="chip" data-chip={d.date} aria-current={shownDay === d.date ? 'true' : undefined} onclick={() => goToDay(d.date)}>
							<span>{c.fr} ({d.paths.length})</span><span class="kh" lang="km">{c.kh}</span>
						</button>
					{/each}
				</nav>
			{/if}
			{#each days as d (d.date)}
				{@const h = dayTitle(d.date)}
				<section data-day={d.date}>
					<h3 class="day"><span class="d-txt"><span>{h.fr}</span><span class="kh" lang="km">{h.kh}</span></span> <span class="n">{d.paths.length}</span></h3>
					<div class="grid">
						{#each d.paths as p (p)}
							<div class="cell">
								<FileTile
									name={p}
									signedUrl={urlCache.get(p) ?? null}
									uploader={null}
									reactions={[]}
									selected={selected.has(p)}
									{selectionMode}
									thumbWidth={300}
									onTap={() => tap(p, flat.indexOf(p))}
									onLongPress={() => toggle(p)}
								/>
							</div>
						{/each}
					</div>
				</section>
			{/each}
		{/if}
	</div>

	{#if viewerIndex !== null}
		<FileViewer
			items={flat.map((p) => ({ name: p, signedUrl: urlCache.get(p) ?? null }))}
			initialIndex={viewerIndex}
			reactions={media.reactions}
			hasPrevDay={false}
			hasNextDay={false}
			onClose={closeOverlay}
			title={names?.primary ?? null}
			titleLang={names?.primaryLang}
			onIndexChange={media.onIndexChange}
			onReactionToggle={media.toggleReaction}
			onGetUrl={getUrl}
			onShare={media.share}
			onCopyLink={media.copyLink}
			onSetCover={(p) => void setCover(p)}
			coverName={ev?.cover ?? null}
			onPrevDay={() => {}}
			onNextDay={() => {}}
		/>
	{/if}
	{#if slideshowOpen && Slideshow && ev && names && range}
		<Slideshow
			paths={slideOrder(flat)}
			title={names.primary}
			titleLang={names.primaryLang}
			date={inReader(range)}
			dateLang={readerHtmlLang}
			onGetUrl={getUrl}
			onClose={closeOverlay}
		/>
	{/if}
</div>

<BottomSheet open={menuOpen} onclose={() => { menuOpen = false; confirmingDelete = false; confirmingRange = false; }}>
	<div class="menu">
		<button class="mi" onclick={() => { menuOpen = false; if (ev) onEdit(ev); }}><Pencil size={20} /><span class="mi-txt"><span>{T.edit.fr}</span><span class="kh" lang="km">{T.edit.kh}</span></span></button>
		<button class="mi" onclick={startCoverPick}><ImageIcon size={20} /><span class="mi-txt"><span>{T.cover.fr}</span><span class="kh" lang="km">{T.cover.kh}</span></span></button>
		<button class="mi" onclick={() => { menuOpen = false; void setCover(null); }}><ImageIcon size={20} /><span class="mi-txt"><span>{T.autoCover.fr}</span><span class="kh" lang="km">{T.autoCover.kh}</span></span></button>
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
		{#if confirmingDelete}
			<div class="confirm" role="alertdialog" aria-label={T.confirmDelete.fr}>
				<p class="confirm-q">{T.confirmDelete.fr}</p>
				<p class="confirm-q kh" lang="km">{T.confirmDelete.kh}</p>
				<p class="confirm-note">{T.deleteNote.fr} · <span lang="km">{T.deleteNote.kh}</span></p>
				<div class="confirm-btns">
					<button class="mi danger solid" onclick={() => { confirmingDelete = false; deleteThisEvent(); }}><Trash2 size={20} /><span class="mi-txt"><span>{T.delete.fr}</span><span class="kh" lang="km">{T.delete.kh}</span></span></button>
					<button class="mi" onclick={() => (confirmingDelete = false)}><span class="mi-txt"><span>{T.cancel.fr}</span><span class="kh" lang="km">{T.cancel.kh}</span></span></button>
				</div>
			</div>
		{:else}
			<button class="mi danger" onclick={() => (confirmingDelete = true)}><Trash2 size={20} /><span class="mi-txt"><span>{T.delete.fr}</span><span class="kh" lang="km">{T.delete.kh}</span></span></button>
		{/if}
	</div>
</BottomSheet>

<EventPicker
	open={moveOpen}
	mode="move"
	date={null}
	excludeId={eventId}
	{readerLang}
	onPick={(t) => void moveTo(t)}
	onCreate={() => { moveOpen = false; onCreateFor([...selected]); }}
	onclose={() => (moveOpen = false)}
/>

<style>
	.event-view { display: flex; flex-direction: column; height: 100%; overflow-y: auto; -webkit-overflow-scrolling: touch; padding-bottom: calc(var(--nav-height) + env(safe-area-inset-bottom, 0px) + var(--space-8)); }
	.hero {
		position: relative;
		aspect-ratio: 16 / 9;
		min-height: 11rem;
		max-height: max(18rem, 55dvh);
		flex-shrink: 0;
		background: var(--ev-bg, var(--raised));
		overflow: hidden;
		border-radius: 0 0 var(--radius-xl) var(--radius-xl);
	}
	.hero.plain { aspect-ratio: auto; min-height: 4rem; }
	.veil { position: absolute; inset: 0; background: linear-gradient(to top, color-mix(in srgb, var(--bg) 96%, transparent) 30%, color-mix(in srgb, var(--bg) 30%, transparent)); }
	.round {
		position: absolute; top: var(--space-3); width: var(--btn-tap); height: var(--btn-tap);
		border-radius: var(--radius-full); background: color-mix(in srgb, var(--surface) 88%, transparent);
		display: flex; align-items: center; justify-content: center; color: var(--text); box-shadow: var(--shadow-sm); z-index: 2;
	}
	.back { left: var(--space-3); }
	.more { right: var(--space-3); }
	.hero-txt { position: absolute; left: var(--space-4); right: var(--space-4); bottom: var(--space-3); display: flex; flex-direction: column; gap: 2px; color: var(--text); }
	.emoji { font-size: 1.6rem; line-height: 1; }
	.title { font-family: var(--font-display); font-size: var(--fs-3xl); font-weight: 600; line-height: 1.2; }
	.title:lang(km) { line-height: var(--lh-kh); }
	.title2 { font-size: var(--fs-xl); color: var(--text-secondary); line-height: 1.3; }
	.title2:lang(km) { line-height: var(--lh-kh); }
	.meta span:lang(km) { font-size: 1rem; }
	.meta { font-size: var(--fs-md); color: var(--text-secondary); display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
	.pending { font-size: var(--fs-md); color: var(--gold-text); }
	.pending span { font-size: 1rem; }
	.counts span:lang(km) { font-size: 1rem; }
	.badge { padding: 0 var(--space-2); border-radius: var(--radius-full); background: var(--ev-bg, var(--raised)); color: var(--ev-fg, var(--text)); font-weight: 600; }
	.playbar { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); padding: var(--space-3) var(--space-4) 0; }
	.surprise { min-height: 3rem; display: inline-flex; align-items: center; gap: var(--space-2); padding: 0 var(--space-4); border-radius: var(--radius-full); background: var(--surface); border: 1px solid var(--border); color: var(--text); box-shadow: var(--shadow-sm); font-weight: 600; font-size: var(--fs-md); }
	.s-txt { display: flex; flex-direction: column; align-items: flex-start; line-height: 1.2; }
	.s-txt .kh { font-size: var(--fs-base); line-height: var(--lh-kh); }
	.filters { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); padding: var(--space-3) var(--space-3) 0; }
	.segs { display: flex; gap: 2px; padding: 3px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-full); }
	.fseg { min-height: var(--btn-tap); min-width: var(--btn-tap); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2px var(--space-3); border-radius: var(--radius-full); color: var(--text-secondary); font-size: var(--fs-md); line-height: 1.2; }
	.fseg .kh { font-size: var(--fs-base); line-height: var(--lh-kh); }
	.fseg .n { font-variant-numeric: tabular-nums; }
	.fseg[aria-pressed='true'] { background: var(--raised); color: var(--text); font-weight: 600; }
	.fseg:disabled { opacity: 0.45; }
	.fseg:focus-visible { outline: 3px solid var(--focus); outline-offset: 1px; }
	.daychips { position: sticky; top: 0; z-index: 3; display: flex; gap: var(--space-2); overflow-x: auto; flex-shrink: 0; padding: var(--space-2) var(--space-3); background: color-mix(in srgb, var(--bg) 94%, transparent); scrollbar-width: none; }
	.chip { flex-shrink: 0; min-height: var(--btn-tap); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2px var(--space-4); border-radius: var(--radius-full); background: var(--surface); border: 1px solid var(--border); color: var(--text); font-size: var(--fs-md); line-height: 1.2; }
	.chip .kh { font-size: var(--fs-base); line-height: var(--lh-kh); }
	.chip[aria-current] { background: var(--accent); border-color: var(--accent-deep); color: var(--on-accent); font-weight: 600; }
	.play { min-height: 3rem; display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); padding: 0 var(--space-6); border-radius: var(--radius-full); background: linear-gradient(150deg, var(--accent), var(--accent-warm)); color: var(--on-accent); box-shadow: var(--shadow-accent); font-weight: 600; font-size: var(--fs-lg); }
	.play .kh { font-size: var(--fs-lg); line-height: var(--lh-kh); }
	.banner { display: flex; align-items: center; gap: var(--space-2); margin: var(--space-3) var(--space-4) 0; padding: var(--space-2) var(--space-3); background: var(--peach); color: var(--peach-text); border-radius: var(--radius-md); font-size: var(--fs-md); }
	.banner span { font-size: 1rem; }
	.selbar { position: sticky; top: 0; z-index: 3; display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-2) var(--space-3); background: var(--surface); border-bottom: 1px solid var(--border); box-shadow: var(--shadow-sm); }
	.count { font-size: var(--fs-md); display: flex; flex-direction: column; }
	.count .kh { font-size: var(--fs-lg); }
	.acts { display: flex; gap: var(--space-1); }
	.act { flex: 1; min-height: 3.25rem; display: flex; flex-direction: column; align-items: center; justify-content: center; border-radius: var(--radius-md); background: var(--raised); color: var(--on-accent); font-size: var(--fs-sm); line-height: 1.15; padding: var(--space-1); }
	.act .kh { font-size: 1rem; line-height: var(--lh-kh); }
	.act.ghost { background: none; color: var(--text-secondary); }
	.act:disabled { opacity: 0.45; }
	.body { padding: var(--space-3) var(--space-1) 0; display: flex; flex-direction: column; gap: var(--space-4); }
	.day { font-family: var(--font-display); font-size: var(--fs-lg); font-weight: 600; margin: 0 var(--space-2) var(--space-2); padding: var(--space-2) var(--space-3); display: flex; align-items: center; gap: var(--space-2); background: var(--surface-2); border-left: 4px solid var(--accent); border-radius: var(--radius-md); }
	.d-txt { display: flex; flex-direction: column; line-height: 1.3; min-width: 0; }
	.day span[lang='km'] { font-size: var(--fs-xl); font-weight: 400; color: var(--text-secondary); line-height: var(--lh-kh); }
	.day .n { margin-left: auto; font-size: var(--fs-md); color: var(--muted-text); font-weight: 400; font-family: Inter, sans-serif; }
	.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-1); }
	.cell { aspect-ratio: 1; min-width: 0; }
	.cell.ghost { background: color-mix(in srgb, var(--accent) 10%, var(--card)); border-radius: var(--radius-sm); }
	.state { display: flex; flex-direction: column; align-items: center; gap: var(--space-2); padding: var(--space-8) var(--space-4); text-align: center; color: var(--text-secondary); }
	.state .kh { font-size: var(--fs-xl); }
	.state-title { font-family: var(--font-display); font-size: var(--fs-xl); color: var(--text); }
	.hint { font-size: var(--fs-md); }
	.hint.kh { font-size: var(--fs-lg); }
	.retry { min-height: var(--btn-tap); padding: 0 var(--space-6); border-radius: var(--radius-full); background: var(--accent); color: var(--on-accent); font-weight: 600; display: inline-flex; gap: var(--space-2); align-items: center; }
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

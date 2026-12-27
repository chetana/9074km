<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import { userStore, auth } from '$lib/auth';
	import { ogImageUrl, signUpload, uploadFile, saveMeta, invalidateListCache } from '$lib/api';
	import { compressImage } from '$lib/compressor';
	import { Semaphore } from '$lib/semaphore';
	import { mapLimit } from '$lib/upload-pool';
	import { recordUploads, type ExifMap, type UploadedItem } from '$lib/upload-exif';
	import YearList from './components/YearList.svelte';
	import MonthList from './components/MonthList.svelte';
	import DayList from './components/DayList.svelte';
	import DayFiles from './components/DayFiles.svelte';
	import Breadcrumb from './components/Breadcrumb.svelte';
	import { Sparkles, Inbox, CalendarDays, Film, LockKeyhole, Search } from 'lucide-svelte';
	import { suggestionBar } from '$lib/suggestion-bar.svelte';
	import { T as EV } from '$lib/events-i18n';
	import FabUpload from './components/FabUpload.svelte';
	import ViewToggle from './components/ViewToggle.svelte';
	import EventsGrid from './components/EventsGrid.svelte';
	import EventView from './components/EventView.svelte';
	import EventForm from './components/EventFormLazy.svelte';
	import Toasts from '$lib/Toasts.svelte';
	import { readerLangFor } from '$lib/events-ui';
	import { transition } from '$lib/view-transition';
	import type { EventDTO } from '$lib/events-types';
	import type { CoffreView } from '$lib/gifts-types';

	let { data } = $props();

	let year = $state<string | null>(null);
	let month = $state<string | null>(null);
	let day = $state<string | null>(null);
	let initialFile = $state<string | null>(null); // consommé une seule fois au deep link
	let dayFileCount = $state<number | null>(null);
	let view = $state<CoffreView>('dates');
	let eventId = $state<number | null>(null);
	// Vue Cadeaux chargée à la demande (chunk dynamique : le budget du bundle initial du coffre reste intact).
	let GiftsComp = $state<any>(null);
	$effect(() => {
		if (view === 'gifts' && !GiftsComp) {
			void import('./components/GiftsTimeline.svelte').then((m) => { GiftsComp = m.default; });
		}
	});
	const readerLang = $derived(readerLangFor($userStore?.name));

	// Recherche globale : panneau par-dessus la vue courante (qui reste montée), une entrée d'historique à elle.
	// Chargée à la demande, comme les cadeaux (budget du bundle initial).
	let searchOpen = $state(false);
	let search = $state<{ q: string; kind: 'all' | 'image' | 'video'; sort: 'asc' | 'desc'; all: boolean }>({ q: '', kind: 'all', sort: 'desc', all: false });
	let SearchComp = $state<typeof import('./components/SearchPanel.svelte').default | null>(null);
	$effect(() => {
		if (searchOpen && !SearchComp) void import('./components/SearchPanel.svelte').then((m) => { SearchComp = m.default; });
	});
	function openSearch() {
		if (searchOpen) return;
		search = { q: '', kind: 'all', sort: 'desc', all: false };
		searchOpen = true;
		history.pushState({ year, month, day, view, eventId, search: true }, '');
	}
	const closeSearch = () => history.back();
	function openEventFromSearch(id: number) { searchOpen = false; view = 'events'; eventId = id; pushState(); }
	function openDayFromSearch(date: string) {
		searchOpen = false;
		[year, month, day] = date.split('-');
		view = 'dates'; eventId = null; initialFile = null;
		pushState();
	}
	// « / » ouvre la recherche (hors champ de saisie et hors fenêtre modale).
	function onSlash(e: KeyboardEvent) {
		if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || !$userStore || searchOpen) return;
		if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
		if (document.querySelector('[aria-modal="true"]')) return;
		e.preventDefault();
		openSearch();
	}

	// Fiche évènement (création / édition) hébergée ici pour la vue Évènements.
	let formOpen = $state(false);
	let formEvent = $state<EventDTO | null>(null);
	let formInitial = $state<{ name?: string; dateStart?: string; dateEnd?: string; mediaPaths?: string[] } | undefined>(undefined);
	let deepLinkApplied = false; // empêche de réappliquer le deep link si on revient à year=null
	let skipPush = false; // éviter de pousser quand on revient via popstate

	// Niveau de navigation pour les transitions (0=années, 1=mois, 2=jours)
	const navLevel = $derived(day !== null ? 2 : month !== null ? 1 : year !== null ? 1 : 0);
	let prevNavLevel = 0;
	let slideDir = $state<'left' | 'right'>('left');
	$effect(() => {
		slideDir = navLevel >= prevNavLevel ? 'left' : 'right';
		prevNavLevel = navLevel;
	});

	// Deep link évènements / cadeaux : /coffre?v=events[&e=12] ou /coffre?v=gifts
	let eventsLinkApplied = false;
	$effect(() => {
		if (!eventsLinkApplied && (data.v === 'events' || data.v === 'gifts')) {
			eventsLinkApplied = true;
			if (data.v === 'gifts') {
				view = 'gifts';
				eventId = null;
			} else {
				view = 'events';
				const n = Number(data.e);
				eventId = Number.isInteger(n) && n > 0 ? n : null;
			}
		}
	});

	// Handle deep link on first load — une seule fois
	$effect(() => {
		if (!deepLinkApplied && data.y) {
			deepLinkApplied = true;
			year = data.y;
			month = data.m ?? null;
			day = data.d ?? null;
			initialFile = data.f ?? null;
		}
	});

	// Preview publique : lien partagé + non connecté
	const isSharedLink = $derived(!!(data.y && data.m && data.d && data.f));
	const previewSrc = $derived(
		isSharedLink ? ogImageUrl(`${data.y}/${data.m}/${data.d}/${data.f}`, 1200) : null
	);

	function pushState() {
		if (skipPush) { skipPush = false; return; }
		const state = { year, month, day, view, eventId };
		if (view === 'events') {
			history.pushState(state, '', `/coffre?v=events${eventId !== null ? `&e=${eventId}` : ''}`);
		} else if (view === 'gifts') {
			history.pushState(state, '', '/coffre?v=gifts');
		} else if (location.search.includes('v=events') || location.search.includes('v=gifts')) {
			history.pushState(state, '', '/coffre');
		} else {
			history.pushState(state, '');
		}
	}

	function setView(v: CoffreView) {
		if (v === view) return;
		transition(() => { view = v; eventId = null; pushState(); });
	}
	function openEvent(id: number) { transition(() => { eventId = id; pushState(); }); }
	function closeEvent() { transition(() => { eventId = null; pushState(); }); }

	function openCreate(initial?: typeof formInitial) { formEvent = null; formInitial = initial; formOpen = true; }
	function openEdit(ev: EventDTO) { formEvent = ev; formInitial = undefined; formOpen = true; }
	function onFormSaved(ev: EventDTO, created: boolean) {
		formOpen = false;
		if (created && formInitial?.mediaPaths?.length) openEvent(ev.id);
	}

	function selectYear(y: string) { year = y; month = null; day = null; initialFile = null; pushState(); }
	function selectMonth(m: string) { month = m; day = null; initialFile = null; pushState(); }
	function selectDay(d: string) { day = d; initialFile = null; pushState(); }

	function goToCoffre() { year = null; month = null; day = null; initialFile = null; dayFileCount = null; pushState(); }
	function goToYear() { month = null; day = null; initialFile = null; dayFileCount = null; pushState(); }
	function goToMonth() { day = null; initialFile = null; dayFileCount = null; pushState(); }

	// Re-toucher « Coffre » dans le dock : retour à l'accueil de la vue courante (liste des années ou des évènements).
	function goHome() {
		searchOpen = false;
		year = null; month = null; day = null; initialFile = null; dayFileCount = null; eventId = null; pushState();
		document.querySelector('.list-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
	}

	function goToday() {
		const now = new Date();
		year = String(now.getFullYear());
		month = String(now.getMonth() + 1).padStart(2, '0');
		day = String(now.getDate()).padStart(2, '0');
		pushState();
	}

	function onPopState(e: PopStateEvent) {
		const s = e.state && typeof e.state === 'object' ? e.state : null;
		const nextView: CoffreView = s?.view === 'events' || s?.view === 'gifts' ? s.view : 'dates';
		const nextEvent: number | null = typeof s?.eventId === 'number' ? s.eventId : null;
		const apply = () => {
			skipPush = true;
			year = s?.year ?? null;
			month = s?.month ?? null;
			day = s?.day ?? null;
			view = nextView;
			eventId = nextEvent;
			searchOpen = s?.search === true;
			// Sans ça, le prochain vrai changement de vue (ex. ouvrir un évènement) n'ajoutait aucune entrée d'historique.
			void tick().then(() => { skipPush = false; });
		};
		// Fermer un plein écran ne change pas la vue : pas de transition ici (elle couperait la sienne). Safari anime déjà son « retour ».
		if ((nextView !== view || nextEvent !== eventId) && !e.hasUAVisualTransition) transition(apply);
		else apply();
	}

	// --- FAB Upload (vues liste : year/month/day) ---
	let fabPhase = $state<'idle' | 'compressing' | 'uploading'>('idle');
	let fabCurrent = $state(0);
	let fabTotal = $state(0);

	async function handleListUpload(files: File[] | FileList, uploadDate: string, exifMap?: ExifMap) {
		const [upY, upM, upD] = uploadDate.split('-');
		const fileArray = Array.from(files);
		fabTotal = fileArray.length;
		fabCurrent = 0;

		const firstName = auth.getFirstName() || 'Chet';
		const metaUpdates: Record<string, string> = {};

		// Pipeline borné : 3 envois à la fois, compression 2 canvas max, chaque photo libérée après envoi
		// (250 photos en parallèle faisaient recharger Safari).
		fabPhase = 'compressing';
		const uploaded: UploadedItem[] = [];
		const canvasSlots = new Semaphore(2);
		await mapLimit(fileArray, 3, async (file) => {
			const isVid = /\.(mp4|mov|webm|avi|mkv)$/i.test(file.name);
			const exif = exifMap?.get(file) ?? null;
			try {
				const { blob, contentType, filename } = isVid
					? { blob: file as Blob, contentType: file.type, filename: file.name }
					: await canvasSlots.run(() => compressImage(file, exif));
				const path = `${upY}/${upM}/${upD}/${filename}`;
				const signedUrl = await signUpload(path, contentType);
				const bytes = new Uint8Array(await blob.arrayBuffer());
				await uploadFile(signedUrl, bytes, contentType);
				metaUpdates[filename] = firstName;
				uploaded.push({ path, size: bytes.byteLength, exif });
			} catch (e) {
				console.error('Upload failed for', file.name, e);
			} finally {
				fabCurrent += 1;
			}
		});

		if (Object.keys(metaUpdates).length > 0) {
			await saveMeta(upY, upM, upD, { ...metaUpdates });
		}

		void recordUploads(uploaded); // index EXIF, best-effort : n'attend pas et ne casse jamais l'envoi
		fabPhase = 'idle';
		invalidateListCache(`${upY}/${upM}/${upD}/`);

		// Naviguer vers la date uploadée
		year = upY;
		month = upM;
		day = upD;
		initialFile = null;
		pushState();
		return uploaded.map((u) => u.path); // chemins réellement envoyés : sert au rattachement à l'évènement
	}

	onMount(() => {
		window.addEventListener('popstate', onPopState);
		window.addEventListener('coffre:home', goHome);
		window.addEventListener('keydown', onSlash);
		// Initialiser l'état history après que le deep link ait été appliqué
		// (le $effect du deep link tourne avant onMount)
		history.replaceState({ year, month, day, view, eventId }, '');
	});

	onDestroy(() => {
		window.removeEventListener('popstate', onPopState);
		window.removeEventListener('coffre:home', goHome);
		window.removeEventListener('keydown', onSlash);
	});
</script>

<svelte:head>
	<title>Chet & Lys · Coffre</title>
	<!-- AI-DEV: OG tags pour preview Telegram/WhatsApp/Facebook/iMessage.
	     CRITIQUE — ne pas supprimer ni déplacer côté client.
	     Fonctionnement : les bots de scraping ne font pas tourner JS ; ils lisent le HTML SSR.
	     `data.origin` doit être absolu (les bots rejettent les URLs relatives pour og:image).
	     `data.origin` vient de +page.ts → url.origin, disponible côté serveur ET client.
	     L'endpoint /api/coffre/og-image ne requiert PAS d'auth — accessible publiquement. -->
	{#if data.y && data.m && data.d && data.f}
		{@const ogImg = `${data.origin}/api/coffre/og-image?path=${encodeURIComponent(`${data.y}/${data.m}/${data.d}/${data.f}`)}&w=1200`}
		<meta property="og:title" content="Chet & Lys — Souvenir partagé 💌" />
		<meta property="og:description" content="Un souvenir du {data.d}/{data.m}/{data.y}" />
		<meta property="og:image" content={ogImg} />
		<meta property="og:image:width" content="1200" />
		<meta property="og:image:type" content="image/jpeg" />
		<meta property="og:type" content="website" />
		<meta name="twitter:card" content="summary_large_image" />
		<meta name="twitter:image" content={ogImg} />
	{/if}
</svelte:head>

<div class="page">
	{#if !$userStore}
		{#if isSharedLink && previewSrc}
			<!-- Preview publique : photo partagée visible sans connexion -->
			<div class="preview-page">
				<div class="preview-photo">
					<img src={previewSrc} alt="Souvenir partagé" />
				</div>
				<div class="preview-footer">
					<div class="preview-label">
						<span class="preview-title">Chet & Lys</span>
						<span class="preview-date">{data.d}/{data.m}/{data.y}</span>
					</div>
					<button class="btn-google" onclick={() => auth.signIn()}>
						<svg width="16" height="16" viewBox="0 0 24 24">
							<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
							<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
							<path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
							<path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
						</svg>
						Ouvrir le coffre · ប្រអប់
					</button>
				</div>
			</div>
		{:else}
			<!-- Auth gate standard -->
			<div class="auth-gate">
				<div class="lock"><LockKeyhole size={34} strokeWidth={1.8} aria-hidden="true" /></div>
				<h2>Coffre · ប្រអប់</h2>
				<p>Connecte-toi pour accéder aux souvenirs</p>
				<button class="btn-google" onclick={() => auth.signIn()}>
					<svg width="18" height="18" viewBox="0 0 24 24">
						<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
						<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
						<path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
						<path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
					</svg>
					Se connecter avec Google
				</button>
			</div>
		{/if}
	{:else}
		<!-- La vue reste montée sous la recherche (défilement et filtres conservés), mais inerte. -->
		<div class="under" inert={searchOpen}>
		<!-- Header -->
		<header class="header glass">
			<Breadcrumb
				{year} {month} {day}
				fileCount={dayFileCount}
				onCoffre={goToCoffre}
				onYear={goToYear}
				onMonth={goToMonth}
				onEventBack={view === 'events' && eventId !== null ? closeEvent : null}
			/>
			{#if view === 'events' && eventId === null && suggestionBar.todo > 0}
				<button class="todo" onclick={() => suggestionBar.openSort?.()} aria-label="{suggestionBar.todo} {EV.toClassify.fr} · {EV.toClassify.kh}" title="{EV.toClassify.fr} · {EV.toClassify.kh}">
					<Inbox size={20} aria-hidden="true" /><span class="sugg-n">{suggestionBar.todo}</span>
				</button>
			{/if}
			{#if view === 'events' && eventId === null && suggestionBar.count > 0}
				<button class="sugg-btn" onclick={() => suggestionBar.open?.()} aria-haspopup="dialog" aria-label="{EV.suggTitle.fr} · {EV.suggTitle.kh} · {suggestionBar.count}" title="{EV.suggTitle.fr} · {EV.suggTitle.kh}">
					<Sparkles size={20} aria-hidden="true" /><span class="sugg-n">{suggestionBar.count}</span>
				</button>
			{/if}
			<div class="header-actions">
				{#if view !== 'gifts'}
					<button class="icon-btn" type="button" onclick={openSearch} title="{EV.searchCoffre.fr} · {EV.searchCoffre.kh} ( / )" aria-label="{EV.searchCoffre.fr} · {EV.searchCoffre.kh}" aria-keyshortcuts="/">
						<Search size={20} strokeWidth={1.9} aria-hidden="true" />
					</button>
				{/if}
				{#if day !== null}
					<a href="/fiancailles?y={year}&m={month}&d={day}" class="icon-btn" title="Galerie PS3 · រូបថត" aria-label="Galerie PS3 · រូបថត">
						<Film size={20} strokeWidth={1.9} aria-hidden="true" />
					</a>
				{/if}
				{#if year === null && view === 'dates'}
					<button class="icon-btn" type="button" onclick={goToday} title="Aujourd'hui · ថ្ងៃនេះ" aria-label="Aujourd'hui · ថ្ងៃនេះ">
						<CalendarDays size={20} strokeWidth={1.9} aria-hidden="true" />
					</button>
				{/if}
				<button class="icon-btn" type="button" onclick={() => auth.signOut()} title="Déconnexion" aria-label="Déconnexion">
					{#if $userStore.picture}
						<img src={$userStore.picture} alt="" class="avatar" />
					{:else}
						<span class="avatar-fallback" aria-hidden="true">{($userStore.name?.trim()[0] ?? '?').toUpperCase()}</span>
					{/if}
				</button>
			</div>
		</header>

		<!-- Sélecteur Dates | Évènements : seulement à la racine de chaque vue -->
		{#if (view === 'dates' && year === null) || (view === 'events' && eventId === null) || view === 'gifts'}
			<ViewToggle {view} onChange={setView} />
		{/if}

		<!-- Content -->
		<div class="content">
			{#if view === 'gifts'}
				<div class="list-scroll">
					{#if GiftsComp}
						<GiftsComp {readerLang} />
					{:else}
						<div class="gifts-loading" aria-busy="true"><span class="skeleton"></span><span class="skeleton"></span></div>
					{/if}
				</div>
			{:else if view === 'events'}
				{#if eventId === null}
					<div class="list-scroll">
						<EventsGrid {readerLang} onOpen={openEvent} onCreate={() => openCreate()} />
					</div>
				{:else}
					{#key eventId}
						<EventView
							{eventId}
							{readerLang}
							onBack={closeEvent}
							onEdit={openEdit}
							onCreateFor={(paths) => openCreate({ mediaPaths: paths })}
						/>
					{/key}
				{/if}
			{:else if day !== null && year !== null && month !== null}
				<DayFiles
					{year} {month} {day}
					{initialFile}
					onDayChange={selectDay}
					onDateChange={(y, m, d) => { year = y; month = m; day = d; initialFile = null; pushState(); }}
					onCountChange={(n) => { dayFileCount = n; }}
				/>
			{:else}
				<div class="list-scroll">
					{#key `${year}-${month}`}
						<div class="slide-in slide-{slideDir}">
							{#if year === null}
								<YearList onSelect={selectYear} />
							{:else if month === null}
								<MonthList {year} onSelect={selectMonth} />
							{:else}
								<DayList {year} {month} onSelect={selectDay} />
							{/if}
						</div>
					{/key}
				</div>

				<!-- FAB visible sur toutes les vues liste -->
				<FabUpload
					phase={fabPhase}
					current={fabCurrent}
					total={fabTotal}
					currentDate={new Date().toLocaleDateString('sv')}
					onFiles={handleListUpload}
				/>
			{/if}
		</div>

		</div>

		{#if searchOpen && SearchComp}
			<SearchComp bind:search {readerLang} onClose={closeSearch} onOpenEvent={openEventFromSearch} onOpenDay={openDayFromSearch} />
		{/if}

		<EventForm open={formOpen} event={formEvent} initial={formInitial} onclose={() => (formOpen = false)} onSaved={onFormSaved} />
		<Toasts />
	{/if}
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		height: 100%;
		position: relative;
	}

	.under {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	/* Recherche ouverte : on enferme les éléments flottants de la vue couverte (bouton « + ») sous le panneau. */
	.under[inert] { position: relative; z-index: 0; }

	/* Preview publique (lien partagé, non connecté) */
	.preview-page {
		display: flex;
		flex-direction: column;
		height: 100%;
		background: #000;
	}

	.preview-photo {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
	}

	.preview-photo img {
		width: 100%;
		height: 100%;
		object-fit: contain;
		display: block;
	}

	.preview-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		padding-bottom: calc(var(--space-3) + env(safe-area-inset-bottom));
		background: var(--card);
		border-top: 1px solid var(--border);
		flex-shrink: 0;
	}

	.preview-label {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.preview-title {
		font-size: var(--fs-md);
		font-weight: 600;
		color: var(--accent);
	}

	.preview-date {
		font-size: var(--fs-sm);
		color: var(--muted);
	}

	/* Auth gate */
	.auth-gate {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		height: 100%;
		gap: var(--space-4);
		padding: var(--space-8);
		text-align: center;
	}

	.lock {
		width: 4rem;
		height: 4rem;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--leaf-wash, var(--raised));
		color: var(--leaf-deep, var(--accent-deep));
	}

	h2 {
		font-size: var(--fs-2xl);
		color: var(--accent);
	}

	p {
		color: var(--muted);
		font-size: var(--fs-md);
	}

	.btn-google {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		padding: var(--space-3) var(--space-4);
		font-size: var(--fs-md);
		color: var(--text);
		margin-top: var(--space-2);
		transition: border-color 0.2s;
	}

	.btn-google:hover {
		border-color: var(--accent);
	}

	/* Header */
	/* PWA iPhone (black-translucent + viewport-fit=cover) : sans la zone sûre du haut, le titre passe sous la Dynamic Island. */
	.header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: calc(0.65rem + env(safe-area-inset-top, 0px)) var(--space-4) 0.55rem;
		flex-shrink: 0;
		position: relative;
		z-index: 2;
	}

	.sugg-btn {
		min-width: var(--btn-tap); min-height: var(--btn-tap); display: inline-flex; align-items: center; justify-content: center; gap: var(--space-1);
		padding: 0 var(--space-3); margin-right: var(--space-2); border-radius: var(--radius-full); flex-shrink: 0;
		background: linear-gradient(150deg, var(--accent), var(--accent-warm)); color: var(--on-accent); box-shadow: var(--shadow-accent); font-weight: 600;
	}
	.todo {
		min-width: var(--btn-tap); min-height: var(--btn-tap); display: inline-flex; align-items: center; justify-content: center; gap: var(--space-1);
		padding: 0 var(--space-3); margin-right: var(--space-2); border-radius: var(--radius-full); flex-shrink: 0;
		background: var(--lavender); color: var(--on-lavender); font-weight: 600;
	}
	.sugg-n { font-family: var(--font-display); font-size: var(--fs-lg); }
	.header-actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.icon-btn {
		width: var(--btn-tap);
		height: var(--btn-tap);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		border-radius: 12px;
		color: var(--ink-soft, var(--text-secondary));
		background: transparent;
		transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
	}

	.icon-btn:hover {
		background: var(--leaf-wash, var(--raised));
		color: var(--leaf-deep, var(--accent-deep));
	}

	.icon-btn:active {
		transform: scale(0.94);
		background: var(--leaf-wash, var(--raised));
	}

	.avatar {
		width: 30px;
		height: 30px;
		border-radius: var(--radius-full);
		border: 1px solid var(--line, var(--border));
		object-fit: cover;
		display: block;
	}

	.avatar-fallback {
		width: 30px;
		height: 30px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: var(--leaf-wash, var(--raised));
		color: var(--leaf-deep, var(--accent-deep));
		font-family: var(--font-display);
		font-size: 15px;
		font-weight: 700;
		line-height: 1;
	}

	/* Content */
	.content {
		flex: 1;
		overflow: hidden;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	/* Scroll pour les vues liste (Year/Month/Day) */
	.list-scroll {
		flex: 1;
		overflow-y: auto;
		overflow-x: hidden;
		-webkit-overflow-scrolling: touch;
	}

	.gifts-loading {
		display: flex;
		gap: var(--space-4);
		padding: var(--space-6) var(--space-4);
	}
	.gifts-loading .skeleton {
		display: block;
		flex: 0 0 min(78vw, 300px);
		aspect-ratio: 4 / 5;
		border-radius: 26px;
	}

	@keyframes slide-from-left {
		from { transform: translateX(-18px); opacity: 0; }
		to   { transform: translateX(0);     opacity: 1; }
	}

	@keyframes slide-from-right {
		from { transform: translateX(18px); opacity: 0; }
		to   { transform: translateX(0);    opacity: 1; }
	}

	.slide-in.slide-left  { animation: slide-from-right 0.22s ease-out; }
	.slide-in.slide-right { animation: slide-from-left  0.22s ease-out; }
</style>

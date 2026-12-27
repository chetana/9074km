<script lang="ts" module>
	import { createMediaCache, preloadTargets } from '$lib/viewer/media-cache';
	// Partagé entre les ouvertures : rouvrir ou revenir en arrière ne recharge pas les dernières photos.
	const cache = createMediaCache();
</script>

<script lang="ts">
	import { onMount, onDestroy, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { X, Star, Download, ChevronLeft, Maximize, Minimize, Keyboard } from 'lucide-svelte';
	import { ogImageUrl } from '$lib/api';
	import { IDENTITY, MAX_SCALE, containSize, clampZoom, zoomAround, pinchZoom, rubberZoom, type Zoom, type Point } from '$lib/viewer/zoom';
	import { viewerShortcut, type ViewerAction } from '$lib/viewer/shortcuts';
	import { createTapDetector } from '$lib/viewer/tap';
	import { focusTrap } from '$lib/overlay';
	import { T } from '$lib/events-i18n';
	import { REACTIONS } from '$lib/i18n';

	interface FileItem {
		name: string;
		signedUrl: string | null;
	}

	interface Props {
		items: FileItem[];
		initialIndex: number;
		reactions: Record<string, string[]>;
		hasPrevDay: boolean;
		hasNextDay: boolean;
		onClose: () => void;
		/** Optimiste côté appelant ; rejette après avoir annulé si l'enregistrement échoue. */
		onReactionToggle: (filename: string, emoji: string) => void | Promise<void>;
		/** Largeur des vignettes de la grille : affichée tout de suite, en attendant la photo entière. */
		thumbWidth?: number;
		onGetUrl: (name: string) => Promise<string>;
		onShare: (filename: string) => void;
		onCopyLink: (filename: string) => void;
		onPrevDay: () => void;
		onNextDay: () => void;
		/** Évènement : pose la photo courante comme couverture (☆) ; coverName = couverture actuelle. */
		onSetCover?: (name: string) => void;
		coverName?: string | null;
		/** Ouvert depuis un évènement : son nom remplace le nom du fichier, ✕ devient « retour à l'évènement ». */
		title?: string | null;
		titleLang?: string;
		/** Appelé à chaque média affiché. */
		onIndexChange?: (name: string) => void;
	}

	let {
		items,
		initialIndex,
		reactions,
		hasPrevDay,
		hasNextDay,
		onClose,
		onReactionToggle,
		onGetUrl,
		onShare,
		onCopyLink,
		onPrevDay,
		onNextDay,
		onSetCover,
		coverName = null,
		title = null,
		titleLang,
		onIndexChange,
		thumbWidth = 300
	}: Props = $props();

	// Ouverture portée par une View Transition : pas de second fondu (décidé une fois, sinon il rejouerait après coup).
	const morphing = 'vt' in document.documentElement.dataset;
	let currentIndex = $state(initialIndex);
	let barsVisible = $state(true);
	let toastMsg = $state<string | null>(null);
	let toastTimer: ReturnType<typeof setTimeout> | null = null;

	// URL affichable par fichier : photo décodée (cache partagé) ou URL signée d'une vidéo (jamais préchargée en entier).
	let urls = $state<Record<string, string>>({});

	async function load(idx: number) {
		const item = items[idx];
		if (!item || urls[item.name]) return;
		const { name, signedUrl } = item;
		const resolve = async () => signedUrl ?? (await onGetUrl(name));
		try {
			urls[name] = isVideo(name) ? await resolve() : (cache.ready(name) ?? (await cache.ensure(name, resolve)));
		} catch {
			urls[name] = await resolve(); // image indécodable ici : on laisse la balise essayer
		}
	}

	$effect(() => {
		const i = currentIndex;
		const n = items.length;
		untrack(() => [i, ...preloadTargets(i, n)].forEach((x) => void load(x).catch(() => {})));
	});

	let stripEl = $state<HTMLElement>();
	$effect(() => {
		const name = items[currentIndex]?.name;
		// Une vidéo quittée ne continue pas à jouer hors champ.
		stripEl?.querySelectorAll('video').forEach((v) => v.pause());
		if (name) untrack(() => { onIndexChange?.(name); zoom = IDENTITY; tap.cancel(); });
	});

	function toggleBars() {
		barsVisible = !barsVisible;
	}

	function showToast(msg: string) {
		toastMsg = msg;
		if (toastTimer) clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			toastMsg = null;
		}, 2000);
	}

	function handleCopyLink() {
		onCopyLink(items[currentIndex].name);
		showToast('Copié · ចម្លង');
	}

	function handleShare() {
		onShare(items[currentIndex].name);
	}

	// Fichier stocké (pas une capture) : partage natif sur mobile pour l'enregistrer dans Photos, sinon téléchargement.
	async function handleDownload() {
		const url = currentUrl;
		if (!url) return;
		const name = currentItem.name.split('/').pop() ?? 'photo';
		try {
			const res = await fetch(url);
			if (!res.ok) throw new Error(String(res.status));
			const blob = await res.blob();
			const file = new File([blob], name, { type: blob.type });
			if (navigator.canShare?.({ files: [file] })) {
				await navigator.share({ files: [file] }).catch(() => {});
				return;
			}
			const a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = name;
			a.click();
			setTimeout(() => URL.revokeObjectURL(a.href), 10000);
			showToast('Téléchargé · បានទាញយក');
		} catch {
			window.open(url, '_blank');
		}
	}

	function isVideo(name: string) {
		return /\.(mp4|mov|webm|avi|mkv)$/i.test(name);
	}

	// --- Gestes : pincer, déplacer, glisser, tap (barres), double-tap (❤️, ou retour à 1× si zoomé) ---
	let wrapper = $state<HTMLElement>();
	let zoom = $state<Zoom>(IDENTITY);
	let dragDelta = $state(0);
	let gesturing = $state(false);
	let mode: 'none' | 'pending' | 'pinch' | 'pan' | 'swipe' = 'none';
	const pointers = new Map<number, Point>();
	let start = { x: 0, y: 0, zoom: IDENTITY, video: false };
	let pinchStart = { zoom: IDENTITY, dist: 1, mid: { x: 0, y: 0 } };

	function geometry() {
		const box = wrapper!.getBoundingClientRect();
		const img = wrapper!.querySelector<HTMLImageElement>('img[data-current]');
		const size = { w: box.width, h: box.height };
		return { box: size, content: containSize({ w: img?.naturalWidth ?? 0, h: img?.naturalHeight ?? 0 }, size), cx: box.left + box.width / 2, cy: box.top + box.height / 2 };
	}
	const fromCenter = (p: Point): Point => { const g = geometry(); return { x: p.x - g.cx, y: p.y - g.cy }; };
	const currentIsVideo = () => isVideo(items[currentIndex]?.name ?? '');

	function zoomTo(scale: number, at: Point = { x: 0, y: 0 }) {
		if (currentIsVideo()) return;
		const g = geometry();
		zoom = clampZoom(zoomAround(zoom, Math.min(MAX_SCALE, Math.max(1, scale)), at), g.box, g.content);
	}
	function settle() {
		const g = geometry();
		zoom = zoom.scale < 1.05 ? IDENTITY : clampZoom(zoom, g.box, g.content);
	}
	const twoFingers = () => {
		const [a, b] = [...pointers.values()];
		return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: fromCenter({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) };
	};
	const capture = (id: number) => { try { wrapper!.setPointerCapture(id); } catch { /* pointeur déjà relâché */ } };

	const tap = createTapDetector({
		onSingle: () => { barsVisible = !barsVisible; },
		onDouble: (p) => { if (zoom.scale > 1) zoom = IDENTITY; else react(p); }
	});

	function onPointerDown(e: PointerEvent) {
		if (e.button > 0 || pointers.size >= 2) return;
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pointers.size === 1) {
			mode = 'pending';
			start = { x: e.clientX, y: e.clientY, zoom, video: !!(e.target as Element).closest('video') };
		} else if (!currentIsVideo()) {
			mode = 'pinch';
			gesturing = true;
			dragDelta = 0;
			tap.cancel();
			pinchStart = { zoom, ...twoFingers() };
			for (const id of pointers.keys()) capture(id);
		}
	}

	function onPointerMove(e: PointerEvent) {
		if (!pointers.has(e.pointerId)) return;
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		const g = geometry();
		if (mode === 'pinch') {
			if (pointers.size === 2) { const f = twoFingers(); zoom = rubberZoom(pinchZoom(pinchStart, f.dist, f.mid), g.box, g.content); }
			return;
		}
		const dx = e.clientX - start.x;
		const dy = e.clientY - start.y;
		if (mode === 'pending') {
			if (Math.hypot(dx, dy) < 8) return;
			tap.cancel();
			// Zoomé : le déplacement prime. À 1× : glisser change de photo (doigt ou stylet).
			mode = zoom.scale > 1 ? 'pan' : e.pointerType !== 'mouse' && Math.abs(dx) > Math.abs(dy) ? 'swipe' : 'none';
			if (mode === 'none') return;
			gesturing = true;
			capture(e.pointerId);
		}
		if (mode === 'pan') zoom = rubberZoom({ scale: start.zoom.scale, x: start.zoom.x + dx, y: start.zoom.y + dy }, g.box, g.content);
		else if (mode === 'swipe') dragDelta = dx;
	}

	function onPointerUp(e: PointerEvent) {
		if (!pointers.delete(e.pointerId)) return;
		const cancelled = e.type === 'pointercancel';
		if (mode === 'pinch' && pointers.size === 1) {
			// Un doigt reste : on enchaîne sur le déplacement.
			settle();
			const [p] = pointers.values();
			start = { ...start, x: p.x, y: p.y, zoom };
			mode = zoom.scale > 1 ? 'pan' : 'none';
			return;
		}
		if (mode === 'pending' && !cancelled && !start.video) tap.tap({ x: e.clientX, y: e.clientY });
		if (mode === 'pinch' || mode === 'pan') settle();
		if (mode === 'swipe' && !cancelled) {
			const threshold = window.innerWidth * 0.25;
			if (dragDelta < -threshold) next();
			else if (dragDelta > threshold) prev();
		}
		mode = 'none';
		gesturing = false;
		dragDelta = 0;
	}

	/** Molette (et pincement du pavé tactile) : non passif pour que la page ne défile ni ne zoome. */
	function wheelZoom(node: HTMLElement) {
		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			zoomTo(zoom.scale * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), fromCenter({ x: e.clientX, y: e.clientY }));
		};
		node.addEventListener('wheel', onWheel, { passive: false });
		return { destroy: () => node.removeEventListener('wheel', onWheel) };
	}

	function next() {
		if (currentIndex < items.length - 1) currentIndex++;
		else if (hasNextDay) onNextDay();
	}
	function prev() {
		if (currentIndex > 0) currentIndex--;
		else if (hasPrevDay) onPrevDay();
	}

	// --- Réactions ---
	let hearts = $state<{ id: number; x: number; y: number; on: boolean }[]>([]);
	let heartId = 0;
	function toggleReaction(emoji: string) {
		void Promise.resolve(onReactionToggle(items[currentIndex].name, emoji)).catch(() => showToast('Non enregistré · មិនបានរក្សាទុក'));
	}
	function react(p?: Point) {
		if (currentIsVideo()) return;
		const id = ++heartId;
		hearts.push({ id, x: p?.x ?? innerWidth / 2, y: p?.y ?? innerHeight / 2, on: !currentReactions.includes(REACTIONS[0]) });
		setTimeout(() => (hearts = hearts.filter((h) => h.id !== id)), 900);
		toggleReaction(REACTIONS[0]);
	}

	// --- Plein écran (absent sur iPhone : le bouton disparaît) ---
	let backdrop = $state<HTMLElement>();
	let isFullscreen = $state(false);
	const canFullscreen = !!document.fullscreenEnabled;
	function toggleFullscreen() {
		if (!canFullscreen) return;
		void (document.fullscreenElement ? document.exitFullscreen() : backdrop!.requestFullscreen()).catch(() => {});
	}

	// --- Clavier ---
	let helpOpen = $state(false);
	const actions: Record<ViewerAction, () => void> = {
		prev, next,
		close: () => {
			if (helpOpen) helpOpen = false;
			else if (document.fullscreenElement) toggleFullscreen();
			else onClose();
		},
		fullscreen: toggleFullscreen,
		download: () => void handleDownload(),
		copy: handleCopyLink,
		react: () => react(),
		help: () => (helpOpen = !helpOpen),
		zoomIn: () => zoomTo(zoom.scale * 1.5),
		zoomOut: () => zoomTo(zoom.scale / 1.5),
		zoomReset: () => (zoom = IDENTITY)
	};
	function onKeyDown(e: KeyboardEvent) {
		const action = viewerShortcut(e);
		if (!action) return;
		e.preventDefault();
		actions[action]();
	}

	const SHORTCUTS = [
		['← →', 'Photo précédente / suivante', 'រូបមុន / បន្ទាប់'],
		['Échap', 'Fermer', 'បិទ'],
		['F', 'Plein écran', 'ពេញអេក្រង់'],
		['D', 'Télécharger', 'ទាញយក'],
		['C', 'Copier le lien', 'ចម្លងតំណ'],
		['R', 'Réagir ❤️ (ou double-clic)', 'ដាក់បេះដូង'],
		['+ − 0', 'Zoom (ou molette)', 'ពង្រីក / បង្រួម'],
		['P', 'Diaporama (depuis un évènement)', 'បញ្ចាំងរូប'],
		['/', 'Rechercher (depuis le coffre)', 'ស្វែងរក'],
		['?', 'Cette aide', 'ជំនួយ']
	];

	const onFullscreenChange = () => (isFullscreen = !!document.fullscreenElement);

	onMount(() => {
		window.addEventListener('keydown', onKeyDown);
		document.addEventListener('fullscreenchange', onFullscreenChange);
		// Prevent body scroll
		document.body.style.overflow = 'hidden';
	});

	onDestroy(() => {
		window.removeEventListener('keydown', onKeyDown);
		document.removeEventListener('fullscreenchange', onFullscreenChange);
		if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
		document.body.style.overflow = '';
		tap.cancel();
		if (toastTimer) clearTimeout(toastTimer);
	});

	const currentItem = $derived(items[currentIndex]);
	const currentUrl = $derived(urls[currentItem?.name] ?? null);
	const currentReactions = $derived(reactions[currentItem?.name?.split('/').pop() ?? ''] ?? []);

	// Le strip se décale de (slideWidth + gap) par index, puis recalé de +peek pour centrer
	// Tout est exprimé via les variables CSS --peek et --gap — aucun px hardcodé ici
	const stripStyle = $derived(
		`transform: translateX(calc(${-currentIndex} * (var(--slide-w) + var(--gap)) + var(--peek) + ${dragDelta}px)); transition: ${gesturing ? 'none' : 'transform 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94)'}`
	);
</script>

<!-- Backdrop -->
<div
	class="viewer-backdrop"
	class:fade={!morphing}
	role="dialog"
	aria-modal="true"
	aria-label={title ?? currentItem?.name?.split('/').pop()}
	tabindex="-1"
	use:focusTrap
	bind:this={backdrop}
>
	<!-- Top bar -->
	{#if barsVisible}
		<div class="top-bar" transition:fly={{ y: -48, duration: 200 }}>
			{#if title}
				<button class="bar-btn" onclick={onClose} aria-label="{T.backToEvent.fr} · {T.backToEvent.kh}"><ChevronLeft size={22} /></button>
				<span class="filename event-title" lang={titleLang}>{title}</span>
			{:else}
				<button class="bar-btn" onclick={onClose} aria-label="Fermer"><X size={18} /></button>
				<span class="filename">{currentItem?.name?.split('/').pop() ?? ''}</span>
			{/if}
			<div class="bar-actions">
				{#if onSetCover}
					<button class="bar-btn cover-btn" onclick={() => onSetCover(currentItem.name)} aria-pressed={coverName === currentItem?.name} aria-label="Couverture · រូបគម្រប" title="Couverture · រូបគម្រប"><Star size={20} fill={coverName === currentItem?.name ? 'currentColor' : 'none'} /></button>
				{/if}
				<button class="bar-btn" onclick={handleDownload} disabled={!currentUrl} aria-label="Télécharger · ទាញយក" title="Télécharger · ទាញយក"><Download size={20} /></button>
				<button class="bar-btn" onclick={handleCopyLink} aria-label="Copier le lien">🔗</button>
				<button class="bar-btn" onclick={handleShare} aria-label="Partager">⬆</button>
			</div>
		</div>
	{/if}

	<!-- Media strip : seules la photo courante et ses voisines sont dans le DOM. -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="media-strip-wrapper" bind:this={wrapper} use:wheelZoom onpointerdown={onPointerDown} onpointermove={onPointerMove} onpointerup={onPointerUp} onpointercancel={onPointerUp}>
		<div class="media-strip" style={stripStyle} bind:this={stripEl}>
			{#each items as item, i (item.name)}
				{@const current = i === currentIndex}
				<div class="media-slide">
					{#if Math.abs(i - currentIndex) <= 1}
						{#if !isVideo(item.name)}
							<img
								src={urls[item.name] ?? ogImageUrl(item.name, thumbWidth)}
								alt={item.name}
								class="media-img"
								class:gesturing
								class:zoomed={current && zoom.scale > 1}
								data-current={current || undefined}
								data-zoom={current ? zoom.scale.toFixed(2) : undefined}
								style={current ? `transform: translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` : ''}
								draggable="false"
							/>
						{:else if urls[item.name]}
							<video src={urls[item.name]} controls playsinline preload={current ? 'auto' : 'metadata'} class="media-video"></video>
						{:else if current}
							<div class="media-loading">⏳</div>
						{/if}
					{/if}
				</div>
			{/each}
		</div>
	</div>

	{#each hearts as h (h.id)}
		<span class="heart" style="left: {h.x}px; top: {h.y}px" aria-hidden="true">{h.on ? REACTIONS[0] : '🤍'}</span>
	{/each}

	<div class="tools">
		{#if zoom.scale > 1}
			<button class="tool" onclick={() => (zoom = IDENTITY)} aria-label="Taille d’origine · ទំហំដើម">1:1</button>
		{/if}
		{#if barsVisible}
			{#if canFullscreen}
				<button class="tool full-btn" onclick={toggleFullscreen} aria-pressed={isFullscreen} aria-keyshortcuts="f" aria-label="Plein écran · ពេញអេក្រង់" title="Plein écran · ពេញអេក្រង់ (F)">
					{#if isFullscreen}<Minimize size={20} />{:else}<Maximize size={20} />{/if}
				</button>
			{/if}
			<button class="tool help-btn" onclick={() => (helpOpen = !helpOpen)} aria-expanded={helpOpen} aria-keyshortcuts="?" aria-label="Raccourcis clavier · ផ្លូវកាត់ក្ដារចុច" title="Raccourcis clavier · ផ្លូវកាត់ក្ដារចុច (?)"><Keyboard size={20} /></button>
		{/if}
	</div>

	{#if helpOpen}
		<div class="help" role="dialog" aria-label="Raccourcis clavier · ផ្លូវកាត់ក្ដារចុច">
			<dl>
				{#each SHORTCUTS as [keys, fr, kh]}
					<dt><kbd>{keys}</kbd></dt>
					<dd>{fr}<span lang="km">{kh}</span></dd>
				{/each}
			</dl>
			<button class="tool" onclick={() => (helpOpen = false)} aria-label="Fermer l’aide · បិទជំនួយ"><X size={18} /></button>
		</div>
	{/if}

	<!-- Navigation arrows (desktop) -->
	{#if currentIndex > 0 || hasPrevDay}
		<button
			class="nav-arrow nav-prev"
			class:cross-day={currentIndex === 0 && hasPrevDay}
			onclick={prev}
			aria-label="Précédent"
		>‹</button>
	{/if}
	{#if currentIndex < items.length - 1 || hasNextDay}
		<button
			class="nav-arrow nav-next"
			class:cross-day={currentIndex === items.length - 1 && hasNextDay}
			onclick={next}
			aria-label="Suivant"
		>›</button>
	{/if}

	<!-- Bottom bar -->
	{#if barsVisible}
		<div class="bottom-bar" transition:fly={{ y: 80, duration: 200 }}>
			<!-- Reactions -->
			<div class="reactions-row">
				{#each REACTIONS as emoji}
					{@const active = currentReactions.includes(emoji)}
					<button
						class="reaction-btn"
						class:active
						onclick={() => toggleReaction(emoji)}
						aria-pressed={active}
					>
						{emoji}
					</button>
				{/each}
			</div>
			<!-- Index indicator -->
			<div class="index-indicator">{currentIndex + 1} / {items.length}</div>
		</div>
	{/if}

	<!-- Toast -->
	{#if toastMsg}
		<div class="toast" transition:fly={{ y: 20, duration: 200 }}>
			{toastMsg}
		</div>
	{/if}
</div>

<style>
	.viewer-backdrop {
		position: fixed;
		inset: 0;
		background: #000;
		z-index: 200;
		overflow: hidden;
		outline: none;
	}
	.viewer-backdrop.fade { animation: viewer-open 0.22s cubic-bezier(0.25, 0.46, 0.45, 0.94) both; }

	@keyframes viewer-open {
		from { opacity: 0; transform: scale(0.96); }
		to   { opacity: 1; transform: scale(1); }
	}

	/* Top bar */
	.top-bar {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		display: flex;
		align-items: center;
		padding: var(--space-3) var(--space-2);
		padding-top: calc(var(--space-3) + env(safe-area-inset-top, 0px));
		background: linear-gradient(to bottom, rgba(0, 0, 0, 0.7), transparent);
		z-index: 10;
		gap: var(--space-2);
	}

	.filename {
		flex: 1;
		font-size: var(--fs-base);
		color: rgba(255, 255, 255, 0.85);
		text-align: center;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.top-bar .filename.event-title {
		font-family: var(--font-display);
		white-space: normal;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		line-height: 1.3;
	}

	.event-title:lang(km) {
		line-height: var(--lh-kh);
	}

	.bar-actions {
		display: flex;
		gap: 4px;
	}

	/* Tous les boutons de la barre du haut : jamais écrasés par le nom du fichier, cibles ≥ 44 px (iPhone 393 px). */
	.top-bar .bar-btn {
		flex-shrink: 0;
		min-width: var(--btn-tap);
		min-height: var(--btn-tap);
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.top-bar .filename {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.cover-btn[aria-pressed='true'] {
		color: var(--gold);
	}

	.bar-btn {
		color: white;
		font-size: var(--fs-xl);
		padding: var(--space-2) var(--space-2);
		border-radius: var(--radius-sm);
		background: rgba(255, 255, 255, 0.1);
		flex-shrink: 0;
	}

	/* Media strip (peek effect) */
	.media-strip-wrapper {
		position: absolute;
		inset: 0;
		overflow: hidden;
		touch-action: none;
		--peek: 0px; /* plus de voisine devinée au bord : elle n'apparaît que pendant le glissement */
		--gap: 12px;
		--slide-w: calc(100% - 2 * var(--peek));
	}

	.media-strip {
		display: flex;
		width: 100%;
		height: 100%;
		will-change: transform;
		gap: var(--gap);
	}

	.media-slide {
		flex: 0 0 var(--slide-w);
		height: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: var(--radius-md);
		overflow: hidden;
		background: #111;
	}

	.media-img {
		width: 100%;
		height: 100%;
		object-fit: contain;
		transition: transform 0.25s cubic-bezier(0.25, 0.46, 0.45, 0.94);
		display: block;
		user-select: none;
		-webkit-user-drag: none;
	}

	.media-img.gesturing { transition: none; }
	.media-img.zoomed { cursor: grab; }

	.tools {
		position: absolute;
		top: calc(5rem + env(safe-area-inset-top, 0px));
		right: var(--space-2);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		z-index: 11;
	}
	.tool {
		min-width: var(--btn-tap);
		min-height: var(--btn-tap);
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: var(--radius-full);
		background: rgba(0, 0, 0, 0.45);
		color: white;
		font-weight: 600;
	}
	@media (hover: none) { .help-btn { display: none; } }

	.help {
		position: absolute;
		top: calc(5rem + env(safe-area-inset-top, 0px));
		right: calc(var(--space-2) + var(--btn-tap) + var(--space-2));
		max-width: calc(100% - var(--btn-tap) - 2rem);
		max-height: 70%;
		overflow: auto;
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-md);
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-sm);
		z-index: 30;
	}
	.help dl { display: grid; grid-template-columns: auto 1fr; gap: var(--space-2) var(--space-3); margin: 0; font-size: var(--fs-base); }
	.help dd { margin: 0; display: flex; flex-wrap: wrap; gap: 0 var(--space-2); }
	.help dd span { color: var(--muted); line-height: var(--lh-kh); }
	.help kbd { font-family: inherit; font-weight: 700; white-space: nowrap; }
	.help .tool { background: var(--raised); color: var(--text); flex-shrink: 0; }

	.heart {
		position: absolute;
		z-index: 15;
		font-size: 6rem;
		line-height: 1;
		pointer-events: none;
		transform: translate(-50%, -50%);
		animation: heart-pop 0.85s ease-out both;
	}
	@keyframes heart-pop {
		0% { transform: translate(-50%, -50%) scale(0.3); opacity: 0; }
		25% { transform: translate(-50%, -50%) scale(1.15); opacity: 1; }
		45% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
		100% { transform: translate(-50%, -80%) scale(1.1); opacity: 0; }
	}

	.media-video {
		max-width: 100%;
		max-height: 100%;
	}

	.media-loading {
		font-size: 3rem;
		animation: pulse 1.2s ease-in-out infinite;
	}

	@keyframes pulse {
		0%, 100% { opacity: 0.5; }
		50% { opacity: 1; }
	}

	/* Nav arrows */
	.nav-arrow {
		position: absolute;
		top: 50%;
		transform: translateY(-50%);
		font-size: var(--fs-3xl);
		color: rgba(255, 255, 255, 0.7);
		padding: var(--space-2) var(--space-3);
		min-width: var(--btn-tap);
		min-height: var(--btn-tap);
		display: flex;
		align-items: center;
		justify-content: center;
		background: rgba(0, 0, 0, 0.3);
		border-radius: var(--radius-sm);
		z-index: 10;
		transition: background 0.15s;
	}

	.nav-arrow:hover {
		background: rgba(0, 0, 0, 0.6);
	}

	.nav-prev { left: var(--space-2); }
	.nav-next { right: var(--space-2); }

	.nav-arrow.cross-day {
		opacity: 0.5;
		border: 1px solid rgba(232, 164, 184, 0.4);
	}

	/* Bottom bar */
	.bottom-bar {
		position: absolute;
		bottom: 0;
		left: 0;
		right: 0;
		padding: var(--space-4) var(--space-3);
		padding-bottom: calc(var(--space-4) + env(safe-area-inset-bottom, 0px));
		background: linear-gradient(to top, rgba(0, 0, 0, 0.7), transparent);
		z-index: 10;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-2);
	}

	.reactions-row {
		display: flex;
		gap: var(--space-2);
	}

	.reaction-btn {
		font-size: var(--fs-2xl);
		width: var(--btn-tap);
		height: var(--btn-tap);
		border-radius: var(--radius-full);
		background: rgba(255, 255, 255, 0.1);
		display: flex;
		align-items: center;
		justify-content: center;
		transition: transform 0.15s, background 0.15s;
	}

	.reaction-btn.active {
		background: var(--accent);
		transform: scale(1.2);
	}

	.index-indicator {
		font-size: var(--fs-sm);
		color: rgba(255, 255, 255, 0.5);
	}

	/* Toast */
	.toast {
		position: absolute;
		bottom: calc(6.25rem + env(safe-area-inset-bottom, 0px));
		left: 50%;
		transform: translateX(-50%);
		background: color-mix(in srgb, var(--accent) 90%, transparent);
		color: var(--on-accent);
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius-2xl);
		font-size: var(--fs-base);
		font-weight: 600;
		white-space: nowrap;
		z-index: 20;
	}
</style>

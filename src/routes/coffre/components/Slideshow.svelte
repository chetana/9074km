<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { X, Play, Pause, ChevronLeft, ChevronRight, Music, RotateCcw } from 'lucide-svelte';
	import { ogImageUrl } from '$lib/api';
	import { T } from '$lib/events-i18n';
	import { focusTrap } from '$lib/overlay';
	import { createMusic } from '$lib/slideshow-music';
	import { createSlideClock, isVideoPath, slideDuration, stepSlide, FADE_MS, SLIDE_MS, VIDEO_TAIL_MS } from '$lib/slideshow';

	interface Props {
		paths: string[]; // déjà dans l'ordre de lecture
		title: string;
		titleLang: string;
		date: string;
		dateLang: string;
		onGetUrl: (path: string) => Promise<string>;
		onClose: () => void;
		imageUrl?: (path: string, width: number) => string; // version JPEG du serveur (fond flou, repli HEIC)
		startIndex?: number;
		startPaused?: boolean;
	}
	let { paths, title, titleLang, date, dateLang, onGetUrl, onClose, imageUrl = ogImageUrl, startIndex = 0, startPaused = false }: Props = $props();

	interface Layer { key: number; path: string; url: string; video: boolean; zoomOut: boolean; duration: number }

	let index = $state(0);
	let paused = $state(false);
	let ended = $state(false);
	let layers = $state<Layer[]>([]);
	let captionVisible = $state(true);
	let musicOn = $state(false);

	const music = createMusic();
	const clock = createSlideClock(() => go(1));
	const ready = new Map<string, Promise<string>>(); // média préchargé → URL affichable
	let token = 0;
	let layerKey = 0;
	let fadeTimer: ReturnType<typeof setTimeout> | undefined;
	let captionTimer: ReturnType<typeof setTimeout> | undefined;
	let videoWatchdog: ReturnType<typeof setTimeout> | undefined;
	let root = $state<HTMLElement>();

	async function decode(url: string) {
		const img = new Image();
		img.src = url;
		await img.decode();
		return url;
	}

	function prepare(path: string): Promise<string> {
		let p = ready.get(path);
		if (!p) {
			p = onGetUrl(path).then((url) =>
				// Format illisible par le navigateur (HEIC) : repli sur la version JPEG du serveur.
				isVideoPath(path) ? url : decode(url).catch(() => decode(imageUrl(path, 1600)))
			);
			p.catch(() => ready.delete(path));
			ready.set(path, p);
		}
		return p;
	}

	async function show(i: number) {
		const mine = ++token;
		index = i;
		clock.stop();
		clearTimeout(videoWatchdog);
		const path = paths[i];
		const current = prepare(path);
		for (const next of paths.slice(i + 1, i + 3)) prepare(next).catch(() => {});
		const keep = new Set(paths.slice(Math.max(0, i - 1), i + 3));
		for (const k of ready.keys()) if (!keep.has(k)) ready.delete(k);

		let url: string;
		try {
			url = await current;
		} catch {
			if (mine === token) clock.start(VIDEO_TAIL_MS); // média illisible : on passe au suivant
			return;
		}
		if (mine !== token) return;
		const video = isVideoPath(path);
		root?.querySelectorAll('video').forEach((v) => v.pause());
		layers = [...layers.slice(-1), { key: ++layerKey, path, url, video, zoomOut: i % 2 === 1, duration: SLIDE_MS }];
		clearTimeout(fadeTimer);
		fadeTimer = setTimeout(() => (layers = layers.slice(-1)), FADE_MS + 50);
		// Vidéo : l'horloge part à la fin de la lecture ; le garde-fou couvre une vidéo qui ne démarre jamais.
		if (video) videoWatchdog = setTimeout(() => { if (!paused) clock.start(0); }, 8000);
		else clock.start(slideDuration(path));
	}

	function go(delta: 1 | -1) {
		if (ended) {
			if (delta === -1) { ended = false; void show(index); }
			return;
		}
		const next = stepSlide(index, delta, paths.length);
		if (next.ended) {
			ended = true;
			token++;
			clock.stop();
			clearTimeout(videoWatchdog);
			root?.querySelectorAll('video').forEach((v) => v.pause());
		} else void show(next.index);
	}

	function restart() {
		ended = false;
		setPaused(false);
		layers = [];
		revealCaption();
		root?.focus();
		void show(0);
	}

	function setPaused(v: boolean) {
		paused = v;
		if (v) clock.pause();
		else clock.resume();
		root?.querySelectorAll<HTMLVideoElement>('.layer:last-of-type video').forEach((el) => {
			if (v) el.pause();
			else if (!el.ended) void el.play().catch(() => {});
		});
		revealCaption();
	}

	function revealCaption() {
		captionVisible = true;
		clearTimeout(captionTimer);
		captionTimer = setTimeout(() => (captionVisible = false), 4000);
	}

	/** Lecture de la vidéo d'une diapo : muette, et l'avance attend la vraie fin. */
	function playVideo(el: HTMLVideoElement, layer: Layer) {
		el.muted = true;
		const live = () => layer.key === layerKey;
		const onMeta = () => { layer.duration = slideDuration(layer.path, el.duration); };
		const onPlaying = () => { if (live()) clearTimeout(videoWatchdog); };
		const onEnded = () => { if (live()) clock.start(VIDEO_TAIL_MS); };
		const onError = () => { if (live()) { clearTimeout(videoWatchdog); clock.start(VIDEO_TAIL_MS); } };
		el.addEventListener('loadedmetadata', onMeta);
		el.addEventListener('playing', onPlaying);
		el.addEventListener('ended', onEnded);
		el.addEventListener('error', onError);
		if (!paused) void el.play().catch(() => { if (live()) { clearTimeout(videoWatchdog); clock.start(SLIDE_MS); } });
		else clearTimeout(videoWatchdog);
		return {
			destroy() {
				el.removeEventListener('loadedmetadata', onMeta);
				el.removeEventListener('playing', onPlaying);
				el.removeEventListener('ended', onEnded);
				el.removeEventListener('error', onError);
				el.pause();
			}
		};
	}

	function toggleMusic() {
		if (musicOn) { music.stop(); musicOn = false; }
		else musicOn = music.start();
	}

	// Gestes : souris = clic pour pause ; tactile = double-tap pour pause, tap simple = réafficher le titre ; glisser = changer.
	let down: { x: number; y: number } | null = null;
	let lastTap = 0;
	function onPointerDown(e: PointerEvent) {
		down = { x: e.clientX, y: e.clientY };
	}
	function onPointerUp(e: PointerEvent) {
		if (!down) return;
		const dx = e.clientX - down.x;
		const dy = e.clientY - down.y;
		down = null;
		if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return go(dx < 0 ? 1 : -1);
		if (Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
		if (e.pointerType === 'mouse') return setPaused(!paused);
		if (e.timeStamp - lastTap < 300) { lastTap = 0; setPaused(!paused); }
		else { lastTap = e.timeStamp; revealCaption(); }
	}

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') return onClose();
		if (e.key === 'ArrowRight') go(1);
		else if (e.key === 'ArrowLeft') go(-1);
		// Sur un bouton focalisé, Espace déclenche déjà son clic.
		else if (e.key === ' ' && !ended && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); setPaused(!paused); }
	}

	// L'écran du téléphone ne doit pas se verrouiller en plein souvenir.
	let wakeLock: WakeLockSentinel | null = null;
	let gone = false;
	async function keepAwake() {
		try {
			const lock = await navigator.wakeLock?.request('screen');
			if (gone) void lock?.release();
			else wakeLock = lock ?? null;
		} catch { /* refusé (batterie faible) : sans conséquence */ }
	}
	function onVisibility() {
		if (document.visibilityState === 'hidden') { if (!ended) setPaused(true); }
		else void keepAwake();
	}

	onMount(() => {
		window.addEventListener('keydown', onKey);
		document.addEventListener('visibilitychange', onVisibility);
		document.body.classList.add('slideshow-open'); // fige le ciel animé derrière
		document.body.style.overflow = 'hidden';
		void keepAwake();
		revealCaption();
		if (startPaused) setPaused(true);
		void show(startIndex);
	});

	onDestroy(() => {
		gone = true;
		token++;
		clock.stop();
		music.stop();
		clearTimeout(fadeTimer);
		clearTimeout(captionTimer);
		clearTimeout(videoWatchdog);
		window.removeEventListener('keydown', onKey);
		document.removeEventListener('visibilitychange', onVisibility);
		document.body.classList.remove('slideshow-open');
		document.body.style.overflow = '';
		void wakeLock?.release().catch(() => {});
	});

	const shownDuration = $derived(layers.at(-1)?.duration ?? SLIDE_MS);
</script>

<div
	class="slideshow"
	class:paused
	role="dialog"
	aria-modal="true"
	aria-label="{T.slideshow.fr} · {T.slideshow.kh}"
	tabindex="-1"
	data-index={index}
	data-paused={paused}
	bind:this={root}
	use:focusTrap
>
	<div class="stage" onpointerdown={onPointerDown} onpointerup={onPointerUp} onpointercancel={() => (down = null)} role="presentation">
		{#each layers as layer (layer.key)}
			<div class="layer" data-path={layer.path}>
				{#if !layer.video}
					<img class="backdrop" src={imageUrl(layer.path, 300)} alt="" draggable="false" />
					<img class="media photo" class:zoom-out={layer.zoomOut} src={layer.url} alt="{title} {index + 1}" draggable="false" />
				{:else}
					<!-- svelte-ignore a11y_media_has_caption -->
					<video class="media" src={layer.url} muted playsinline preload="auto" use:playVideo={layer}></video>
				{/if}
			</div>
		{/each}
	</div>

	<div class="caption" class:faded={!captionVisible || ended}>
		<p class="title" lang={titleLang}>{title}</p>
		<p class="date" lang={dateLang}>{date}</p>
	</div>

	<button class="btn close" onclick={onClose} aria-label="{T.slideQuit.fr} · {T.slideQuit.kh}"><X size={22} /></button>
	<button class="btn music" class:on={musicOn} onclick={toggleMusic} aria-pressed={musicOn} aria-label="{T.slideMusic.fr} · {T.slideMusic.kh}"><Music size={20} /></button>

	{#if ended}
		<div class="end">
			<p class="end-title">{T.slideEnd.fr}</p>
			<p class="end-kh" lang="km">{T.slideEnd.kh}</p>
			<button class="end-btn primary" onclick={restart}><RotateCcw size={20} aria-hidden="true" /> {T.slideReplay.fr} · <span lang="km">{T.slideReplay.kh}</span></button>
			<button class="end-btn" onclick={onClose}>{T.closeAction.fr} · <span lang="km">{T.closeAction.kh}</span></button>
		</div>
	{:else}
		<div class="controls">
			<button class="btn" onclick={() => go(-1)} disabled={index === 0} aria-label="{T.slidePrev.fr} · {T.slidePrev.kh}"><ChevronLeft size={22} /></button>
			<button class="btn" onclick={() => setPaused(!paused)} aria-label={paused ? `${T.slidePlay.fr} · ${T.slidePlay.kh}` : `${T.slidePause.fr} · ${T.slidePause.kh}`}>
				{#if paused}<Play size={20} fill="currentColor" />{:else}<Pause size={20} fill="currentColor" />{/if}
			</button>
			<button class="btn" onclick={() => go(1)} aria-label="{T.slideNext.fr} · {T.slideNext.kh}"><ChevronRight size={22} /></button>
			<span class="counter" aria-live="off">{index + 1} / {paths.length}</span>
		</div>
	{/if}

	<div class="progress" aria-hidden="true">
		{#key `${layers.at(-1)?.key}-${ended}`}
			<span style:--from={ended ? 1 : index / paths.length} style:--to={ended ? 1 : (index + 1) / paths.length} style:animation-duration="{shownDuration}ms"></span>
		{/key}
	</div>
</div>

<style>
	:global(body.slideshow-open .sky), :global(body.slideshow-open .sky *) { animation-play-state: paused !important; }
	.slideshow { position: fixed; inset: 0; z-index: 250; background: #000; color: #fff; overflow: hidden; outline: none; }
	.stage { position: absolute; inset: 0; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
	.layer { position: absolute; inset: 0; overflow: hidden; background: #000; animation: fade-in 600ms ease both; }
	.backdrop { position: absolute; inset: -40px; width: calc(100% + 80px); height: calc(100% + 80px); object-fit: cover; filter: blur(30px) brightness(0.45); }
	/* object-fit contain et zoom ≤ 1 : la photo reste toujours entière, en portrait comme en paysage. */
	.media { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
	.photo { animation: ken-in 4.4s linear both; }
	.photo.zoom-out { animation-name: ken-out; }
	.paused .photo, .paused .progress span { animation-play-state: paused; }
	@keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }
	@keyframes ken-in { from { transform: scale(0.94); } to { transform: scale(1); } }
	@keyframes ken-out { from { transform: scale(1); } to { transform: scale(0.94); } }

	.caption { position: absolute; left: 0; right: 0; top: 0; padding: calc(var(--space-3) + env(safe-area-inset-top, 0px)) 4.25rem var(--space-8); text-align: center; background: linear-gradient(to bottom, rgba(0, 0, 0, 0.55), transparent); pointer-events: none; transition: opacity 0.8s; }
	.caption.faded { opacity: 0; }
	.title { font-family: var(--font-display); font-size: var(--fs-xl); font-weight: 600; line-height: 1.3; }
	.title:lang(km), .date:lang(km) { line-height: var(--lh-kh); }
	.date { font-size: var(--fs-md); color: rgba(255, 255, 255, 0.8); }

	.btn { min-width: var(--btn-tap); min-height: var(--btn-tap); display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-full); background: rgba(0, 0, 0, 0.4); color: #fff; }
	.btn:disabled { opacity: 0.35; }
	.close, .music { position: absolute; top: calc(var(--space-3) + env(safe-area-inset-top, 0px)); }
	.close { left: calc(var(--space-3) + env(safe-area-inset-left, 0px)); }
	.music { right: calc(var(--space-3) + env(safe-area-inset-right, 0px)); }
	.music.on { background: var(--accent); color: var(--on-accent); }
	.controls { position: absolute; left: 0; right: 0; bottom: calc(var(--space-4) + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; justify-content: center; gap: var(--space-3); pointer-events: none; }
	.controls .btn { pointer-events: auto; }
	.counter { position: absolute; right: calc(var(--space-3) + env(safe-area-inset-right, 0px)); font-size: var(--fs-sm); color: rgba(255, 255, 255, 0.85); text-shadow: 0 1px 3px #000; }

	.progress { position: absolute; left: 0; right: 0; bottom: env(safe-area-inset-bottom, 0px); height: 3px; background: rgba(255, 255, 255, 0.18); }
	.progress span { display: block; height: 100%; background: var(--accent); transform-origin: left; animation: progress linear both; }
	@keyframes progress { from { transform: scaleX(var(--from)); } to { transform: scaleX(var(--to)); } }

	.end { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-3); background: color-mix(in srgb, var(--bg) 94%, transparent); color: var(--text); text-align: center; padding: var(--space-8); animation: fade-in 600ms ease both; }
	.end-title { font-family: var(--font-display); font-size: var(--fs-3xl); font-weight: 600; }
	.end-kh { font-size: var(--fs-2xl); line-height: var(--lh-kh); margin-bottom: var(--space-4); }
	.end-btn { min-height: 3rem; min-width: 14rem; display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); padding: 0 var(--space-6); border-radius: var(--radius-full); background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); font-size: var(--fs-lg); }
	.end-btn span { font-size: var(--fs-lg); }
	.end-btn.primary { background: linear-gradient(150deg, var(--accent), var(--accent-warm)); color: var(--on-accent); font-weight: 600; }
	/* La croix reste au-dessus de l'écran de fin. */
	.close, .music { z-index: 2; }

	@media (prefers-reduced-motion: reduce) {
		.photo { animation: none; }
	}
</style>

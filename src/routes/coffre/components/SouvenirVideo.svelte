<script lang="ts">
	import { onMount, onDestroy, tick, untrack } from 'svelte';
	import { X, Check, Download, RotateCcw, Clapperboard, Play } from 'lucide-svelte';
	import { ogImageUrl } from '$lib/api';
	import { S } from '$lib/share-i18n';
	import { focusTrap, pushOverlayEntry } from '$lib/overlay';
	import { createMusic } from '$lib/slideshow-music';
	import * as V from '$lib/souvenir';

	interface Props {
		photos: string[];
		cover: string | null;
		title?: { fr: string; kh: string };
		onClose: () => void;
		onSlideshow?: () => void;
	}
	let { photos: all, cover, title, onClose, onSlideshow }: Props = $props();

	const photos = untrack(() => V.photosOnly(all).sort());
	const min = V.minSelection(photos.length);
	const supported = typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function'
		&& V.pickMime((m) => MediaRecorder.isTypeSupported(m), false) !== null;

	let step = $state<'setup' | 'loading' | 'rendering' | 'done' | 'failed'>('setup');
	let chosen = $state(new Set(untrack(() => V.preselect(photos, cover))));
	let seconds = $state<number>(20);
	let titleFr = $state(untrack(() => title?.fr ?? ''));
	let titleKh = $state(untrack(() => (title?.kh !== title?.fr ? title?.kh ?? '' : '')));
	let withMusic = $state(false);
	let progress = $state(0);
	let result = $state<{ url: string; name: string } | null>(null);
	let canvas = $state<HTMLCanvasElement>();
	let cancelRun: (() => void) | null = null;
	let run = 0;

	const canMake = $derived(chosen.size >= min && chosen.size <= V.MAX_PHOTOS);

	function toggle(p: string) {
		const next = new Set(chosen);
		if (next.has(p)) next.delete(p);
		else if (next.size < V.MAX_PHOTOS) next.add(p);
		chosen = next;
	}

	interface Slide { img: ImageBitmap; back: HTMLCanvasElement }

	async function loadSlide(path: string): Promise<Slide> {
		// Même origine (route du serveur) : le canvas n'est jamais « teinté », donc enregistrable.
		const res = await fetch(ogImageUrl(path, 1600));
		if (!res.ok) throw new Error('image');
		const img = await createImageBitmap(await res.blob());
		// Fond flou portable (ctx.filter n'existe pas partout) : mini-image ré-agrandie.
		const back = document.createElement('canvas');
		back.width = 40;
		back.height = 23;
		const k = Math.max(back.width / img.width, back.height / img.height);
		back.getContext('2d')!.drawImage(img, (back.width - img.width * k) / 2, (back.height - img.height * k) / 2, img.width * k, img.height * k);
		return { img, back };
	}

	function drawSlide(c: CanvasRenderingContext2D, s: Slide, progress: number, zoomOut: boolean) {
		c.drawImage(s.back, 0, 0, V.WIDTH, V.HEIGHT);
		c.fillStyle = 'rgba(40, 20, 30, 0.35)';
		c.fillRect(0, 0, V.WIDTH, V.HEIGHT);
		// Une photo en paysage remplit le cadre ; un portrait reste entier sur le fond flou.
		const landscape = s.img.width / s.img.height > 1.25;
		const fit = landscape ? Math.max : Math.min;
		const k = fit(V.WIDTH / s.img.width, V.HEIGHT / s.img.height) * (1 + 0.08 * (zoomOut ? 1 - progress : progress));
		c.drawImage(s.img, (V.WIDTH - s.img.width * k) / 2, (V.HEIGHT - s.img.height * k) / 2, s.img.width * k, s.img.height * k);
	}

	function drawTitle(c: CanvasRenderingContext2D, t: number, hold: number) {
		const alpha = Math.min(1, Math.max(0, (hold - t) / 0.5));
		if (!alpha || (!titleFr && !titleKh)) return;
		c.save();
		c.globalAlpha = alpha;
		c.fillStyle = 'rgba(255, 247, 242, 0.88)';
		c.fillRect(0, V.HEIGHT - 190, V.WIDTH, 150);
		c.fillStyle = '#4a2a3a';
		c.textAlign = 'center';
		c.textBaseline = 'middle';
		const both = titleFr && titleKh;
		if (titleFr) {
			c.font = '600 52px Fredoka, Inter, sans-serif';
			c.fillText(titleFr, V.WIDTH / 2, V.HEIGHT - (both ? 145 : 115), V.WIDTH - 80);
		}
		if (titleKh) {
			c.font = '38px "Noto Sans Khmer", sans-serif';
			c.fillText(titleKh, V.WIDTH / 2, V.HEIGHT - (both ? 80 : 115), V.WIDTH - 80);
		}
		c.restore();
	}

	function reset() {
		run++;
		cancelRun?.();
		cancelRun = null;
		if (result) URL.revokeObjectURL(result.url);
		result = null;
		progress = 0;
		step = 'setup';
	}

	async function make() {
		const mine = ++run;
		// Audio créé dans le geste utilisateur (exigence iOS).
		let audio: MediaStream | null = null;
		const music = createMusic(undefined, (ctx, master) => {
			const dest = ctx.createMediaStreamDestination();
			master.connect(dest);
			audio = dest.stream;
		});
		const sound = withMusic && music.start();
		const stops: (() => void)[] = [music.stop];
		cancelRun = () => stops.splice(0).forEach((f) => f());
		step = 'loading';
		progress = 0;
		try {
			const paths = photos.filter((p) => chosen.has(p));
			const slides: Slide[] = [];
			stops.push(() => slides.forEach((s) => s.img.close()));
			for (const p of paths) {
				const s = await loadSlide(p);
				if (mine !== run) return s.img.close();
				slides.push(s);
				progress = slides.length / paths.length;
			}
			await Promise.all([
				document.fonts.load('600 52px Fredoka', titleFr || 'a'),
				document.fonts.load('38px "Noto Sans Khmer"', titleKh || 'ក')
			]).catch(() => {});
			step = 'rendering';
			progress = 0;
			await tick();
			if (mine !== run || !canvas) return;
			const c = canvas.getContext('2d', { alpha: false })!;
			const total = seconds;
			const draw = (t: number) => {
				const f = V.frameAt(t, slides.length, total);
				drawSlide(c, slides[f.index], f.progress, f.index % 2 === 1);
				if (f.next !== null) {
					c.globalAlpha = f.alpha;
					drawSlide(c, slides[f.next], f.nextProgress, f.next % 2 === 1);
					c.globalAlpha = 1;
				}
				drawTitle(c, t, Math.min(3.5, total / 3));
			};
			draw(0);
			const stream = canvas.captureStream(V.FPS);
			if (sound && audio) for (const track of (audio as MediaStream).getAudioTracks()) stream.addTrack(track);
			const mime = V.pickMime((m) => MediaRecorder.isTypeSupported(m), stream.getAudioTracks().length > 0);
			if (!mime) throw new Error('format');
			const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000 });
			const chunks: Blob[] = [];
			recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
			const stopped = new Promise<void>((resolve, reject) => {
				recorder.onstop = () => resolve();
				recorder.onerror = () => reject(new Error('recorder'));
			});
			let raf = 0;
			let elapsed = 0;
			let last: number | null = null;
			const loop = (now: number) => {
				if (last !== null) elapsed += Math.min(0.1, (now - last) / 1000);
				last = now;
				draw(Math.min(elapsed, total));
				progress = Math.min(1, elapsed / total);
				if (elapsed >= total) return recorder.stop();
				raf = requestAnimationFrame(loop);
			};
			// Onglet caché : les images ne sont plus dessinées, on met l'enregistrement en pause.
			const visibility = () => {
				if (recorder.state === 'inactive') return;
				if (document.hidden) { cancelAnimationFrame(raf); recorder.pause(); }
				else { last = null; recorder.resume(); raf = requestAnimationFrame(loop); }
			};
			document.addEventListener('visibilitychange', visibility);
			stops.push(() => {
				cancelAnimationFrame(raf);
				document.removeEventListener('visibilitychange', visibility);
				if (recorder.state !== 'inactive') recorder.stop();
				stream.getTracks().forEach((t) => t.stop());
			});
			recorder.start(1000);
			raf = requestAnimationFrame(loop);
			await stopped;
			if (mine !== run) return;
			const blob = new Blob(chunks, { type: mime.split(';')[0] });
			if (!blob.size) throw new Error('empty');
			result = { url: URL.createObjectURL(blob), name: `souvenir-${paths[0].split('/').slice(0, 3).join('-')}.${V.extensionFor(mime)}` };
			cancelRun?.();
			step = 'done';
		} catch (e) {
			if (mine !== run) return;
			console.warn('[souvenir]', (e as Error)?.message);
			cancelRun?.();
			step = 'failed';
		}
	}

	let overlay: ReturnType<typeof pushOverlayEntry> | null = null;
	const close = () => (overlay ? overlay.close() : onClose());
	function slideshow() {
		close();
		// Laisse « retour » consommer l'entrée d'historique avant d'en ouvrir une autre.
		setTimeout(() => onSlideshow?.(), 150);
	}
	const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
	onMount(() => {
		overlay = pushOverlayEntry(() => { overlay = null; onClose(); });
		window.addEventListener('keydown', onKey);
	});
	onDestroy(() => {
		reset();
		overlay?.dispose();
		window.removeEventListener('keydown', onKey);
	});
</script>

<div class="souvenir" role="dialog" aria-modal="true" aria-label="{S.videoTitle.fr} · {S.videoTitle.kh}" tabindex="-1" data-step={step} use:focusTrap>
	<header>
		<h2>{S.videoTitle.fr} <span class="kh" lang="km">{S.videoTitle.kh}</span></h2>
		<button class="close" onclick={close} aria-label="{S.cancel.fr} · {S.cancel.kh}"><X size={22} /></button>
	</header>

	<div class="content">
		{#if !supported || !photos.length || step === 'failed'}
			{@const why = !supported ? S.unsupported : !photos.length ? S.noPhotos : S.videoFailed}
			<div class="state" role="alert">
				<p>{why.fr}</p><p class="kh" lang="km">{why.kh}</p>
				{#if step === 'failed'}<button class="btn" onclick={reset}><RotateCcw size={18} /> {S.redo.fr} · <span lang="km">{S.redo.kh}</span></button>{/if}
				<button class="btn primary" onclick={slideshow}><Play size={18} /> {S.toSlideshow.fr} · <span lang="km">{S.toSlideshow.kh}</span></button>
			</div>
		{:else if step === 'setup'}
			<p class="count" aria-live="polite">
				{S.pickPhotos.fr.replace('{n}', String(chosen.size)).replace('{min}', String(min)).replace('{max}', String(V.MAX_PHOTOS))}
			</p>
			<ul class="grid">
				{#each photos as p, i (p)}
					<li>
						<button class="pick" aria-pressed={chosen.has(p)} aria-label="Photo {i + 1}" onclick={() => toggle(p)}>
							<img src={ogImageUrl(p, 200)} alt="" loading="lazy" />
							{#if chosen.has(p)}<span class="tick"><Check size={16} /></span>{/if}
						</button>
					</li>
				{/each}
			</ul>
			<label class="field">
				<span>{S.titleField.fr} · <span lang="km">{S.titleField.kh}</span></span>
				<input bind:value={titleFr} maxlength="60" />
				<input bind:value={titleKh} maxlength="60" lang="km" aria-label="{S.titleField.fr} (ខ្មែរ)" />
			</label>
			<div class="row" role="group" aria-label="{S.duration.fr} · {S.duration.kh}">
				{#each V.DURATIONS as d (d)}
					<button class="btn" aria-pressed={seconds === d} onclick={() => (seconds = d)}>{d} s</button>
				{/each}
			</div>
			<button class="btn" aria-pressed={withMusic} onclick={() => (withMusic = !withMusic)}>{S.music.fr} · <span lang="km">{S.music.kh}</span></button>
			<button class="btn primary" disabled={!canMake} onclick={make}><Clapperboard size={18} /> {S.make.fr} · <span lang="km">{S.make.kh}</span></button>
		{:else if step === 'loading' || step === 'rendering'}
			{@const label = step === 'loading' ? S.loadingPhotos : S.rendering}
			<div class="state">
				<p role="status">{label.fr} · <span lang="km">{label.kh}</span></p>
				<canvas bind:this={canvas} width={V.WIDTH} height={V.HEIGHT} class:hidden={step === 'loading'}></canvas>
				<progress max="1" value={progress} aria-label="{label.fr} · {label.kh}"></progress>
				<p class="hint">{S.keepOpen.fr}<br /><span lang="km">{S.keepOpen.kh}</span></p>
				<button class="btn" onclick={reset}>{S.stop.fr} · <span lang="km">{S.stop.kh}</span></button>
			</div>
		{:else if result}
			<div class="state">
				<!-- svelte-ignore a11y_media_has_caption -->
				<video src={result.url} controls playsinline></video>
				<a class="btn primary" href={result.url} download={result.name}><Download size={18} /> {S.download.fr} · <span lang="km">{S.download.kh}</span></a>
				<button class="btn" onclick={reset}><RotateCcw size={18} /> {S.redo.fr} · <span lang="km">{S.redo.kh}</span></button>
			</div>
		{/if}
	</div>
</div>

<style>
	.souvenir { position: fixed; inset: 0; z-index: 210; background: var(--bg); color: var(--text); display: flex; flex-direction: column; outline: none; }
	header { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: calc(var(--space-3) + env(safe-area-inset-top, 0px)) var(--space-4) var(--space-2); }
	h2 { font-family: var(--font-display); font-size: var(--fs-xl); display: flex; flex-direction: column; line-height: 1.3; }
	.kh { font-size: var(--fs-lg); line-height: var(--lh-kh); }
	.close { min-width: var(--btn-tap); min-height: var(--btn-tap); display: grid; place-items: center; border-radius: var(--radius-full); background: var(--surface); box-shadow: var(--shadow-sm); }
	.content { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: var(--space-3); width: 100%; max-width: 42rem; margin: 0 auto; padding: var(--space-2) var(--space-3) calc(var(--space-8) + env(safe-area-inset-bottom, 0px)); }
	.content > * { flex-shrink: 0; }
	.count, .hint { text-align: center; font-size: var(--fs-md); color: var(--text-secondary); line-height: var(--lh-kh); }
	.grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-1); list-style: none; padding: 0; max-height: 40dvh; overflow-y: auto; }
	.pick { position: relative; display: block; width: 100%; aspect-ratio: 1; border-radius: var(--radius-sm); overflow: hidden; border: 3px solid transparent; background: var(--raised); }
	.pick[aria-pressed='true'] { border-color: var(--accent-deep); }
	.pick[aria-pressed='false'] img { opacity: 0.45; }
	.pick img { width: 100%; height: 100%; object-fit: cover; display: block; }
	.tick { position: absolute; top: 3px; right: 3px; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--accent-deep); color: #fff; }
	.field { display: flex; flex-direction: column; gap: var(--space-2); font-size: var(--fs-md); }
	.field input { min-height: var(--btn-tap); padding: 0 var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface); color: var(--text); font-size: 16px; }
	.row { display: flex; gap: var(--space-2); }
	.row .btn { flex: 1; }
	.btn { min-height: 3rem; display: inline-flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: var(--space-2); padding: 0 var(--space-4); border-radius: var(--radius-full); background: var(--surface); border: 1px solid var(--border); color: var(--text); font-size: var(--fs-md); }
	.btn span { font-size: var(--fs-base); line-height: var(--lh-kh); }
	.btn[aria-pressed='true'] { background: var(--raised); border-color: var(--accent-deep); font-weight: 600; }
	.btn.primary { background: linear-gradient(150deg, var(--accent), var(--accent-warm)); color: var(--on-accent); border-color: transparent; font-weight: 600; }
	.btn:disabled { opacity: 0.45; }
	button:focus-visible, a:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
	.state { display: flex; flex-direction: column; align-items: stretch; gap: var(--space-3); text-align: center; }
	canvas, video { width: 100%; aspect-ratio: 16 / 9; border-radius: var(--radius-md); background: #000; }
	canvas.hidden { display: none; }
	progress { width: 100%; height: 10px; accent-color: var(--accent-deep); }
</style>

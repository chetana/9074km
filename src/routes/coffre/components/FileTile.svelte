<script lang="ts">
	import { Check } from 'lucide-svelte';
	import { ogImageUrl } from '$lib/api';
	import { generateVideoThumbnail } from '$lib/thumbnailer';

	interface Props {
		name: string;
		signedUrl: string | null;
		uploader: string | null;
		reactions: string[];
		selected: boolean;
		selectionMode: boolean;
		thumbWidth: number;
		eventTag?: { emoji: string | null; label: string; lang: string } | null;
		onTap: () => void;
		onLongPress: () => void;
	}

	let { name, signedUrl, uploader, reactions, selected, selectionMode, thumbWidth, eventTag = null, onTap, onLongPress }: Props =
		$props();

	const isVideo = $derived(
		/\.(mp4|mov|webm|avi|mkv)$/i.test(name)
	);

	// Video thumbnail
	let videoThumb = $state<string | null>(null);
	$effect(() => {
		if (isVideo && signedUrl && !videoThumb) {
			generateVideoThumbnail(signedUrl).then((blob) => {
				if (blob) videoThumb = URL.createObjectURL(blob);
			});
		}
	});

	// Appui long (~450 ms) → sélection.
	let pressTimer: ReturnType<typeof setTimeout> | null = null;

	// Au relâchement, le navigateur envoie un « click » à ce qui se trouve SOUS LE DOIGT : la vignette (qui se
	// décocherait) ou la barre d'actions apparue entre-temps. On l'avale ; un nouvel appui désarme.
	function swallowReleaseClick() {
		const off = () => {
			window.removeEventListener('click', swallow, true);
			window.removeEventListener('pointerdown', off, true);
		};
		const swallow = (e: MouseEvent) => {
			if (e.detail === 0) return; // clavier / lecteur d'écran
			e.preventDefault();
			e.stopPropagation();
			off();
		};
		window.addEventListener('click', swallow, true);
		window.addEventListener('pointerdown', off, true);
	}
	let pressStartX = 0;
	let pressStartY = 0;

	function onPointerDown(e: PointerEvent) {
		if (e.button > 0) return;
		pressStartX = e.clientX;
		pressStartY = e.clientY;
		pressTimer = setTimeout(() => {
			pressTimer = null;
			swallowReleaseClick();
			onLongPress();
		}, 450);
	}

	function onPointerMove(e: PointerEvent) {
		if (pressTimer) {
			const dx = Math.abs(e.clientX - pressStartX);
			const dy = Math.abs(e.clientY - pressStartY);
			if (dx > 10 || dy > 10) {
				clearTimeout(pressTimer);
				pressTimer = null;
			}
		}
	}

	function onPointerUp() {
		if (pressTimer) {
			clearTimeout(pressTimer);
			pressTimer = null;
		}
	}

	function handleTap() {
		if (selectionMode) {
			onLongPress(); // toggle selection
		} else {
			onTap();
		}
	}

	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		if (!e.repeat) handleTap();
	}

	const label = $derived(`${isVideo ? 'Vidéo · វីដេអូ' : 'Photo · រូបថត'} ${name.split('/').pop()}`);

	// Image src: use og-image proxy for images, videoThumb for videos
	const imgSrc = $derived(isVideo ? videoThumb : ogImageUrl(name, thumbWidth));

	// Show up to 3 reaction emojis
	const reactionDisplay = $derived(reactions.slice(0, 3));
</script>

<div class="tile-wrap">
<div
	class="tile"
	class:selected
	class:has-badge={!!uploader || reactionDisplay.length > 0}
	role={selectionMode ? 'checkbox' : 'button'}
	aria-checked={selectionMode ? selected : undefined}
	aria-label={label}
	data-media={name}
	tabindex="0"
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerUp}
	onclick={handleTap}
	onkeydown={onKey}
	oncontextmenu={(e) => { if (selectionMode || pressTimer) e.preventDefault(); }}
>
	<!-- Media -->
	{#if imgSrc}
		<img src={imgSrc} alt={name} loading="lazy" />
	{:else}
		<div class="placeholder">
			{#if isVideo}🎥{:else}🖼{/if}
		</div>
	{/if}

	<!-- Video play overlay -->
	{#if isVideo}
		<div class="play-overlay">▶</div>
	{/if}

	<!-- Selection checkbox -->
	{#if selectionMode}
		<div class="checkbox" class:checked={selected} aria-hidden="true">
			{#if selected}<Check size={16} strokeWidth={3.5} />{/if}
		</div>
	{/if}

	<!-- Pastille d'évènement -->
	{#if eventTag}
		<div class="event-tag" title={eventTag.label}>{#if eventTag.emoji}<span aria-hidden="true">{eventTag.emoji}</span>{/if}<span class="event-tag-txt" lang={eventTag.lang}>{eventTag.label}</span></div>
	{/if}

	<!-- Uploader badge -->
	{#if uploader}
		<div class="uploader-badge">{uploader}</div>
	{/if}

	<!-- Reactions badge -->
	{#if reactionDisplay.length > 0}
		<div class="reactions-badge">{reactionDisplay.join('')}</div>
	{/if}
</div>
{#if !selectionMode}
	<!-- Souris / clavier : case discrète au survol ou au focus (au doigt, c'est l'appui long). -->
	<button type="button" class="pick" onclick={onLongPress} aria-label="Sélectionner · ជ្រើសរើស {name.split('/').pop()}">
		<span><Check size={16} strokeWidth={3} aria-hidden="true" /></span>
	</button>
{/if}
</div>

<style>
	.tile-wrap {
		position: relative;
		width: 100%;
		height: 100%;
	}

	.pick {
		display: none;
		position: absolute;
		top: 0;
		right: 0;
		width: 2.75rem;
		height: 2.75rem;
		place-items: center;
		opacity: 0;
		z-index: 2;
	}
	.pick span {
		display: grid;
		place-items: center;
		width: 1.5rem;
		height: 1.5rem;
		border-radius: 50%;
		border: 2px solid white;
		background: color-mix(in srgb, var(--text) 45%, transparent);
		color: white;
	}
	@media (hover: hover) and (pointer: fine) {
		.pick { display: grid; }
		.tile-wrap:hover .pick, .tile-wrap:focus-within .pick { opacity: 1; }
	}

	.tile:focus-visible, .pick:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: -3px;
	}

	.tile {
		position: relative;
		width: 100%;
		height: 100%;
		background: var(--surface);
		border-radius: var(--radius-sm);
		overflow: hidden;
		cursor: pointer;
		border: 2px solid transparent;
		transition: border-color 0.15s, transform 0.15s;
		-webkit-touch-callout: none;
		-webkit-user-select: none;
		user-select: none;
	}

	/* Gradient de lisibilité (bas de la vignette) — seulement quand un badge est posé dessus,
	   pas un aplat permanent sur chaque photo (plan de modernisation P6, 22/09/2026). */
	.tile.has-badge::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(to top, color-mix(in srgb, var(--text) 40%, transparent) 0%, transparent 50%);
		pointer-events: none;
		border-radius: inherit;
	}

	.tile:hover {
		transform: scale(1.02);
		border-color: var(--accent);
	}

	.tile.selected {
		border-color: var(--accent-deep);
	}
	/* Voile léger d'accent sur la sélection */
	.tile.selected::before {
		content: '';
		position: absolute;
		inset: 0;
		background: color-mix(in srgb, var(--accent) 30%, transparent);
		pointer-events: none;
		z-index: 1;
	}

	.tile img {
		-webkit-touch-callout: none;
		-webkit-user-drag: none;
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.placeholder {
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 2rem;
		color: var(--muted);
	}

	.play-overlay {
		position: absolute;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		width: 2.25rem;
		height: 2.25rem;
		background: color-mix(in srgb, var(--text) 55%, transparent);
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: var(--fs-md);
		color: white;
		pointer-events: none;
	}

	.checkbox {
		position: absolute;
		top: var(--space-1);
		right: var(--space-1);
		width: 1.375rem;
		height: 1.375rem;
		border-radius: 50%;
		border: 2px solid white;
		background: color-mix(in srgb, var(--text) 45%, transparent);
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: var(--fs-sm);
		color: white;
		z-index: 2;
	}

	.checkbox.checked {
		background: var(--accent-deep);
		border-color: white;
		animation: pop 0.18s ease-out;
	}

	@keyframes pop {
		from { transform: scale(0.6); }
		60% { transform: scale(1.18); }
		to { transform: scale(1); }
	}
	@media (prefers-reduced-motion: reduce) {
		.checkbox.checked { animation: none; }
	}

	.uploader-badge {
		position: absolute;
		bottom: var(--space-1);
		left: var(--space-1);
		font-size: var(--fs-xs);
		background: var(--text);
		color: #fff;
		padding: 2px 7px;
		border-radius: var(--radius-full);
		max-width: 60%;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		z-index: 1;
	}

	.event-tag {
		position: absolute;
		top: var(--space-1);
		left: var(--space-1);
		display: flex;
		align-items: center;
		gap: 3px;
		max-width: calc(100% - 2.2rem);
		padding: 1px 7px;
		border-radius: var(--radius-full);
		background: color-mix(in srgb, var(--bg) 90%, transparent);
		color: var(--text);
		font-size: var(--fs-base);
		z-index: 1;
	}
	.event-tag-txt {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.reactions-badge {
		position: absolute;
		bottom: var(--space-1);
		right: var(--space-1);
		font-size: 0.9rem;
		background: color-mix(in srgb, var(--text) 55%, transparent);
		padding: 2px 6px;
		border-radius: var(--radius-full);
		letter-spacing: 1px;
		z-index: 1;
	}
</style>

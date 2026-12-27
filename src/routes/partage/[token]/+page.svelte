<script lang="ts">
	// Aucun import statique partagé avec le coffre : la page reste autonome et ne redécoupe pas son bundle.
	let { data } = $props();

	let Viewer = $state<typeof import('./PublicSlideshow.svelte').default | null>(null);

	const base = $derived(`/partage/${data.token}/m`);
	const src = (id: string, w: number) => `${base}/${id}?w=${w}`;
	const ids = $derived(data.media.map((m) => m.id)); // ordre chronologique du serveur
	const videos = $derived(data.media.filter((m) => m.video).length);
	const range = $derived(data.range);
	const hero = $derived.by(() => {
		const photos = data.media.filter((m) => !m.video).map((m) => m.id);
		const rest = photos.filter((id) => id !== data.cover);
		const step = Math.max(1, Math.floor(rest.length / 4));
		return [...(data.cover ? [data.cover] : []), ...rest.filter((_, i) => i % step === 0)].slice(0, 5);
	});

	let show = $state<{ index: number; paused: boolean } | null>(null);
	async function open(index: number, paused = false) {
		Viewer ??= (await import('./PublicSlideshow.svelte')).default;
		show ??= { index, paused };
	}
	// Vidéo : URL S3 signée obtenue par la redirection du serveur ; photo : JPEG servi par le serveur.
	const getUrl = async (id: string) => (data.media.find((m) => m.id === id)?.video ? `${base}/${id}` : src(id, 1600));
</script>

<svelte:head>
	<title>{data.event.names.fr} · Chet &amp; Lys</title>
	<meta name="robots" content="noindex, nofollow" />
	<meta name="referrer" content="no-referrer" />
</svelte:head>

<div class="share">
	<header>
		{#if data.event.emoji}<p class="emoji" aria-hidden="true">{data.event.emoji}</p>{/if}
		<h1>{data.event.names.fr}</h1>
		{#if data.event.names.kh !== data.event.names.fr}<p class="title2" lang="km">{data.event.names.kh}</p>{/if}
		<p class="meta">{range.fr}{#if data.event.place} · <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg> {data.event.place}{/if}</p>
		<p class="meta kh" lang="km">{range.kh}</p>
		<p class="count">
			<span>{data.media.length - videos} photo(s){#if videos} · {videos} vidéo(s){/if}</span>
			<span class="kh" lang="km">{data.media.length - videos} រូបភាព{#if videos} · {videos} វីដេអូ{/if}</span>
		</p>
	</header>

	{#if data.summary}
		<section class="summary" aria-label="En un coup d’œil · មើលយ៉ាងឆាប់រហ័ស">
			<h2><span aria-hidden="true">✨</span> En un coup d’œil · <span class="kh" lang="km">មើលយ៉ាងឆាប់រហ័ស</span></h2>
			<p>{data.summary.fr}</p>
			<p class="kh" lang="km">{data.summary.kh}</p>
		</section>
	{/if}

	{#if hero.length}
		<div class="hero" role="group" aria-label="Photos à la une · រូបភាពលេចធ្លោ">
			{#each hero as id (id)}
				<button onclick={() => open(ids.indexOf(id), true)} aria-label="Ouvrir · បើក">
					<img src={src(id, 1600)} alt="" />
				</button>
			{/each}
		</div>
	{/if}

	{#if data.media.length}
		<button class="play" onclick={() => open(0)}>
			<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg> <span>Diaporama</span> <span class="kh" lang="km">បញ្ចាំងស្លាយ</span>
		</button>
		<ul class="grid">
			{#each data.media as m, i (m.id)}
				<li>
					<button onclick={() => open(i, !m.video)} aria-label="Ouvrir {i + 1} · បើក">
						{#if m.video}
							<video src="{base}/{m.id}#t=0.1" preload="metadata" muted playsinline></video>
							<span class="badge"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg></span>
						{:else}
							<img src={src(m.id, 480)} alt="" loading="lazy" />
						{/if}
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">Aucune photo pour le moment · <span lang="km">មិនទាន់មានរូបភាពទេ</span></p>
	{/if}

	<footer>Chet &amp; Lys · <span lang="km">ការចងចាំរួម</span></footer>
</div>

{#if show && Viewer}
	<Viewer
		paths={ids}
		title={data.event.names.fr}
		titleLang="fr"
		date={range.fr}
		dateLang="fr"
		onGetUrl={getUrl}
		onClose={() => (show = null)}
		imageUrl={src}
		startIndex={show.index}
		startPaused={show.paused}
	/>
{/if}

<style>
	.share { position: relative; z-index: 1; height: 100%; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: calc(var(--space-4) + env(safe-area-inset-top, 0px)) var(--space-3) calc(var(--space-8) + env(safe-area-inset-bottom, 0px)); }
	.share > * { max-width: 60rem; margin-left: auto; margin-right: auto; }
	header { text-align: center; background: color-mix(in srgb, var(--surface) 92%, transparent); border-radius: var(--radius-xl); padding: var(--space-4); box-shadow: var(--shadow-sm); }
	.summary { margin-top: var(--space-3); padding: var(--space-3) var(--space-4); background: color-mix(in srgb, var(--surface) 92%, transparent); border-radius: var(--radius-xl); box-shadow: var(--shadow-sm); }
	.summary h2 { font-family: var(--font-display); font-size: var(--fs-lg); }
	.summary p { font-size: var(--fs-md); margin-top: var(--space-1); }
	.summary .kh { font-size: var(--fs-base); line-height: var(--lh-kh); }
	.emoji { font-size: 2rem; line-height: 1; }
	h1 { font-family: var(--font-display); font-size: var(--fs-3xl); line-height: 1.25; }
	.title2 { font-size: var(--fs-xl); line-height: var(--lh-kh); color: var(--text-secondary); }
	.meta { font-size: var(--fs-md); color: var(--text-secondary); }
	.meta :global(svg) { vertical-align: -2px; }
	.count { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 4px; font-size: var(--fs-md); color: var(--text-secondary); }
	.meta.kh, .count .kh { font-size: var(--fs-base); line-height: var(--lh-kh); }
	.count { column-gap: var(--space-3); }
	.hero { display: flex; gap: var(--space-2); overflow-x: auto; scroll-snap-type: x mandatory; margin-top: var(--space-3); scrollbar-width: none; }
	.hero button { flex: 0 0 85%; scroll-snap-align: center; aspect-ratio: 4 / 3; border-radius: var(--radius-xl); overflow: hidden; background: var(--raised); }
	@media (min-width: 700px) { .hero button { flex-basis: 48%; } }
	img, video { width: 100%; height: 100%; object-fit: cover; display: block; }
	.play { display: flex; align-items: center; justify-content: center; gap: var(--space-2); min-height: 3rem; width: max-content; margin-top: var(--space-3); margin-bottom: var(--space-3); padding: 0 var(--space-6); border-radius: var(--radius-full); background: linear-gradient(150deg, var(--accent), var(--accent-warm)); color: var(--on-accent); font-weight: 600; font-size: var(--fs-lg); box-shadow: var(--shadow-accent); }
	.play .kh { font-size: var(--fs-lg); line-height: var(--lh-kh); }
	.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-1); list-style: none; padding: 0; }
	@media (min-width: 700px) { .grid { grid-template-columns: repeat(5, 1fr); } }
	.grid button { position: relative; display: block; width: 100%; aspect-ratio: 1; border-radius: var(--radius-sm); overflow: hidden; background: var(--raised); }
	.badge { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; filter: drop-shadow(0 1px 4px #0008); }
	button:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
	.empty, footer { text-align: center; color: var(--text-secondary); padding: var(--space-6); font-size: var(--fs-md); }
</style>

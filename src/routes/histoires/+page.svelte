<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import { userStore as user } from '$lib/auth';
	import {
		STORIES, getStory, sceneById, endingScenes, parseStoryText, plainStoryText,
		loadStoryProgress, saveStoryProgress, beginStory, moveToScene,
		type Story, type StoryTextSegment, type StoryProgressMap,
	} from '$lib/stories';
	import { createSpeechPlayer, type SynthLike, type UtteranceLike } from '$lib/tts';
	import { createBrowserLocalTts } from '$lib/tts-local';
	import StoryArt from '$lib/StoryArt.svelte';
	import FunSwitcher from '$lib/FunSwitcher.svelte';
	import {
		ArrowLeft, ChevronRight, RotateCcw, Sparkles, Volume2, Square, X, List, BookOpen,
	} from 'lucide-svelte';

	function isChet(name: string): boolean {
		const n = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
		return n === 'chet' || n === 'chetana';
	}
	const firstName = $derived($user?.name.split(' ')[0] ?? '');
	const userLang = $derived<'fr' | 'kh'>(isChet(firstName) ? 'fr' : 'kh');
	function t(fr: string, kh: string) { return userLang === 'kh' ? kh : fr; }

	let rootEl = $state<HTMLElement | null>(null);
	let progress = $state<StoryProgressMap>({});
	let mounted = $state(false);
	let storyId = $state<string | null>(null);
	let sceneId = $state<string | null>(null);
	let selectedTerm = $state<{ text: string; key: string; kh: string } | null>(null);

	const activeStory = $derived(storyId ? getStory(storyId) ?? null : null);
	const scene = $derived(activeStory && sceneId ? sceneById(activeStory, sceneId) ?? null : null);
	const segments = $derived.by((): StoryTextSegment[] => {
		if (!scene || !activeStory) return [];
		return parseStoryText(scene.text, activeStory.glossary);
	});
	const entry = $derived(activeStory ? progress[activeStory.id] : undefined);
	const endings = $derived(activeStory ? endingScenes(activeStory) : []);
	const endingsFound = $derived(activeStory && entry ? endings.filter((e) => entry.endings.includes(e.id)).length : 0);

	onMount(() => {
		progress = loadStoryProgress(window.localStorage);
		mounted = true;
	});

	function persist(map: StoryProgressMap) {
		progress = map;
		saveStoryProgress(typeof window !== 'undefined' ? window.localStorage : null, map);
	}

	function scrollTop() {
		void tick().then(() => rootEl?.scrollTo({ top: 0, behavior: 'auto' }));
	}

	function openStory(id: string) {
		const story = getStory(id);
		if (!story) return;
		stopSpeech();
		const begun = beginStory(progress, story);
		persist(begun.map);
		storyId = id;
		sceneId = begun.sceneId;
		selectedTerm = null;
		scrollTop();
	}

	function choose(to: string) {
		if (!activeStory) return;
		stopSpeech();
		const next = moveToScene(progress, activeStory, to);
		persist(next);
		sceneId = to;
		selectedTerm = null;
		scrollTop();
	}

	function restart() {
		if (!activeStory) return;
		stopSpeech();
		const begun = beginStory(progress, activeStory);
		persist(begun.map);
		sceneId = begun.sceneId;
		selectedTerm = null;
		scrollTop();
	}

	function backToList() {
		stopSpeech();
		storyId = null;
		sceneId = null;
		selectedTerm = null;
		scrollTop();
	}

	function toggleTerm(seg: StoryTextSegment) {
		if (!seg.key) return;
		if (selectedTerm?.key === seg.key) {
			selectedTerm = null;
			return;
		}
		selectedTerm = { text: seg.text, key: seg.key, kh: seg.kh ?? '' };
	}

	function statusFor(s: Story): { text: string; tone: 'doing' | 'done' } | null {
		if (!mounted) return null;
		const e = progress[s.id];
		if (!e) return null;
		const allEndings = endingScenes(s);
		const found = allEndings.filter((x) => e.endings.includes(x.id)).length;
		if (e.finished) {
			return {
				tone: 'done',
				text: t(
					`Terminée · ${found} fin${found > 1 ? 's' : ''} sur ${allEndings.length}`,
					`បានបញ្ចប់ · ${found} ចុងបញ្ចប់ក្នុងចំណោម ${allEndings.length}`
				),
			};
		}
		return {
			tone: 'doing',
			text: t(`En cours · scène ${e.path.length}`, `កំពុងលេង · ឈុតទី ${e.path.length}`),
		};
	}

	function foundCount(s: Story): number {
		if (!mounted) return 0;
		const e = progress[s.id];
		if (!e) return 0;
		return endingScenes(s).filter((x) => e.endings.includes(x.id)).length;
	}

	// Voix française : voix système du téléphone, repli Piper local sur desktop.
	let speaking = $state(false);
	let speakingText = $state('');
	let speechPlayer: ReturnType<typeof createSpeechPlayer> | null = null;
	function getSpeechPlayer() {
		if (speechPlayer) return speechPlayer;
		const synth = typeof window !== 'undefined' && 'speechSynthesis' in window
			? window.speechSynthesis as unknown as SynthLike
			: undefined;
		speechPlayer = createSpeechPlayer(synth, (txt) => new SpeechSynthesisUtterance(txt) as unknown as UtteranceLike, {
			local: createBrowserLocalTts(),
			onState: ({ status }) => {
				speaking = status === 'speaking';
				if (status !== 'speaking') speakingText = '';
			},
		});
		return speechPlayer;
	}
	function speakScene() {
		if (!scene) return;
		const text = plainStoryText(scene.text);
		if (!text) return;
		const player = getSpeechPlayer();
		if (speaking && speakingText === text) {
			player.cancel();
			speaking = false;
			speakingText = '';
			return;
		}
		speakingText = text;
		void player.speak(text, 'fr');
	}
	function stopSpeech() {
		speechPlayer?.cancel();
		speaking = false;
		speakingText = '';
	}
	onDestroy(() => { speechPlayer?.cancel(); });
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') selectedTerm = null; }} />

<svelte:head>
	<title>Chet & Lys · Histoires</title>
</svelte:head>

<div class="fn-root" lang={userLang === 'kh' ? 'km' : 'fr'} bind:this={rootEl}>
	<div class="fn-wrap">
		<FunSwitcher active="histoires" lang={userLang} />

		{#if !activeStory || !scene}
			<header class="fn-header">
				<span class="fn-kicker">{t('Histoires à choix', 'រឿងជ្រើសរើស')}</span>
				<h1 class="fn-title">{t('À lire, à choisir, à relire', 'អាន ជ្រើសរើស អានម្តងទៀត')}</h1>
				<p class="fn-sub">
					{t(
						'Deux petites histoires en France. Chaque choix change la suite, et il y a plusieurs fins à découvrir.',
						'រឿងខ្លីពីរនៅបារាំង។ ជម្រើសនីមួយៗប្តូរដំណើររឿង ហើយមានចុងបញ្ចប់ច្រើនដែលអ្នកអាចរកឃើញ។'
					)}
				</p>
			</header>

			<div class="story-list">
				{#each STORIES as s (s.id)}
					{@const status = statusFor(s)}
					{@const found = foundCount(s)}
					<button class="story-card" onclick={() => openStory(s.id)}>
						<span class="story-art-frame" aria-hidden="true">
							<StoryArt art={s.scenes[0].art} />
						</span>
						<span class="story-body">
							<span class="story-title-row">
								<span class="story-title" lang="fr">{s.title}</span>
								<span class="sc-level">{s.level}</span>
							</span>
							<span class="story-kh" lang="km">{s.titleKh}</span>
							<span class="story-sub" lang="fr">{s.subtitle}</span>
							<span class="story-meta">
								{#if status}
									<span class="story-status {status.tone}">{status.text}</span>
								{:else}
									<span class="story-status">{t('Nouvelle histoire', 'រឿងថ្មី')}</span>
								{/if}
								{#if found > 0}
									<span class="story-fins">{found} {t('fin', 'ចុងបញ្ចប់')}{found > 1 ? 's' : ''}</span>
								{/if}
							</span>
						</span>
						<span class="sc-go" aria-hidden="true"><ChevronRight size={20} /></span>
					</button>
				{/each}
			</div>

			<p class="fn-foot">
				{t(
					'Tape sur un mot souligné pour voir sa traduction en khmer. La progression reste sur cet appareil.',
					'ចុចលើពាក្យដែលមានបន្ទាត់ក្រោម ដើម្បីមើលការបកប្រែជាភាសាខ្មែរ។ វឌ្ឍនភាពត្រូវបានរក្សាទុកនៅលើឧបករណ៍នេះ។'
				)}
			</p>
		{:else}
			<!-- ── Lecture ── -->
			<header class="reader-head">
				<button class="fn-back" onclick={backToList}>
					<ArrowLeft size={16} /> {t('Toutes les histoires', 'រឿងទាំងអស់')}
				</button>
				<div class="reader-title-row">
					<span class="reader-icon" aria-hidden="true"><BookOpen size={18} strokeWidth={2} /></span>
					<div class="reader-title-txt">
						<h1 class="reader-title" lang="fr">{activeStory.title}</h1>
						<span class="reader-kh" lang="km">{activeStory.titleKh}</span>
					</div>
					<span class="sc-level">{activeStory.level}</span>
				</div>
				<div class="reader-meta">
					<span class="scene-count">
						{#if scene.endingLabel}
							{t('Fin', 'ចុងបញ្ចប់')}
						{:else}
							{t('Scène', 'ឈុត')} {entry?.path.length ?? 1}
						{/if}
					</span>
					<div class="scene-path" aria-hidden="true">
						{#each entry?.path ?? [scene.id] as _id, i (i)}
							<span class="path-dot" class:last={i === (entry?.path.length ?? 1) - 1}></span>
						{/each}
					</div>
				</div>
			</header>

			<article class="scene-card">
				<div class="art-frame">
					<StoryArt art={scene.art} />
				</div>
				<div class="scene-body">
					<div class="scene-text-row">
						<p class="scene-text" lang="fr">
							{#each segments as seg, i (i)}
								{#if seg.kind === 'term'}
									<button
										class="gloss-term"
										class:open={selectedTerm?.key === seg.key}
										type="button"
										aria-expanded={selectedTerm?.key === seg.key}
										aria-controls="gloss-pop"
										onclick={() => toggleTerm(seg)}
									>{seg.text}</button>
								{:else}{seg.text}{/if}
							{/each}
						</p>
						<button
							class="voice-btn"
							type="button"
							onclick={speakScene}
							aria-label={speaking
								? t('Arrêter la lecture', 'បញ្ឈប់ការអាន')
								: t('Écouter la scène en français', 'ស្តាប់ឈុតនេះជាភាសាបារាំង')}
							aria-pressed={speaking}
						>
							{#if speaking}
								<Square size={15} fill="currentColor" />
							{:else}
								<Volume2 size={17} />
							{/if}
						</button>
					</div>

					{#if selectedTerm}
						<div id="gloss-pop" class="gloss-pop" aria-live="polite">
							<div class="gloss-pop-txt">
								<span class="gloss-fr" lang="fr">{selectedTerm.text}</span>
								<span class="gloss-kh" lang="km">{selectedTerm.kh}</span>
							</div>
							<button
								class="gloss-close"
								type="button"
								onclick={() => (selectedTerm = null)}
								aria-label={t('Fermer la traduction', 'បិទការបកប្រែ')}
							>
								<X size={16} />
							</button>
						</div>
					{/if}
				</div>
			</article>

			{#if scene.endingLabel}
				<div class="ending">
					<span class="ending-badge"><Sparkles size={16} aria-hidden="true" /> {t('Fin', 'ចុងបញ្ចប់')} · {scene.endingLabel}</span>
					<p class="ending-count">
						{#if endingsFound >= endings.length}
							{t(
								`Toutes les fins : ${endingsFound} fins découvertes sur ${endings.length} !`,
								`ចុងបញ្ចប់ទាំងអស់៖ បានរកឃើញ ${endingsFound} ក្នុងចំណោម ${endings.length}។`
							)}
						{:else}
							{t(
								`${endingsFound} fin${endingsFound > 1 ? 's' : ''} découverte${endingsFound > 1 ? 's' : ''} sur ${endings.length}.`,
								`បានរកឃើញ ${endingsFound} ចុងបញ្ចប់ក្នុងចំណោម ${endings.length}។`
							)}
						{/if}
					</p>
				</div>
				<div class="res-actions">
					<button class="btn-primary" type="button" onclick={restart}>
						<RotateCcw size={18} /> {t('Recommencer cette histoire', 'ចាប់ផ្តើមរឿងនេះឡើងវិញ')}
					</button>
					<button class="btn-ghost" type="button" onclick={backToList}>
						<List size={17} /> {t('Choisir une autre histoire', 'ជ្រើសរើសរឿងផ្សេង')}
					</button>
				</div>
			{:else}
				<div class="choices" role="group" aria-label={t('Que fait Lys ?', 'តើ Lys ធ្វើអ្វី?')}>
					{#each scene.choices ?? [] as ch, i (ch.id)}
						<button class="choice" type="button" onclick={() => choose(ch.to)}>
							<span class="choice-letter" aria-hidden="true">{String.fromCharCode(65 + i)}</span>
							<span class="choice-text" lang="fr">{ch.label}</span>
							<span class="choice-go" aria-hidden="true"><ChevronRight size={18} /></span>
						</button>
					{/each}
				</div>
			{/if}
		{/if}
	</div>
</div>

<style>
	.fn-root {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overflow-x: hidden;
		background: transparent;
		position: relative;
		-webkit-overflow-scrolling: touch;
	}

	.fn-wrap {
		width: 100%;
		max-width: 38rem;
		margin: 0 auto;
		padding: max(env(safe-area-inset-top), 0.75rem) 1rem 1.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.fn-header {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.25rem 0.15rem 0.1rem;
	}

	.fn-kicker {
		font-size: 0.8125rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--accent-text);
	}

	.fn-title {
		font-family: var(--font-display);
		font-size: 1.5rem;
		font-weight: 600;
		line-height: 1.15;
		color: var(--text);
	}

	.fn-sub {
		font-size: 0.85rem;
		line-height: 1.6;
		color: var(--text-secondary);
	}

	.fn-foot {
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--muted);
		padding: 0.25rem 0.15rem 0;
	}

	/* ── Liste des histoires ── */
	.story-list {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.story-card {
		display: flex;
		align-items: stretch;
		gap: 0.7rem;
		width: 100%;
		text-align: left;
		padding: 0;
		border-radius: var(--radius-pebble);
		overflow: hidden;
		background: var(--surface);
		border: 1px solid var(--border-soft);
		box-shadow: var(--shadow-sm);
		transition: transform 0.14s ease, box-shadow 0.18s ease;
	}

	.story-card:active { transform: scale(0.985); }

	.story-art-frame {
		flex-shrink: 0;
		width: 7.2rem;
		align-self: stretch;
		min-height: 6.4rem;
		display: block;
		overflow: hidden;
		background: var(--surface-2);
	}

	.story-art-frame :global(svg) {
		width: 100%;
		height: 100%;
	}

	.story-body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		padding: 0.7rem 0.4rem 0.7rem 0;
	}

	.story-title-row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}

	.story-title {
		font-family: var(--font-display);
		font-size: 0.98rem;
		font-weight: 600;
		line-height: 1.2;
		color: var(--text);
		overflow-wrap: anywhere;
	}

	.sc-level {
		flex-shrink: 0;
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		padding: 0.1rem 0.4rem;
		border-radius: 999px;
		background: var(--raised);
		color: var(--text);
	}

	.story-kh {
		font-size: var(--fs-base);
		line-height: var(--lh-kh);
		color: var(--text-secondary);
	}

	.story-sub {
		font-size: 0.82rem;
		line-height: 1.35;
		color: var(--text-secondary);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.story-meta {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin-top: 0.2rem;
	}

	.story-status {
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--muted);
	}

	.story-status.doing { color: var(--accent-text); }
	.story-status.done { color: #2F6B52; }

	.story-fins {
		font-size: 0.72rem;
		font-weight: 700;
		padding: 0.1rem 0.4rem;
		border-radius: 999px;
		background: var(--mint);
		color: var(--mint-text);
	}

	.sc-go {
		flex-shrink: 0;
		align-self: center;
		padding-right: 0.5rem;
		color: var(--accent-text);
		display: inline-flex;
	}

	/* ── Lecture ── */
	.reader-head {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}

	.fn-back {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		align-self: flex-start;
		min-height: 36px;
		padding: 0.3rem 0.55rem 0.3rem 0.2rem;
		font-size: 0.8125rem;
		line-height: 1.6;
		font-weight: 600;
		color: var(--text-secondary);
		border-radius: 999px;
	}

	.reader-title-row {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}

	.reader-icon {
		flex-shrink: 0;
		width: 2.1rem;
		height: 2.1rem;
		border-radius: 0.7rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: var(--lavender);
		color: var(--lavender-text);
	}

	.reader-title-txt {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.05rem;
	}

	.reader-title {
		font-family: var(--font-display);
		font-size: 1.2rem;
		font-weight: 600;
		line-height: 1.15;
		color: var(--text);
	}

	.reader-kh {
		font-size: var(--fs-base);
		line-height: var(--lh-kh);
		color: var(--text-secondary);
	}

	.reader-meta {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}

	.scene-count {
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--text-secondary);
		white-space: nowrap;
	}

	.scene-path {
		flex: 1;
		display: flex;
		gap: 0.25rem;
	}

	.path-dot {
		width: 1.3rem;
		height: 6px;
		border-radius: 999px;
		background: var(--gold);
	}

	.path-dot.last { background: var(--accent-warm); }

	.scene-card {
		border-radius: var(--radius-pebble);
		overflow: hidden;
		background: var(--surface);
		border: 1px solid var(--border-soft);
		box-shadow: var(--shadow-md);
		display: flex;
		flex-direction: column;
	}

	.art-frame {
		width: 100%;
		aspect-ratio: 16 / 9;
		background: var(--surface-2);
		overflow: hidden;
	}

	.art-frame :global(svg) {
		width: 100%;
		height: 100%;
	}

	.scene-body {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding: 0.9rem 0.9rem 1rem;
	}

	.scene-text-row {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
	}

	.scene-text {
		flex: 1;
		min-width: 0;
		font-size: 1rem;
		line-height: 1.6;
		color: var(--text);
		overflow-wrap: anywhere;
	}

	.gloss-term {
		display: inline;
		padding: 0.05em 0.18em;
		margin: 0 -0.05em;
		border-radius: 0.4em;
		font: inherit;
		color: var(--text);
		background: color-mix(in srgb, var(--lavender) 55%, transparent);
		border-bottom: 2px dotted var(--lavender-deep);
		text-decoration: none;
		line-height: inherit;
		cursor: pointer;
		transition: background 0.15s ease;
	}

	.gloss-term.open {
		background: color-mix(in srgb, var(--lavender-deep) 40%, transparent);
	}

	.voice-btn {
		flex-shrink: 0;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: var(--surface-2);
		border: 1px solid var(--border-soft);
		color: var(--accent-text);
		transition: transform 0.12s ease, background 0.16s ease;
	}

	.voice-btn:active { transform: scale(0.93); }
	.voice-btn[aria-pressed='true'] { background: var(--accent-glow); }

	.gloss-pop {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.55rem 0.65rem;
		border-radius: 1rem;
		background: color-mix(in srgb, var(--lavender) 42%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--lavender-deep) 45%, transparent);
		box-shadow: var(--shadow-sm);
	}

	.gloss-pop-txt {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.05rem;
	}

	.gloss-fr {
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--text);
	}

	.gloss-kh {
		font-size: 1.02rem;
		line-height: var(--lh-kh);
		color: var(--text);
		font-weight: 500;
	}

	.gloss-close {
		flex-shrink: 0;
		width: 36px;
		height: 36px;
		border-radius: 50%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: var(--surface);
		border: 1px solid var(--border-soft);
		color: var(--text-secondary);
	}

	.choices {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.choice {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		text-align: left;
		padding: 0.7rem 0.75rem;
		min-height: 48px;
		border-radius: 1rem;
		background: var(--surface);
		border: 1px solid var(--border-soft);
		box-shadow: var(--shadow-sm);
		color: var(--text);
		transition: transform 0.12s ease, border-color 0.16s ease;
	}

	.choice:active { transform: scale(0.985); }
	.choice:hover { border-color: color-mix(in srgb, var(--accent) 45%, transparent); }

	.choice-letter {
		flex-shrink: 0;
		width: 1.5rem;
		height: 1.5rem;
		border-radius: 50%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-display);
		font-size: 0.74rem;
		font-weight: 600;
		background: var(--raised);
		color: var(--text-secondary);
	}

	.choice-text {
		flex: 1;
		min-width: 0;
		font-size: 0.9rem;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}

	.choice-go {
		flex-shrink: 0;
		color: var(--muted-glyph);
		display: inline-flex;
	}

	.ending {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.3rem;
		padding: 0.2rem 0;
		text-align: center;
	}

	.ending-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.35rem 0.75rem;
		border-radius: 999px;
		background: linear-gradient(150deg, var(--gold), var(--accent));
		color: var(--on-accent);
		font-family: var(--font-display);
		font-size: 0.82rem;
		font-weight: 600;
		line-height: 1.5;
		box-shadow: var(--shadow-sm);
	}

	.ending-count {
		font-size: 0.8125rem;
		color: var(--text-secondary);
		line-height: 1.6;
	}

	.res-actions {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.btn-primary {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		width: 100%;
		min-height: 48px;
		padding: 0.75rem 1rem;
		border-radius: 1rem;
		background: linear-gradient(150deg, var(--accent), var(--accent-warm));
		color: var(--on-accent);
		font-family: var(--font-display);
		font-size: 0.95rem;
		font-weight: 600;
		line-height: 1.5;
		box-shadow: var(--shadow-accent);
		transition: transform 0.12s ease;
	}

	.btn-primary:active { transform: scale(0.98); }

	.btn-ghost {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		width: 100%;
		min-height: 46px;
		padding: 0.65rem 1rem;
		border-radius: 1rem;
		background: var(--surface);
		border: 1px solid var(--border-soft);
		color: var(--text);
		font-size: 0.85rem;
		font-weight: 600;
		line-height: 1.5;
		box-shadow: var(--shadow-sm);
	}

	:global(:where(.fn-root) button:focus-visible),
	:global(:where(.fn-root) a:focus-visible) {
		outline: 3px solid var(--accent-deep);
		outline-offset: 2px;
	}

	@media (min-width: 700px) {
		.fn-wrap { padding-top: 1.25rem; }
		.fn-title { font-size: 1.75rem; }
		.story-art-frame { width: 10.5rem; }
	}

	@media (max-width: 360px) {
		.story-art-frame { width: 5.2rem; }
	}

	@media (prefers-reduced-motion: reduce) {
		.fn-root *,
		.fn-root *::before,
		.fn-root *::after {
			transition: none !important;
			animation: none !important;
		}
	}
</style>

<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { userStore as user } from '$lib/auth';
	import {
		SCENARIOS, getScenario, scoreScenario, encouragementFor, feedbackTitle,
		type ScenarioChoice,
	} from '$lib/scenarios';
	import { createSpeechPlayer, type SynthLike, type UtteranceLike } from '$lib/tts';
	import { createBrowserLocalTts } from '$lib/tts-local';
	import {
		Croissant, Pill, Stethoscope, Users, TrainFront, Volume2, Square,
		RotateCcw, ChevronRight, ArrowLeft, Check, Sparkles, Star, Heart,
	} from 'lucide-svelte';
	import FunSwitcher from '$lib/FunSwitcher.svelte';

	const ICONS = {
		croissant: Croissant,
		pill: Pill,
		stethoscope: Stethoscope,
		users: Users,
		train: TrainFront,
	};

	function isChet(name: string): boolean {
		const n = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
		return n === 'chet' || n === 'chetana';
	}
	const firstName = $derived($user?.name.split(' ')[0] ?? '');
	const userLang = $derived<'fr' | 'kh'>(isChet(firstName) ? 'fr' : 'kh');
	function t(fr: string, kh: string) { return userLang === 'kh' ? kh : fr; }

	let rootEl = $state<HTMLElement | null>(null);
	let selectedId = $state<string | null>(null);
	let stepIdx = $state(0);
	let picks = $state<(ScenarioChoice | null)[]>([]);
	let finished = $state(false);

	const selected = $derived(selectedId ? getScenario(selectedId) ?? null : null);
	const step = $derived(selected ? selected.steps[stepIdx] ?? null : null);
	const currentPick = $derived(step ? picks[stepIdx] ?? null : null);
	const totalSteps = $derived(selected?.steps.length ?? 0);
	const result = $derived.by(() => {
		if (!selected || !finished) return null;
		return scoreScenario(selected, picks.map((p) => p?.quality));
	});

	const fmtNum = (n: number) => Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');

	function scrollTop() {
		void tick().then(() => rootEl?.scrollTo({ top: 0, behavior: 'auto' }));
	}

	function startScenario(id: string) {
		const s = getScenario(id);
		if (!s) return;
		stopSpeech();
		selectedId = id;
		stepIdx = 0;
		finished = false;
		picks = s.steps.map(() => null);
		scrollTop();
	}

	function pickChoice(ch: ScenarioChoice) {
		if (!step || currentPick) return;
		picks = picks.map((p, i) => (i === stepIdx ? ch : p));
		stopSpeech();
	}

	function nextStep() {
		if (!selected || !currentPick) return;
		stopSpeech();
		if (stepIdx < selected.steps.length - 1) {
			stepIdx++;
		} else {
			finished = true;
		}
		scrollTop();
	}

	function backToList() {
		stopSpeech();
		selectedId = null;
		finished = false;
		stepIdx = 0;
		picks = [];
		scrollTop();
	}

	// Voix : voix système du téléphone d'abord (Android), repli Piper local (fr) sur desktop.
	let speaking = $state(false);
	let speechPlayer: ReturnType<typeof createSpeechPlayer> | null = null;
	let speakingText = $state('');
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
	function speakText(text: string) {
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

<svelte:head>
	<title>Chet & Lys · Scénarios</title>
</svelte:head>

<div class="fn-root" lang={userLang === 'kh' ? 'km' : 'fr'} bind:this={rootEl}>
	<div class="fn-wrap">
		<FunSwitcher active="scenarios" lang={userLang} />

		{#if !selected}
			<header class="fn-header">
				<h1 class="fn-title">{t('La vraie vie en France', 'ជីវិតពិតនៅបារាំង')}</h1>
				<p class="fn-sub">
					{t(
						"Cinq petites situations pour s'entraîner sans stress. Écoute, choisis, recommence autant que tu veux.",
						'ស្ថានភាពតូចៗចំនួនប្រាំ សម្រាប់ហាត់ដោយគ្មានភាពតានតឹង។ ស្តាប់ ជ្រើសរើស ហើយចាប់ផ្តើមឡើងវិញបានគ្រប់ពេល។'
					)}
				</p>
			</header>

			<div class="sc-list">
				{#each SCENARIOS as s (s.id)}
					{@const Icon = ICONS[s.icon]}
					<button class="sc-card tint-{s.tint}" onclick={() => startScenario(s.id)}>
						<span class="sc-icon" aria-hidden="true"><Icon size={24} strokeWidth={1.9} /></span>
						<span class="sc-body">
							<span class="sc-title-row">
								<span class="sc-title" lang="fr">{s.title}</span>
								<span class="sc-level">{s.level}</span>
							</span>
							<span class="sc-kh" lang="km">{s.titleKh}</span>
							<span class="sc-meta">
								{s.place} · {s.steps.length} {t('étapes', 'ជំហាន')}
							</span>
						</span>
						<span class="sc-go" aria-hidden="true"><ChevronRight size={20} /></span>
					</button>
				{/each}
			</div>

			<p class="fn-foot">
				{t(
					'Chaque scénario se joue en 2 minutes. Aucune note, aucun chrono : juste des étoiles pour t’encourager.',
					'ល្បែងនីមួយៗចំណាយពេល 2 នាទី។ គ្មានពិន្ទុ គ្មានម៉ោង៖ មានតែផ្កាយលើកទឹកចិត្តប៉ុណ្ណោះ។'
				)}
			</p>
		{:else if finished && result && selected}
			<!-- ── Bilan ── -->
			<header class="fn-header done-head">
				<button class="fn-back" onclick={backToList}>
					<ArrowLeft size={16} /> {t('Scénarios', 'សេណារីយ៉ូ')}
				</button>
				<h1 class="fn-title">{t('Tu es allée au bout !', 'អ្នកបានបញ្ចប់ហើយ!')}</h1>
				<div class="res-stars" aria-label={t(`${result.stars} étoiles sur 3`, `${result.stars} ផ្កាយក្នុងចំណោម 3`)}>
					{#each [1, 2, 3] as n (n)}
						<Star
							size={32}
							strokeWidth={1.75}
							fill={result.stars >= n ? '#F2A54A' : 'none'}
							color={result.stars >= n ? '#F2A54A' : '#A98E95'}
						/>
					{/each}
				</div>
				<p class="res-score">
					{fmtNum(result.earned)} / {fmtNum(result.max)} {t('points', 'ពិន្ទុ')}
				</p>
				<p class="fn-sub" lang="fr">{encouragementFor(result.stars)}</p>
			</header>

			<section class="expr-card" aria-labelledby="expr-title">
				<h2 class="expr-title" id="expr-title">{t('Expressions utiles', 'ប្រយោគមានប្រយោជន៍')}</h2>
				<ul class="expr-list">
					{#each selected.expressions as e (e.fr)}
						<li class="expr-item">
							<div class="expr-txt">
								<span class="expr-fr" lang="fr">{e.fr}</span>
								<span class="expr-kh" lang="km">{e.kh}</span>
							</div>
							<button
								class="voice-btn"
								onclick={() => speakText(e.fr)}
								aria-label={speaking && speakingText === e.fr
									? t('Arrêter la lecture', 'បញ្ឈប់ការអាន')
									: t('Écouter en français', 'ស្តាប់ជាភាសាបារាំង')}
								aria-pressed={speaking && speakingText === e.fr}
							>
								{#if speaking && speakingText === e.fr}
									<Square size={16} fill="currentColor" />
								{:else}
									<Volume2 size={18} />
								{/if}
							</button>
						</li>
					{/each}
				</ul>
			</section>

			<div class="res-actions">
				<button class="btn-primary" onclick={() => startScenario(selected.id)}>
					<RotateCcw size={18} /> {t('Rejouer ce scénario', 'លេងស្ថានភាពនេះម្តងទៀត')}
				</button>
				<button class="btn-ghost" onclick={backToList}>
					{t('Choisir un autre scénario', 'ជ្រើសរើសស្ថានភាពផ្សេង')}
				</button>
			</div>
		{:else if step && selected}
			{@const HeadIcon = ICONS[selected.icon]}
			<!-- ── Partie en cours ── -->
			<header class="play-head">
				<button class="fn-back" onclick={backToList}>
					<ArrowLeft size={16} /> {t('Scénarios', 'សេណារីយ៉ូ')}
				</button>
				<div class="play-title-row">
					<span class="sc-icon small tint-{selected.tint}" aria-hidden="true"><HeadIcon size={18} strokeWidth={1.9} /></span>
					<div class="play-title-txt">
						<h1 class="play-title" lang="fr">{selected.title}</h1>
						<span class="play-kh" lang="km">{selected.titleKh}</span>
					</div>
					<span class="sc-level">{selected.level}</span>
				</div>
				<div class="step-meta">
					<span class="step-count">
						{t('Étape', 'ជំហាន')} {stepIdx + 1} / {totalSteps}
					</span>
					<div class="step-dots" aria-hidden="true">
						{#each selected.steps as _, i (i)}
							<span class="step-dot" class:done={i < stepIdx} class:current={i === stepIdx}></span>
						{/each}
					</div>
				</div>
			</header>

			<section class="scene-card tint-{selected.tint}" aria-live="off">
				<div class="speaker-row">
					<span class="speaker-name" lang="fr">{selected.character.name}</span>
					<span class="speaker-role" lang="fr">{selected.character.role}</span>
					<button
						class="voice-btn"
						onclick={() => speakText(step.line)}
						aria-label={speaking && speakingText === step.line
							? t('Arrêter la lecture', 'បញ្ឈប់ការអាន')
							: t('Écouter la réplique en français', 'ស្តាប់ជាភាសាបារាំង')}
						aria-pressed={speaking && speakingText === step.line}
					>
						{#if speaking && speakingText === step.line}
							<Square size={16} fill="currentColor" />
						{:else}
							<Volume2 size={18} />
						{/if}
					</button>
				</div>
				<p class="speaker-line" lang="fr">{step.line}</p>
			</section>

			<div class="choices" role="group" aria-label={t('Ta réponse', 'ចម្លើយរបស់អ្នក')}>
				{#each step.choices as ch, i (ch.id)}
					{@const chosen = currentPick?.id === ch.id}
					<button
						class="choice"
						class:chosen
						class:ideal={chosen && ch.quality === 'ideal'}
						class:ok={chosen && ch.quality === 'ok'}
						class:off={chosen && ch.quality === 'off'}
						disabled={!!currentPick}
						aria-pressed={chosen}
						onclick={() => pickChoice(ch)}
					>
						<span class="choice-letter" aria-hidden="true">{String.fromCharCode(65 + i)}</span>
						<span class="choice-text" lang="fr">{ch.text}</span>
					</button>
				{/each}
			</div>

			{#if currentPick}
				{@const FbIcon = currentPick.quality === 'ideal' ? Check : currentPick.quality === 'ok' ? Sparkles : Heart}
				<div class="feedback fb-{currentPick.quality}" role="status" aria-live="polite" lang="fr">
					<span class="feedback-icon" aria-hidden="true"><FbIcon size={20} strokeWidth={2} /></span>
					<div class="feedback-txt">
						<span class="feedback-title">{feedbackTitle(currentPick.quality)}</span>
						<p class="feedback-body">{currentPick.feedback}</p>
					</div>
				</div>
				<button class="btn-primary" onclick={nextStep}>
					{#if stepIdx < totalSteps - 1}
						{t('Continuer', 'បន្ត')} <ChevronRight size={18} />
					{:else}
						{t('Voir mon bilan', 'មើលលទ្ធផល')} <Sparkles size={18} />
					{/if}
				</button>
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

	.fn-title {
		font-family: var(--font-display);
		font-size: 1.625rem;
		font-weight: 700;
		letter-spacing: -0.02em;
		line-height: 1.12;
		color: var(--text);
	}

	.fn-sub {
		font-size: 0.9375rem;
		line-height: 1.55;
		color: var(--text-secondary);
	}

	.fn-foot {
		font-size: 0.8125rem;
		line-height: 1.6;
		color: var(--text-secondary);
		padding: 0.25rem 0.15rem 0;
	}

	/* ── Liste des scénarios ── */
	.sc-list {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.tint-gold { --tint: #A16B16; --tint-soft: #FFF1D2; }
	.tint-mint { --tint: #2E6A4E; --tint-soft: #DCEFE2; }
	.tint-lavender { --tint: #6B58A6; --tint-soft: #EDE8F8; }
	.tint-peach { --tint: #A54323; --tint-soft: #FBE2D6; }
	.tint-rose { --tint: #A33E58; --tint-soft: #F7DFE4; }

	.sc-card {
		display: flex;
		align-items: center;
		gap: 0.8rem;
		width: 100%;
		text-align: left;
		padding: 0.85rem 0.9rem;
		min-height: 4.5rem;
		border-radius: var(--radius-pebble);
		background: var(--surface);
		border: 1px solid var(--line, var(--border-soft));
		box-shadow: 0 2px 0 rgba(34, 53, 43, 0.04), 0 18px 30px -26px rgba(46, 106, 78, 0.45);
		transition: transform 0.14s ease, border-color 0.16s ease, background-color 0.16s ease;
	}

	.sc-card:hover {
		border-color: var(--leaf, var(--accent));
		background: color-mix(in srgb, var(--leaf-wash, var(--raised)) 26%, var(--surface));
	}

	.sc-card:active { transform: scale(0.97); }

	.sc-icon {
		flex-shrink: 0;
		width: 2.9rem;
		height: 2.9rem;
		border-radius: 1rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: var(--tint-soft);
		color: var(--tint);
		border: 1px solid color-mix(in srgb, var(--tint) 30%, transparent);
	}

	.sc-icon.small {
		width: 2.1rem;
		height: 2.1rem;
		border-radius: 0.7rem;
	}

	.sc-body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}

	.sc-title-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-width: 0;
	}

	.sc-title {
		font-family: var(--font-display);
		font-size: 1.0625rem;
		font-weight: 700;
		color: var(--text);
		line-height: 1.2;
		overflow-wrap: anywhere;
	}

	.sc-level {
		flex-shrink: 0;
		font-size: 0.75rem;
		font-weight: 700;
		padding: 0.15rem 0.5rem;
		border-radius: 999px;
		background: var(--tint-soft);
		border: 1px solid color-mix(in srgb, var(--tint) 28%, transparent);
		color: var(--text);
	}

	.sc-kh {
		font-size: var(--fs-base);
		line-height: var(--lh-kh);
		color: var(--text-secondary);
	}

	.sc-meta {
		font-size: 0.8125rem;
		color: var(--text-secondary);
		line-height: 1.3;
	}

	.sc-go {
		flex-shrink: 0;
		color: var(--leaf-deep, var(--accent-deep));
		display: inline-flex;
	}

	/* ── Partie en cours ── */
	.play-head {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}

	.fn-back {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		align-self: flex-start;
		min-height: 44px;
		padding: 0 0.8rem 0 0.65rem;
		font-size: 0.875rem;
		line-height: 1.5;
		font-weight: 600;
		color: var(--text-secondary);
		border-radius: 999px;
		transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
	}
	.fn-back:hover {
		background: var(--leaf-wash, var(--raised));
		color: var(--leaf-deep, var(--accent-deep));
	}
	.fn-back:active { transform: scale(0.96); }

	.play-title-row {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}

	.play-title-txt {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.05rem;
	}

	.play-title {
		font-family: var(--font-display);
		font-size: 1.3rem;
		font-weight: 700;
		line-height: 1.15;
		color: var(--text);
	}

	.play-kh {
		font-size: var(--fs-base);
		line-height: var(--lh-kh);
		color: var(--text-secondary);
	}

	.step-meta {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}

	.step-count {
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--text-secondary);
		white-space: nowrap;
	}

	.step-dots {
		flex: 1;
		display: flex;
		gap: 0.3rem;
	}

	.step-dot {
		flex: 1;
		height: 6px;
		border-radius: 999px;
		background: var(--bg-2, color-mix(in srgb, var(--muted) 18%, transparent));
		overflow: hidden;
	}

	.step-dot.done { background: var(--leaf, var(--gold-deep)); }
	.step-dot.current { background: var(--terra, var(--accent-warm)); }

	.scene-card {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.9rem 0.95rem;
		border-radius: var(--radius-pebble);
		background: var(--surface);
		border: 1px solid var(--line, var(--border-soft));
		box-shadow: 0 2px 0 rgba(34, 53, 43, 0.04), 0 18px 30px -26px rgba(46, 106, 78, 0.45);
	}

	.speaker-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex-wrap: wrap;
	}

	.speaker-name {
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--text);
	}

	.speaker-role {
		font-size: 0.8125rem;
		color: var(--muted);
		flex: 1;
		min-width: 0;
	}

	.voice-btn {
		flex-shrink: 0;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: var(--surface);
		border: 1px solid var(--line, var(--border-soft));
		color: var(--leaf-deep, var(--accent-text));
		transition: transform 0.12s ease, background-color 0.16s ease;
	}

	.voice-btn:hover { background: var(--leaf-wash, var(--raised)); }
	.voice-btn:active { transform: scale(0.93); }
	.voice-btn[aria-pressed='true'] { background: var(--leaf-wash, var(--accent-glow)); }

	.speaker-line {
		font-size: 1rem;
		line-height: 1.5;
		color: var(--text);
		font-weight: 500;
	}

	.choices {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.choice {
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		width: 100%;
		text-align: left;
		padding: 0.8rem 0.85rem;
		min-height: 48px;
		border-radius: 1.15rem;
		background: var(--surface);
		border: 1px solid var(--line, var(--border-soft));
		box-shadow: 0 2px 0 rgba(34, 53, 43, 0.04), 0 14px 24px -22px rgba(46, 106, 78, 0.4);
		color: var(--text);
		transition: transform 0.12s ease, border-color 0.16s ease, background-color 0.16s ease;
	}

	.choice:not(:disabled):active { transform: scale(0.98); }
	.choice:not(:disabled):hover {
		border-color: var(--leaf, var(--accent));
		background: color-mix(in srgb, var(--leaf-wash, var(--raised)) 22%, var(--surface));
	}

	.choice-letter {
		flex-shrink: 0;
		width: 1.65rem;
		height: 1.65rem;
		border-radius: 50%;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-display);
		font-size: 0.8125rem;
		font-weight: 700;
		background: var(--leaf-wash, var(--raised));
		color: var(--leaf-deep, var(--text-secondary));
	}

	.choice-text {
		flex: 1;
		min-width: 0;
		font-size: 0.9375rem;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}

	.choice:disabled { cursor: default; }
	.choice:disabled:not(.chosen) { opacity: 0.55; }

	.choice.chosen.ideal {
		background: var(--leaf-wash, var(--mint));
		border-color: var(--leaf-line, var(--leaf));
	}
	.choice.chosen.ok {
		background: var(--sun-wash, var(--raised));
		border-color: #f0d99c;
	}
	.choice.chosen.off {
		background: var(--lavender, var(--raised));
		border-color: var(--lavender-deep, var(--line));
	}

	.choice.chosen .choice-letter {
		background: var(--surface);
		color: var(--text);
	}

	.feedback {
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		padding: 0.8rem 0.85rem;
		border-radius: 1.15rem;
		border: 1px solid var(--line, var(--border-soft));
		background: var(--surface);
		box-shadow: 0 2px 0 rgba(34, 53, 43, 0.04), 0 14px 24px -22px rgba(46, 106, 78, 0.4);
	}

	.feedback.fb-ideal {
		background: var(--leaf-wash, var(--mint));
		border-color: var(--leaf-line, var(--leaf));
	}
	.feedback.fb-ok {
		background: var(--sun-wash, var(--raised));
		border-color: #f0d99c;
	}
	.feedback.fb-off {
		background: #ede8f8;
		border-color: var(--lavender-deep, var(--line));
	}

	.feedback-icon {
		flex-shrink: 0;
		margin-top: 0.05rem;
		color: var(--leaf-deep, var(--text));
		display: inline-flex;
	}
	.feedback.fb-ok .feedback-icon { color: var(--sun-ink, var(--text)); }
	.feedback.fb-off .feedback-icon { color: var(--lavender-text, var(--text)); }

	.feedback-txt {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-width: 0;
	}

	.feedback-title {
		font-family: var(--font-display);
		font-size: 0.9375rem;
		font-weight: 700;
		color: var(--text);
	}

	.feedback-body {
		font-size: 0.875rem;
		line-height: 1.5;
		color: var(--text);
		overflow-wrap: anywhere;
	}

	.btn-primary {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		width: 100%;
		min-height: 48px;
		padding: 0.75rem 1rem;
		border-radius: 1rem;
		background: var(--leaf, var(--accent-deep));
		color: #fff;
		font-family: var(--font-display);
		font-size: 1rem;
		font-weight: 700;
		line-height: 1.5;
		transition: background-color 0.16s ease, transform 0.12s ease;
	}

	.btn-primary:hover { background: var(--leaf-deep, var(--accent)); }
	.btn-primary:active { transform: scale(0.97); }

	.btn-ghost {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		width: 100%;
		min-height: 48px;
		padding: 0.65rem 1rem;
		border-radius: 1rem;
		background: var(--surface);
		border: 1px solid var(--line, var(--border-soft));
		color: var(--text);
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.5;
		transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.12s ease;
	}
	.btn-ghost:hover { background: var(--leaf-wash, var(--raised)); border-color: var(--leaf-line, var(--border)); }
	.btn-ghost:active { transform: scale(0.97); }

	/* ── Bilan ── */
	.done-head {
		align-items: center;
		text-align: center;
		gap: 0.35rem;
	}

	.done-head .fn-back { align-self: flex-start; }

	.res-stars {
		display: flex;
		gap: 0.3rem;
		justify-content: center;
		margin-top: 0.15rem;
	}

	.res-score {
		font-family: var(--font-display);
		font-size: 1.05rem;
		font-weight: 600;
		color: var(--text);
	}

	.expr-card {
		padding: 0.85rem 0.9rem;
		border-radius: var(--radius-pebble);
		background: var(--surface);
		border: 1px solid var(--border-soft);
		box-shadow: var(--shadow-sm);
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.expr-title {
		font-family: var(--font-display);
		font-size: 1rem;
		font-weight: 600;
		color: var(--text);
	}

	.expr-list {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.expr-item {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.4rem 0.5rem;
		border-radius: 0.9rem;
		background: var(--surface-2);
	}

	.expr-txt {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.05rem;
	}

	.expr-fr {
		font-size: 0.86rem;
		line-height: 1.35;
		color: var(--text);
		font-weight: 500;
		overflow-wrap: anywhere;
	}

	.expr-kh {
		font-size: var(--fs-base);
		line-height: var(--lh-kh);
		color: var(--text-secondary);
	}

	.res-actions {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-top: 0.15rem;
	}

	:global(:where(.fn-root) button:focus-visible),
	:global(:where(.fn-root) a:focus-visible) {
		outline: 3px solid var(--focus, var(--accent-deep));
		outline-offset: 2px;
	}

	@media (min-width: 700px) {
		.fn-wrap { padding-top: 1.25rem; }
		.fn-title { font-size: 1.875rem; }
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

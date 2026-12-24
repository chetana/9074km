<script lang="ts">
	import { onMount } from 'svelte';
	import { userStore as user } from '$lib/auth';
	import {
		CURRICULUM, LEVEL_META, levelMeta, currentUnitId, isUnlocked, progressPct,
		type Unit, type CefrLevel,
	} from '$lib/curriculum';
	import { getAvatar, getLevel, getLevelTitle } from '$lib/flashcard-levels';
	import LessonPlayer from '$lib/LessonPlayer.svelte';
	import BottomSheet from '$lib/BottomSheet.svelte';
	import { Lock, Target, Flag } from 'lucide-svelte';

	function isChet(name: string): boolean {
		const n = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
		return n === 'chet' || n === 'chetana';
	}
	const firstName = $derived($user?.name.split(' ')[0] ?? '');
	const userLang = $derived<'fr' | 'kh'>(isChet(firstName) ? 'fr' : 'kh');

	// ── State ──────────────────────────────────────────────────────────────
	let completed = $state<string[]>([]);
	let stars = $state<Record<string, number>>({});
	let xp = $state(0);
	let loading = $state(true);
	let selected = $state<Unit | null>(null);

	const curId      = $derived(currentUnitId(completed));
	const pct        = $derived(progressPct(completed));
	const avatar     = $derived(getAvatar(xp, userLang));
	const levelTitle = $derived(getLevelTitle(xp, userLang));
	const flLevel    = $derived(getLevel(xp));

	// Grouper les unités par palier pour l'affichage
	const sections = $derived(
		LEVEL_META.map(meta => ({
			meta,
			units: CURRICULUM.filter(u => u.level === meta.level),
		}))
	);

	function t(fr: string, kh: string) { return userLang === 'kh' ? kh : fr; }

	function unitState(u: Unit): 'done' | 'current' | 'locked' {
		if (completed.includes(u.id)) return 'done';
		if (u.id === curId) return 'current';
		return 'locked';
	}

	onMount(async () => {
		try {
			const res = await fetch('/api/apprendre/progress', { credentials: 'include' });
			const data = await res.json();
			completed = data.completed ?? [];
			stars = data.stars ?? {};
			xp = data.xp ?? 0;
		} catch { /* offline → carte vierge */ }
		loading = false;
	});

	function openUnit(u: Unit) {
		if (unitState(u) === 'locked') return;
		selected = u;
	}
	function closeSheet() { selected = null; }

	// Lance la leçon interactive (exercices générés par GLM).
	let playing = $state<Unit | null>(null);
	function startUnit(u: Unit) {
		selected = null;
		playing = u;
	}

	// À la fin d'une leçon : recharge la progression depuis le serveur (déjà persistée par le player).
	async function onLessonComplete() {
		try {
			const res = await fetch('/api/apprendre/progress', { credentials: 'include' });
			const data = await res.json();
			completed = data.completed ?? completed;
			stars = data.stars ?? stars;
			xp = data.xp ?? xp;
		} catch { /* ignore */ }
	}
	function closePlayer() { playing = null; }
</script>

<div class="ap-root">
	<!-- ── En-tête : avatar + progression globale ── -->
	<header class="ap-header glass">
		<div class="ap-hero">
			<span class="ap-avatar">{avatar}</span>
			<div class="ap-hero-txt">
				<h1 class="ap-title">{t('Apprendre le français', 'រៀនភាសាបារាំង')}</h1>
				<span class="ap-badge">{levelTitle} · {xp} XP</span>
			</div>
		</div>
		<div class="ap-progress">
			<div class="ap-progress-head">
				<span class="ap-progress-label">{t('Progression', 'វឌ្ឍនភាព')}</span>
				<span class="ap-progress-txt">{completed.length} / {CURRICULUM.length} · {pct}%</span>
			</div>
			<div class="ap-progress-bar"><div class="ap-progress-fill" style="width:{pct}%"></div></div>
		</div>
	</header>

	{#if loading}
		<div class="ap-center"><span class="ap-spinner"></span></div>
	{:else}
		<!-- ── Le parcours ── -->
		<div class="ap-path">
			{#each sections as section (section.meta.level)}
				<!-- Bannière de palier -->
				<div class="ap-band" style="--lvl-color:{section.meta.color}">
					<span class="ap-band-level">{section.meta.level}</span>
					<div class="ap-band-txt">
						<span class="ap-band-label">{t(section.meta.label_fr, section.meta.label_kh)}</span>
						<span class="ap-band-sub">{section.meta.subtitle_fr}</span>
					</div>
				</div>

				<!-- Nœuds de l'unité, en zigzag -->
				<div class="ap-nodes">
					{#each section.units as u, i (u.id)}
						{@const st = unitState(u)}
						<div class="ap-node-row" class:right={i % 2 === 1}>
							<button
								class="ap-node {st}"
								style="--lvl-color:{section.meta.color}"
								onclick={() => openUnit(u)}
								disabled={st === 'locked'}
								aria-label={t(u.title_fr, u.title_kh)}
							>
								{#if st === 'locked'}
									<span class="ap-node-icon"><Lock size={20} /></span>
								{:else}
									<span class="ap-node-icon">{u.icon}</span>
								{/if}
									{#if st === 'done'}
									<span class="ap-node-stars">
										{#each Array(3) as _, s}<span class:lit={(stars[u.id] ?? 0) > s}>★</span>{/each}
									</span>
								{/if}
							</button>
							<div class="ap-node-label">
								<span class="ap-node-title">{t(u.title_fr, u.title_kh)}</span>
								<span class="ap-node-order">{t('Leçon', 'មេរៀន')} {u.order}</span>
							</div>
							{#if st === 'current'}
								<span class="ap-here">{avatar}</span>
							{/if}
						</div>
					{/each}
				</div>
			{/each}

			<!-- Drapeau d'arrivée -->
			<div class="ap-finish">
				<span class="ap-finish-flag"><Flag size={28} /></span>
				<span class="ap-finish-txt">{t('Niveau B1 atteint !', 'កម្រិត B1 សម្រេច!')}</span>
			</div>
		</div>
	{/if}
</div>

<!-- ── Panneau détail d'unité ── -->
<BottomSheet open={!!selected} onclose={closeSheet}>
	{#if selected}
		<div class="ap-sheet-head">
			<span class="ap-sheet-icon" style="--lvl-color:{levelMeta(selected.level).color}">{selected.icon}</span>
			<div>
				<span class="ap-sheet-level">{selected.level} · {t('Leçon', 'មេរៀន')} {selected.order}</span>
				<h2 class="ap-sheet-title">{t(selected.title_fr, selected.title_kh)}</h2>
			</div>
		</div>

		<div class="ap-cando">
			<span class="ap-cando-icon"><Target size={18} /></span>
			<p>{t(selected.canDo_fr, selected.canDo_kh)}</p>
		</div>

		<div class="ap-meta-grid">
			<div class="ap-meta">
				<span class="ap-meta-k">{t('Grammaire', 'វេយ្យាករណ៍')}</span>
				<span class="ap-meta-v">{selected.grammar}</span>
			</div>
			<div class="ap-meta">
				<span class="ap-meta-k">{t('Thème', 'ប្រធានបទ')}</span>
				<span class="ap-meta-v">{selected.theme}</span>
			</div>
		</div>

		<div class="ap-vocab">
			<span class="ap-meta-k">{t('Vocabulaire', 'វាក្យសព្ទ')}</span>
			<div class="ap-vocab-chips">
				{#each selected.seedVocab as w}<span class="ap-chip">{w}</span>{/each}
			</div>
		</div>

		<button class="ap-start" onclick={() => selected && startUnit(selected)}>
			{#if completed.includes(selected.id)}
				{t('Réviser', 'ពិនិត្យឡើងវិញ')} ↻
			{:else}
				{t('Commencer la leçon', 'ចាប់ផ្តើមមេរៀន')} →
			{/if}
		</button>
	{/if}
</BottomSheet>

<!-- ── Lecteur d'exercices ── -->
{#if playing}
	<LessonPlayer
		unitId={playing.id}
		unitTitle={t(playing.title_fr, playing.title_kh)}
		level={playing.level}
		levelColor={levelMeta(playing.level).color}
		l1={userLang}
		onComplete={onLessonComplete}
		onClose={closePlayer}
	/>
{/if}

<style>
	.ap-root {
		flex: 1; min-height: 0; overflow-y: auto;
		display: flex; flex-direction: column;
		padding: 0 0 2rem;
		background: transparent;
		-webkit-overflow-scrolling: touch;
	}

	/* ── Header : même grammaire que l'accueil/chat (surface blanche, filet, pill soleil) ── */
	.ap-header {
		position: sticky; top: 0; z-index: 5;
		padding: max(env(safe-area-inset-top), 0.75rem) 1rem 0.75rem;
		display: flex; flex-direction: column; gap: 0.65rem;
		background: color-mix(in srgb, var(--surface) 88%, transparent);
		backdrop-filter: blur(10px);
		-webkit-backdrop-filter: blur(10px);
		border-bottom: 1px solid var(--line, var(--border-soft));
	}
	.ap-hero { display: flex; align-items: center; gap: 0.7rem; }
	.ap-avatar {
		width: 44px; height: 44px; flex-shrink: 0;
		display: grid; place-items: center;
		border-radius: 50%;
		background: var(--leaf-wash, var(--raised));
		border: 1px solid var(--leaf-line, var(--border-soft));
		font-size: 1.45rem; line-height: 1;
	}
	.ap-hero-txt { display: flex; flex-direction: column; gap: 0.25rem; align-items: flex-start; min-width: 0; }
	.ap-title {
		font-family: var(--font-display);
		font-size: 1.25rem; font-weight: 700; line-height: 1.15;
		letter-spacing: -0.01em; color: var(--text);
	}
	.ap-badge {
		font-size: 0.8125rem; font-weight: 700; line-height: 1.4;
		color: var(--sun-ink, var(--gold-text));
		background: var(--sun-wash, var(--raised));
		border: 1px solid #f0d99c;
		padding: 0.15rem 0.6rem; border-radius: 999px;
	}
	.ap-progress {
		display: flex; flex-direction: column; gap: 0.4rem;
		padding: 0.65rem 0.8rem; border-radius: 1rem;
		background: var(--surface);
		border: 1px solid var(--line, var(--border-soft));
		box-shadow: 0 2px 0 rgba(34, 53, 43, 0.04), 0 12px 24px -22px rgba(46, 106, 78, 0.4);
	}
	.ap-progress-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
	.ap-progress-label { font-size: 0.8125rem; font-weight: 600; color: var(--text-secondary); }
	.ap-progress-bar {
		height: 8px; border-radius: 99px; overflow: hidden;
		background: var(--bg-2, var(--raised));
	}
	.ap-progress-fill {
		height: 100%; border-radius: 99px;
		background: linear-gradient(90deg, var(--leaf, var(--accent-deep)), #7fb88f);
		transition: width 0.5s cubic-bezier(0.34, 1.2, 0.64, 1);
	}
	.ap-progress-txt { font-size: 0.8125rem; color: var(--text-secondary); font-weight: 700; white-space: nowrap; }

	/* ── Parcours ── */
	.ap-path {
		display: flex; flex-direction: column;
		padding: 0.5rem 0 0;
		width: 100%; max-width: 860px; margin: 0 auto;
	}

	.ap-band {
		display: flex; align-items: center; gap: 0.7rem;
		margin: 1.25rem 1rem 0.65rem; padding: 0.65rem 0.85rem;
		border-radius: 1.25rem;
		background: color-mix(in srgb, var(--lvl-color) 9%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--lvl-color) 26%, var(--line, var(--border-soft)));
		box-shadow: 0 2px 0 rgba(34, 53, 43, 0.03), 0 14px 26px -24px rgba(46, 106, 78, 0.4);
	}
	.ap-band-level {
		font-family: var(--font-display);
		font-size: 1rem; font-weight: 700; line-height: 1.3;
		color: #fff;
		background: var(--lvl-color); border-radius: 0.75rem;
		padding: 0.25rem 0.6rem; letter-spacing: 0.01em;
	}
	.ap-band-txt { display: flex; flex-direction: column; min-width: 0; }
	.ap-band-label { font-family: var(--font-display); font-size: 1rem; font-weight: 700; color: var(--text); }
	.ap-band-sub { font-size: 0.8125rem; color: var(--text-secondary); }

	.ap-nodes { display: flex; flex-direction: column; gap: 0.35rem; padding: 0.3rem 0; }

	.ap-node-row {
		display: flex; align-items: center; gap: 0.85rem;
		padding: 0.35rem 1.2rem; position: relative;
	}
	.ap-node-row.right { flex-direction: row-reverse; }
	.ap-node-row.right .ap-node-label { text-align: right; }

	.ap-node {
		position: relative; flex-shrink: 0;
		width: 3.5rem; height: 3.5rem; border-radius: 50%;
		display: flex; align-items: center; justify-content: center;
		font-size: 1.45rem;
		border: 2px solid transparent;
		transition: transform 0.16s cubic-bezier(0.34, 1.4, 0.64, 1), background-color 0.16s ease;
	}
	.ap-node:not(:disabled):hover { transform: translateY(-1px); }
	.ap-node:active:not(:disabled) { transform: scale(0.92); }

	.ap-node.done {
		background: color-mix(in srgb, var(--lvl-color) 16%, var(--surface));
		border-color: color-mix(in srgb, var(--lvl-color) 45%, var(--line, var(--border-soft)));
	}
	.ap-node.current {
		background: var(--lvl-color);
		color: #fff;
		border-color: var(--surface);
		box-shadow: 0 0 0 4px color-mix(in srgb, var(--lvl-color) 22%, transparent), 0 8px 18px -10px color-mix(in srgb, var(--lvl-color) 60%, transparent);
	}
	.ap-node.locked {
		background: var(--surface-2, var(--raised));
		border-color: var(--line, var(--border-soft));
		opacity: 0.68;
		color: var(--text-secondary);
	}
	.ap-node-icon { line-height: 1; display: inline-flex; }

	.ap-node-stars {
		position: absolute; bottom: -7px; left: 50%; transform: translateX(-50%);
		display: flex; gap: 1px; font-size: 0.55rem;
	}
	.ap-node-stars span { color: color-mix(in srgb, var(--muted) 45%, transparent); }
	.ap-node-stars span.lit { color: #b06a18; }

	.ap-node-label { display: flex; flex-direction: column; gap: 0.1rem; min-width: 0; }
	.ap-node-title { font-size: 0.9375rem; font-weight: 700; color: var(--text); line-height: 1.2; }
	.ap-node-order { font-size: 0.8125rem; color: var(--text-secondary); }

	.ap-here {
		width: 34px; height: 34px; flex-shrink: 0;
		display: grid; place-items: center;
		font-size: 1.15rem; margin-left: auto;
		border-radius: 50%;
		background: var(--sun-wash, var(--raised));
		border: 1px solid #f0d99c;
	}
	.ap-node-row.right .ap-here { margin-left: 0; margin-right: auto; }

	.ap-finish {
		display: flex; flex-direction: column; align-items: center; gap: 0.4rem;
		margin: 1.5rem auto 0;
	}
	.ap-finish-flag {
		width: 48px; height: 48px; border-radius: 50%;
		display: grid; place-items: center;
		background: var(--leaf-wash, var(--raised));
		color: var(--leaf-deep, var(--accent-deep));
		border: 1px solid var(--leaf-line, var(--border-soft));
	}
	.ap-finish-txt { font-size: 0.8125rem; font-weight: 600; color: var(--text-secondary); }

	/* ── Loading ── */
	.ap-center { display: flex; justify-content: center; padding: 4rem 0; }
	.ap-spinner {
		width: 1.6rem; height: 1.6rem;
		border: 2px solid var(--leaf-wash, var(--raised));
		border-top-color: var(--leaf, var(--accent-deep)); border-radius: 50%;
		animation: spin 0.7s linear infinite;
	}
	@keyframes spin { to { transform: rotate(360deg); } }

	/* ── Détail d'unité (contenu de BottomSheet) ── */
	.ap-sheet-head { display: flex; align-items: center; gap: 0.8rem; }
	.ap-sheet-icon {
		font-size: 1.7rem; flex-shrink: 0;
		width: 52px; height: 52px; border-radius: 16px;
		display: flex; align-items: center; justify-content: center;
		background: color-mix(in srgb, var(--lvl-color) 12%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--lvl-color) 32%, var(--line, var(--border-soft)));
	}
	.ap-sheet-level { font-size: 0.8125rem; font-weight: 600; color: var(--text-secondary); }
	.ap-sheet-title {
		font-family: var(--font-display);
		font-size: 1.25rem; font-weight: 700; color: var(--text); line-height: 1.2;
	}

	.ap-cando {
		display: flex; align-items: center; gap: 0.6rem;
		padding: 0.75rem 0.85rem; border-radius: 1rem;
		background: var(--leaf-wash, var(--raised));
		border: 1px solid var(--leaf-line, var(--border-soft));
	}
	.ap-cando-icon { color: var(--leaf-deep, var(--accent-deep)); display: inline-flex; flex-shrink: 0; }
	.ap-cando p { font-size: 0.9375rem; font-weight: 600; color: var(--text); line-height: 1.4; }

	.ap-meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem; }
	.ap-meta {
		display: flex; flex-direction: column; gap: 0.2rem;
		padding: 0.65rem 0.75rem; border-radius: 1rem;
		background: var(--surface-2, var(--raised));
		border: 1px solid var(--line, var(--border-soft));
	}
	.ap-meta-k { font-size: 0.8125rem; font-weight: 600; color: var(--text-secondary); }
	.ap-meta-v { font-size: 0.9375rem; color: var(--text); line-height: 1.35; overflow-wrap: anywhere; }

	.ap-vocab { display: flex; flex-direction: column; gap: 0.4rem; }
	.ap-vocab-chips { display: flex; flex-wrap: wrap; gap: 0.35rem; }
	.ap-chip {
		font-size: 0.875rem; padding: 0.3rem 0.65rem; border-radius: 999px;
		background: var(--surface-2, var(--raised));
		border: 1px solid var(--line, var(--border-soft));
		color: var(--text);
	}

	.ap-start {
		margin-top: 0.4rem; min-height: 48px; padding: 0.85rem; border-radius: 1rem;
		background: var(--leaf, var(--accent-deep)); color: #fff;
		font-family: var(--font-display);
		font-size: 1rem; font-weight: 700;
		transition: background-color 0.16s ease, transform 0.12s ease, opacity 0.15s;
	}
	.ap-start:hover { background: var(--leaf-deep, var(--accent)); }
	.ap-start:active { transform: scale(0.97); }
	.ap-start:disabled { opacity: 0.55; }
	.ap-soon { font-size: 0.8125rem; color: var(--text-secondary); text-align: center; }

	@media (min-width: 700px) {
		.ap-header { padding-left: max(1.5rem, calc((100% - 860px) / 2)); padding-right: max(1.5rem, calc((100% - 860px) / 2)); }
		.ap-title { font-size: 1.5rem; }
	}

	@media (prefers-reduced-motion: reduce) {
		.ap-root *, .ap-root *::before, .ap-root *::after {
			animation: none !important;
			transition: none !important;
		}
	}
</style>

<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import {
		MapPin, Heart, CalendarDays, Pencil, Check, X, Plus, Trash2, Moon, Sun,
	} from 'lucide-svelte';
	import MaisonScene from '$lib/MaisonScene.svelte';
	import { skyAt } from '$lib/sky';
	import {
		DEFAULT_FEASTS, PP_TZ, DEFAULT_TOGETHER_DATE, DEFAULT_COUPLE_DATE, MAX_FEASTS, PHASE_LABELS,
		parisHour, maisonSkyAt, lampsLitAt, starsOpacityAt, zonedParts,
		formatTime, formatTimeShort, formatDateFr, formatDateKh,
		togetherSince, togetherDetail, formatCivilFr,
		daysUntilNextFeast, formatFeastDateFr, formatFeastDateKh,
		loadTogetherDate, saveTogetherDate, loadCoupleDate, saveCoupleDate,
		loadFeasts, saveFeasts, sanitizeLabel, isValidIsoDate, makeFeastId,
		type Feast,
	} from '$lib/maison';

	let now = $state(new Date());
	let timer: ReturnType<typeof setTimeout> | undefined;

	function scheduleTick() {
		const delay = 1000 - (Date.now() % 1000);
		timer = setTimeout(() => {
			now = new Date();
			scheduleTick();
		}, delay);
	}

	// ── « En France depuis » (arrivée de Lys — nouveau compteur) ─────────
	let togetherDate = $state(DEFAULT_TOGETHER_DATE);
	let editingTogether = $state(false);
	let togetherDraft = $state(DEFAULT_TOGETHER_DATE);
	let togetherError = $state('');

	// ── « Ensemble depuis » (ancien compteur, depuis le début) ──────────
	let coupleDate = $state(DEFAULT_COUPLE_DATE);
	let editingCouple = $state(false);
	let coupleDraft = $state(DEFAULT_COUPLE_DATE);
	let coupleError = $state('');

	// ── Dates à fêter ────────────────────────────────────────────────────
	let feasts = $state<Feast[]>(DEFAULT_FEASTS.map((f) => ({ ...f })));
	let feastFormOpen = $state(false);
	let feastEditId = $state<string | null>(null);
	let feastLabel = $state('');
	let feastDate = $state('');
	let feastError = $state('');

	onMount(() => {
		now = new Date();
		scheduleTick();
		togetherDate = loadTogetherDate();
		togetherDraft = togetherDate;
		coupleDate = loadCoupleDate();
		coupleDraft = coupleDate;
		feasts = loadFeasts();
	});

	onDestroy(() => {
		if (timer) clearTimeout(timer);
	});

	const hour = $derived(parisHour(now));
	const sky = $derived(maisonSkyAt(hour));
	const phase = $derived(sky.phase);
	const phaseLabel = $derived(PHASE_LABELS[phase]);
	const lit = $derived(lampsLitAt(hour));
	const starsOpacity = $derived(starsOpacityAt(hour));

	const timeStr = $derived(formatTime(now));
	const dateFr = $derived(formatDateFr(now));
	const dateKh = $derived(formatDateKh(now));

	const ppParts = $derived.by(() => {
		const p = zonedParts(now, PP_TZ);
		return { hour: p.hour + p.minute / 60, time: formatTimeShort(now, PP_TZ), isDay: p.hour >= 6 && p.hour < 18 };
	});
	const ppSky = $derived(skyAt(ppParts.hour, 'kp'));

	const together = $derived(togetherSince(togetherDate, now));
	const togetherSinceLabel = $derived(formatCivilFr(togetherDate));
	const couple = $derived(togetherSince(coupleDate, now));
	const coupleSinceLabel = $derived(formatCivilFr(coupleDate));

	const feastRows = $derived(
		feasts
			.map((f) => ({ ...f, next: daysUntilNextFeast(f.date, now) }))
			.sort((a, b) => (a.next?.days ?? 9999) - (b.next?.days ?? 9999)),
	);

	function openTogetherEdit() {
		togetherDraft = togetherDate;
		togetherError = '';
		editingTogether = true;
	}

	function saveTogetherEdit() {
		if (!isValidIsoDate(togetherDraft)) {
			togetherError = 'Choisissez une date valide.';
			return;
		}
		togetherDate = togetherDraft;
		saveTogetherDate(togetherDate);
		editingTogether = false;
		togetherError = '';
	}

	function cancelTogetherEdit() {
		editingTogether = false;
		togetherError = '';
	}

	function openCoupleEdit() {
		coupleDraft = coupleDate;
		coupleError = '';
		editingCouple = true;
	}

	function saveCoupleEdit() {
		if (!isValidIsoDate(coupleDraft)) {
			coupleError = 'Choisissez une date valide.';
			return;
		}
		coupleDate = coupleDraft;
		saveCoupleDate(coupleDate);
		editingCouple = false;
		coupleError = '';
	}

	function cancelCoupleEdit() {
		editingCouple = false;
		coupleError = '';
	}

	function openAddFeast() {
		feastEditId = null;
		feastLabel = '';
		feastDate = '';
		feastError = '';
		feastFormOpen = true;
	}

	function openEditFeast(f: Feast) {
		feastEditId = f.id;
		feastLabel = f.label;
		feastDate = f.date;
		feastError = '';
		feastFormOpen = true;
	}

	function cancelFeastForm() {
		feastFormOpen = false;
		feastEditId = null;
		feastError = '';
	}

	function saveFeast() {
		const label = sanitizeLabel(feastLabel);
		if (!label) {
			feastError = 'Un libellé est requis.';
			return;
		}
		if (!isValidIsoDate(feastDate)) {
			feastError = 'Choisissez une date valide.';
			return;
		}
		if (feastEditId) {
			feasts = feasts.map((f) => (f.id === feastEditId ? { ...f, label, date: feastDate } : f));
		} else {
			if (feasts.length >= MAX_FEASTS) {
				feastError = `Maximum ${MAX_FEASTS} dates.`;
				return;
			}
			feasts = [...feasts, { id: makeFeastId(), label, date: feastDate }];
		}
		saveFeasts(feasts);
		feastFormOpen = false;
		feastEditId = null;
		feastError = '';
	}

	function deleteFeast(id: string) {
		feasts = feasts.filter((f) => f.id !== id);
		saveFeasts(feasts);
		if (feastEditId === id) cancelFeastForm();
	}
</script>

<svelte:head>
	<title>Notre maison à Montévrain · Chet & Lys</title>
</svelte:head>

<div class="page">
	<div class="shell">
		<div class="top">
			<section class="hero-card" aria-label="Notre maison à Montévrain" data-phase={phase} data-lit={lit ? 'true' : 'false'}>
				<MaisonScene
					{hour}
					{phase}
					colors={{ top: sky.top, mid: sky.mid, bot: sky.bot }}
					{lit}
					{starsOpacity}
				/>
				<div class="hero-overlay">
					<div class="hero-title">
						<h1>Notre maison à Montévrain</h1>
						<span class="hero-kh" lang="km">ផ្ទះរបស់យើងនៅ Montévrain</span>
					</div>
					<span class="phase-pill">
						<span>{phaseLabel.fr}</span>
						<span class="phase-kh" lang="km">{phaseLabel.kh}</span>
					</span>
				</div>
			</section>

			<section class="clock" aria-label="Heure locale à Montévrain">
				<div class="time" aria-live="off">{timeStr}</div>
				<div class="dates">
					<span class="date-fr">{dateFr}</span>
					<span class="date-kh" lang="km">{dateKh}</span>
				</div>
			</section>
		</div>

		<div class="side">
			<div class="mini-grid">
				<!-- En France depuis (arrivée de Lys — nouveau compteur) -->
				<section class="mini-card since-card arrival-card" aria-label="En France depuis">
					<div class="card-head">
						<span class="card-ico"><MapPin size={15} strokeWidth={1.9} /></span>
						<div class="card-head-txt">
							<h2>En France depuis</h2>
							<span class="kh-sub" lang="km">នៅបារាំងតាំងពី</span>
						</div>
					</div>

					{#if editingTogether}
						<form
							class="inline-form"
							onsubmit={(e) => { e.preventDefault(); saveTogetherEdit(); }}
						>
							<input
								class="date-input"
								type="date"
								bind:value={togetherDraft}
								aria-label="Date d'arrivée en France"
							/>
							<button type="submit" class="icon-btn primary" aria-label="Enregistrer la date d'arrivée en France">
								<Check size={16} strokeWidth={2} />
							</button>
							<button type="button" class="icon-btn" onclick={cancelTogetherEdit} aria-label="Annuler la date d'arrivée en France">
								<X size={16} strokeWidth={2} />
							</button>
						</form>
						{#if togetherError}<p class="form-err">{togetherError}</p>{/if}
					{:else}
						<div class="since-body">
							<div class="since-main">
								<strong class="since-days">{together.days}</strong>
								<span class="since-unit">
									{together.days > 1 ? 'jours' : 'jour'}
									<span lang="km">ថ្ងៃ</span>
								</span>
							</div>
							<p class="since-detail">
								{together.future ? `À partir du ${togetherSinceLabel}` : togetherDetail(together)}
							</p>
						</div>
						<div class="since-foot">
							<span class="since-start">Depuis le {togetherSinceLabel}</span>
							<button
								type="button"
								class="edit-link"
								onclick={openTogetherEdit}
								aria-label="Modifier la date d'arrivée en France"
							>
								<Pencil size={13} strokeWidth={1.9} /> Modifier
							</button>
						</div>
					{/if}
				</section>

				<!-- Ensemble depuis (ancien compteur, depuis le début) -->
				<section class="mini-card since-card couple-card" aria-label="Ensemble depuis">
					<div class="card-head">
						<span class="card-ico"><Heart size={15} strokeWidth={1.9} /></span>
						<div class="card-head-txt">
							<h2>Ensemble depuis</h2>
							<span class="kh-sub" lang="km">នៅជាមួយគ្នាតាំងពី</span>
						</div>
					</div>

					{#if editingCouple}
						<form
							class="inline-form"
							onsubmit={(e) => { e.preventDefault(); saveCoupleEdit(); }}
						>
							<input
								class="date-input"
								type="date"
								bind:value={coupleDraft}
								aria-label="Date de début de notre histoire"
							/>
							<button type="submit" class="icon-btn primary" aria-label="Enregistrer la date de début de notre histoire">
								<Check size={16} strokeWidth={2} />
							</button>
							<button type="button" class="icon-btn" onclick={cancelCoupleEdit} aria-label="Annuler la date de début de notre histoire">
								<X size={16} strokeWidth={2} />
							</button>
						</form>
						{#if coupleError}<p class="form-err">{coupleError}</p>{/if}
					{:else}
						<div class="since-body">
							<div class="since-main">
								<strong class="since-days">{couple.days}</strong>
								<span class="since-unit">
									{couple.days > 1 ? 'jours' : 'jour'}
									<span lang="km">ថ្ងៃ</span>
								</span>
							</div>
							<p class="since-detail">
								{couple.future ? `À partir du ${coupleSinceLabel}` : togetherDetail(couple)}
							</p>
						</div>
						<div class="since-foot">
							<span class="since-start">Depuis le {coupleSinceLabel}</span>
							<button
								type="button"
								class="edit-link"
								onclick={openCoupleEdit}
								aria-label="Modifier la date de début de notre histoire"
							>
								<Pencil size={13} strokeWidth={1.9} /> Modifier
							</button>
						</div>
					{/if}
				</section>
			</div>

			<!-- Phnom Penh (encart discret, une ligne) -->
			<section
				class="pp-strip"
				aria-label="Heure à Phnom Penh"
				style:--pp-top={ppSky.top}
				style:--pp-mid={ppSky.mid}
				style:--pp-bot={ppSky.bot}
			>
				<span class="pp-pin"><MapPin size={15} strokeWidth={1.9} /></span>
				<div class="pp-name">
					<h2>Phnom Penh</h2>
					<span class="kh-sub" lang="km">ភ្នំពេញ</span>
				</div>
				<span class="pp-time">{ppParts.time}</span>
				<span class="pp-status">
					{#if ppParts.isDay}
						<Sun size={14} strokeWidth={1.9} />
					{:else}
						<Moon size={14} strokeWidth={1.9} />
					{/if}
					<span>{ppParts.isDay ? 'Jour' : 'Nuit'}</span>
					<span lang="km">{ppParts.isDay ? 'ថ្ងៃ' : 'យប់'}</span>
				</span>
			</section>

			<!-- Dates à fêter -->
			<section class="feasts-card" aria-label="Dates à fêter">
				<div class="feasts-head">
					<div class="card-head">
						<span class="card-ico"><CalendarDays size={15} strokeWidth={1.9} /></span>
						<div class="card-head-txt">
							<h2>Dates à fêter</h2>
							<span class="kh-sub" lang="km">ថ្ងៃបុណ្យ</span>
						</div>
					</div>
					{#if !feastFormOpen}
						<button type="button" class="add-btn" onclick={openAddFeast}>
							<Plus size={15} strokeWidth={2.1} /> Ajouter
						</button>
					{/if}
				</div>

				{#if feastRows.length === 0 && !feastFormOpen}
					<p class="empty">Aucune date à fêter pour l'instant.</p>
				{/if}

				{#if feastRows.length > 0}
					<ul class="feast-list">
						{#each feastRows as f (f.id)}
							<li class="feast-item">
								<div class="feast-row">
									<span class="feast-label">{f.label}</span>
									<div class="feast-actions">
										<button
											type="button"
											class="icon-btn"
											onclick={() => openEditFeast(f)}
											aria-label="Modifier {f.label}"
										>
											<Pencil size={14} strokeWidth={1.9} />
										</button>
										<button
											type="button"
											class="icon-btn danger"
											onclick={() => deleteFeast(f.id)}
											aria-label="Supprimer {f.label}"
										>
											<Trash2 size={14} strokeWidth={1.9} />
										</button>
									</div>
								</div>
								<div class="feast-row sub">
									<span class="feast-date">
										{formatFeastDateFr(f.date)} · <span lang="km">{formatFeastDateKh(f.date)}</span>
									</span>
									{#if f.next}
										<span class="feast-cd" class:today={f.next.today}>
											{#if f.next.today}
												Aujourd'hui <span class="cd-kh" lang="km">ថ្ងៃនេះ</span>
											{:else if f.next.days === 1}
												Demain <span class="cd-kh" lang="km">ស្អែក</span>
											{:else}
												Dans {f.next.days} jours <span class="cd-kh" lang="km">នៅសល់ {f.next.days} ថ្ងៃ</span>
											{/if}
										</span>
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				{/if}

				{#if feastFormOpen}
					<form
						class="feast-form"
						onsubmit={(e) => { e.preventDefault(); saveFeast(); }}
					>
						<div class="feast-fields">
							<label class="field">
								<span>Libellé</span>
								<input
									type="text"
									bind:value={feastLabel}
									placeholder="Anniversaire, fête…"
									maxlength="60"
									autocomplete="off"
								/>
							</label>
							<label class="field">
								<span>Date</span>
								<input type="date" bind:value={feastDate} />
							</label>
						</div>
						{#if feastError}<p class="form-err">{feastError}</p>{/if}
						<div class="form-actions">
							<button type="button" class="btn ghost" onclick={cancelFeastForm}>Annuler</button>
							<button type="submit" class="btn primary">
								<Check size={15} strokeWidth={2} /> {feastEditId ? 'Enregistrer' : 'Ajouter'}
							</button>
						</div>
					</form>
				{/if}
			</section>
		</div>
	</div>
</div>

<style>
	.page {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overflow-x: hidden;
		-webkit-overflow-scrolling: touch;
		padding: var(--space-3) var(--space-4) var(--space-4);
	}

	.shell {
		width: 100%;
		max-width: 1020px;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.top {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}

	.side {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}

	/* ── Scène ── */
	.hero-card {
		position: relative;
		border-radius: var(--radius-pebble);
		overflow: hidden;
		border: 1px solid var(--border-soft);
		box-shadow: var(--shadow-md);
		background: var(--surface);
		flex-shrink: 0;
	}

	.hero-overlay {
		position: absolute;
		top: var(--space-3);
		left: var(--space-3);
		right: var(--space-3);
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-2);
		pointer-events: none;
	}

	.hero-title {
		display: flex;
		flex-direction: column;
		gap: 1px;
		padding: 7px 12px 8px;
		border-radius: 14px;
		background: color-mix(in srgb, var(--bg) 84%, transparent);
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
		border: 1px solid var(--border-soft);
		min-width: 0;
	}

	h1 {
		font-family: var(--font-display);
		font-size: var(--fs-lg);
		font-weight: 600;
		color: var(--text);
		line-height: 1.2;
	}

	.hero-kh {
		font-size: var(--fs-base);
		color: var(--muted);
		line-height: var(--lh-kh);
	}

	.phase-pill {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 6px 11px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--bg) 84%, transparent);
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
		border: 1px solid var(--border-soft);
		font-family: var(--font-display);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--accent-text);
		white-space: nowrap;
		flex-shrink: 0;
	}
	.phase-kh {
		font-family: inherit;
		font-weight: 500;
		font-size: var(--fs-base);
		color: var(--text-secondary);
	}

	/* ── Heure & date ── */
	.clock {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		text-align: center;
	}

	.time {
		font-family: var(--font-display);
		font-size: clamp(3rem, 13vw, 4.6rem);
		font-weight: 700;
		color: var(--accent-text);
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.01em;
		line-height: 1;
	}

	.dates {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1px;
	}

	.date-fr {
		font-size: var(--fs-md);
		font-weight: 500;
		color: var(--text-secondary);
	}
	.date-fr::first-letter { text-transform: uppercase; }

	.date-kh {
		font-size: var(--fs-lg);
		color: var(--text-secondary);
		line-height: var(--lh-kh);
	}

	/* ── Cartes secondaires ── */
	.mini-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-3);
	}

	.mini-card,
	.feasts-card {
		background: var(--surface);
		border: 1px solid var(--border-soft);
		border-radius: var(--radius-xl);
		box-shadow: var(--shadow-sm);
		padding: 10px 12px;
		min-width: 0;
	}

	.card-head {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.card-ico {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 10px;
		background: color-mix(in srgb, var(--accent) 13%, transparent);
		color: var(--accent-text);
		flex-shrink: 0;
	}

	.card-head-txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	h2 {
		font-family: var(--font-display);
		font-size: var(--fs-md);
		font-weight: 600;
		color: var(--text);
		line-height: 1.2;
	}

	.kh-sub {
		font-size: var(--fs-base);
		color: var(--muted);
		line-height: var(--lh-kh);
	}

	/* Ensemble depuis */
	.since-body {
		margin-top: 6px;
		display: flex;
		flex-direction: column;
		gap: 0;
	}

	.since-main {
		display: flex;
		align-items: baseline;
		gap: 6px;
		flex-wrap: wrap;
	}

	.since-days {
		font-family: var(--font-display);
		font-size: 2rem;
		font-weight: 700;
		line-height: 1;
		color: var(--accent-text);
		font-variant-numeric: tabular-nums;
	}

	.since-unit {
		font-family: var(--font-display);
		font-size: var(--fs-md);
		font-weight: 600;
		color: var(--text-secondary);
		display: inline-flex;
		align-items: baseline;
		gap: 4px;
	}
	.since-unit [lang='km'] {
		font-size: var(--fs-base);
		font-weight: 500;
		color: var(--muted);
	}

	.since-detail {
		font-size: var(--fs-base);
		color: var(--muted);
		margin-top: 2px;
	}

	.since-foot {
		margin-top: 6px;
		padding-top: 6px;
		border-top: 1px solid var(--border-soft);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		flex-wrap: wrap;
	}

	.since-start {
		font-size: var(--fs-xs);
		color: var(--muted);
	}

	.edit-link {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--accent-text);
		padding: 4px 2px;
		border-radius: 8px;
		min-height: 30px;
	}
	.edit-link:active { transform: scale(0.96); }

	.inline-form {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 10px;
		flex-wrap: wrap;
	}

	.date-input {
		flex: 1;
		min-width: 0;
		height: 36px;
		padding: 0 8px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--border);
		background: var(--raised);
		color: var(--text);
		font-size: var(--fs-md);
	}

	.form-err {
		margin-top: 6px;
		font-size: var(--fs-sm);
		color: #A63D4E;
	}

	/* Phnom Penh (une ligne discrète) */
	.pp-strip {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 11px;
		border-radius: var(--radius-xl);
		border: 1px solid var(--border-soft);
		box-shadow: var(--shadow-sm);
		background:
			linear-gradient(160deg, color-mix(in srgb, var(--pp-top) 20%, var(--surface)) 0%, color-mix(in srgb, var(--pp-mid) 10%, var(--surface)) 55%, var(--surface) 100%);
		min-width: 0;
	}

	.pp-pin {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 9px;
		background: color-mix(in srgb, var(--accent) 12%, transparent);
		color: var(--accent-text);
		flex-shrink: 0;
	}

	.pp-name {
		display: flex;
		align-items: baseline;
		gap: 6px;
		flex-wrap: wrap;
		flex: 1;
		min-width: 0;
	}

	.pp-time {
		font-family: var(--font-display);
		font-size: 1.35rem;
		font-weight: 700;
		line-height: 1;
		color: var(--accent-text);
		font-variant-numeric: tabular-nums;
		flex-shrink: 0;
	}

	.pp-status {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 7px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface) 72%, transparent);
		border: 1px solid var(--border-soft);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-secondary);
		flex-shrink: 0;
	}
	.pp-status [lang='km'] {
		font-size: var(--fs-base);
		font-weight: 500;
		color: var(--muted);
	}

	/* Dates à fêter */
	.feasts-card {
		display: flex;
		flex-direction: column;
	}

	.feasts-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}

	.add-btn {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 6px 10px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--accent) 14%, transparent);
		border: 1px solid var(--border-soft);
		font-family: var(--font-display);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--accent-text);
		flex-shrink: 0;
	}
	.add-btn:active { transform: scale(0.96); }

	.feast-list {
		list-style: none;
		display: flex;
		flex-direction: column;
		margin-top: 6px;
	}

	.feast-item {
		padding: 6px 0;
		border-top: 1px solid var(--border-soft);
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.feast-item:first-child { border-top: none; }

	.feast-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-width: 0;
	}

	.feast-row.sub {
		flex-wrap: wrap;
		gap: 2px 8px;
	}

	.feast-label {
		font-size: var(--fs-md);
		font-weight: 600;
		color: var(--text);
		overflow-wrap: anywhere;
		min-width: 0;
	}

	.feast-actions {
		display: flex;
		align-items: center;
		gap: 2px;
		flex-shrink: 0;
	}

	.feast-date {
		font-size: var(--fs-sm);
		color: var(--muted);
	}
	.feast-date [lang='km'] {
		font-size: var(--fs-base);
	}

	.feast-cd {
		font-family: var(--font-display);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--accent-text);
		display: inline-flex;
		align-items: baseline;
		gap: 5px;
		margin-left: auto;
	}
	.feast-cd.today { color: var(--text); }
	.cd-kh {
		font-family: inherit;
		font-size: var(--fs-base);
		font-weight: 500;
		color: var(--text-secondary);
	}

	.icon-btn {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 10px;
		color: var(--text-secondary);
		background: transparent;
		flex-shrink: 0;
	}
	.icon-btn:hover { background: var(--raised); }
	.icon-btn.primary {
		background: var(--accent-text);
		color: #fff;
	}
	.icon-btn.danger:hover { color: var(--accent-text); }

	.empty {
		margin-top: 10px;
		font-size: var(--fs-base);
		color: var(--muted);
	}

	.feast-form {
		margin-top: 10px;
		padding-top: 10px;
		border-top: 1px solid var(--border-soft);
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.feast-fields {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 8px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
		font-size: var(--fs-sm);
		color: var(--muted);
	}

	.field input {
		width: 100%;
		height: 38px;
		padding: 0 9px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--border);
		background: var(--raised);
		color: var(--text);
		font-size: var(--fs-md);
		min-width: 0;
	}

	.form-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}

	.btn {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		height: 36px;
		padding: 0 14px;
		border-radius: 999px;
		font-family: var(--font-display);
		font-size: var(--fs-md);
		font-weight: 600;
	}
	.btn.ghost {
		color: var(--text-secondary);
		border: 1px solid var(--border-soft);
	}
	.btn.primary {
		background: var(--accent-text);
		color: #fff;
	}

	@media (min-width: 860px) {
		.page {
			padding: 20px 24px 24px;
			display: flex;
			align-items: center;
			justify-content: center;
		}

		.shell {
			display: grid;
			grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
			gap: 22px;
			align-items: center;
			max-width: 980px;
		}

		.top {
			gap: var(--space-3);
		}

		.hero-title {
			padding: 8px 14px 9px;
		}

		h1 {
			font-size: var(--fs-xl);
		}

		.time {
			font-size: clamp(3.6rem, 8vw, 4.8rem);
		}
	}

	@media (max-width: 859px) {
		.side {
			gap: var(--space-2);
		}
		.page {
			padding-bottom: var(--space-3);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		* {
			scroll-behavior: auto;
		}
	}
</style>

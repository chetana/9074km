<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import {
		MapPin, Heart, CalendarDays, Pencil, Check, X, Plus, Trash2, Moon, Sun,
	} from 'lucide-svelte';
	import MaisonScene from '$lib/MaisonScene.svelte';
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
	<title>Notre maison à Montévrain · Chet &amp; Lys</title>
</svelte:head>

<div class="page">
	<div class="shell">
		<header class="page-head">
			<div class="title-block">
				<h1>Notre maison à Montévrain</h1>
				<p class="kh-sub" lang="km">ផ្ទះរបស់យើងនៅ Montévrain</p>
			</div>
			<span class="phase-pill">
				{#if phase === 'night' || phase === 'dusk'}
					<Moon size={15} strokeWidth={1.9} />
				{:else}
					<Sun size={15} strokeWidth={1.9} />
				{/if}
				<span>{phaseLabel.fr}</span>
				<span class="phase-kh" lang="km">{phaseLabel.kh}</span>
			</span>
		</header>

		<div class="layout">
			<div class="col-left">
				<section class="hero-card" aria-label="Notre maison à Montévrain" data-phase={phase} data-lit={lit ? 'true' : 'false'}>
					<MaisonScene
						{hour}
						{phase}
						colors={{ top: '#E3F2EC', mid: '#F3F7E4', bot: '#FFF4D6' }}
						{lit}
						{starsOpacity}
					/>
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
				<div class="ledger-panel">
					<div class="mini-grid">
						<!-- En France depuis (arrivée de Lys — nouveau compteur) -->
						<section class="mini-card since-card arrival-card" aria-label="En France depuis">
							<div class="card-head">
								<span class="card-ico"><MapPin size={17} strokeWidth={1.9} /></span>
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
										<Check size={17} strokeWidth={2} />
									</button>
									<button type="button" class="icon-btn" onclick={cancelTogetherEdit} aria-label="Annuler la date d'arrivée en France">
										<X size={17} strokeWidth={2} />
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
										<Pencil size={14} strokeWidth={1.9} /> Modifier
									</button>
								</div>
							{/if}
						</section>

						<!-- Ensemble depuis (ancien compteur, depuis le début) -->
						<section class="mini-card since-card couple-card" aria-label="Ensemble depuis">
							<div class="card-head">
								<span class="card-ico terra"><Heart size={17} strokeWidth={1.9} /></span>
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
										<Check size={17} strokeWidth={2} />
									</button>
									<button type="button" class="icon-btn" onclick={cancelCoupleEdit} aria-label="Annuler la date de début de notre histoire">
										<X size={17} strokeWidth={2} />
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
										<Pencil size={14} strokeWidth={1.9} /> Modifier
									</button>
								</div>
							{/if}
						</section>
					</div>
				</div>

				<!-- Phnom Penh (encart discret, une ligne) -->
				<section class="pp-strip" aria-label="Heure à Phnom Penh">
					<span class="pp-pin"><MapPin size={17} strokeWidth={1.9} /></span>
					<div class="pp-name">
						<h2>Phnom Penh</h2>
						<span class="kh-sub" lang="km">ភ្នំពេញ</span>
					</div>
					<span class="pp-time">{ppParts.time}</span>
					<span class="pp-status">
						{#if ppParts.isDay}
							<Sun size={15} strokeWidth={1.9} />
						{:else}
							<Moon size={15} strokeWidth={1.9} />
						{/if}
						<span>{ppParts.isDay ? 'Jour' : 'Nuit'}</span>
						<span lang="km">{ppParts.isDay ? 'ថ្ងៃ' : 'យប់'}</span>
					</span>
				</section>

				<!-- Dates à fêter -->
				<section class="feasts-card" aria-label="Dates à fêter">
					<div class="feasts-head">
						<div class="card-head">
							<span class="card-ico terra"><CalendarDays size={17} strokeWidth={1.9} /></span>
							<div class="card-head-txt">
								<h2>Dates à fêter</h2>
								<span class="kh-sub" lang="km">ថ្ងៃបុណ្យ</span>
							</div>
						</div>
						{#if !feastFormOpen}
							<button type="button" class="add-btn" onclick={openAddFeast}>
								<Plus size={16} strokeWidth={2.1} /> Ajouter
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
												<Pencil size={15} strokeWidth={1.9} />
											</button>
											<button
												type="button"
												class="icon-btn danger"
												onclick={() => deleteFeast(f.id)}
												aria-label="Supprimer {f.label}"
											>
												<Trash2 size={15} strokeWidth={1.9} />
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
									<Check size={16} strokeWidth={2} /> {feastEditId ? 'Enregistrer' : 'Ajouter'}
								</button>
							</div>
						</form>
					{/if}
				</section>
			</div>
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
		padding: 16px 16px 26px;
	}

	.shell {
		width: 100%;
		max-width: 1060px;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.page-head {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		margin-bottom: 2px;
	}

	.title-block {
		min-width: 0;
	}

	h1 {
		font-family: var(--font-display);
		font-size: 29px;
		font-weight: 700;
		line-height: 1.08;
		letter-spacing: -0.03em;
		color: var(--ink);
	}

	.kh-sub {
		font-size: 15px;
		color: var(--ink-soft);
		margin-top: 2px;
		line-height: var(--lh-kh);
	}

	.phase-pill {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
		padding: 5px 12px;
		border-radius: 999px;
		background: var(--sun-wash);
		border: 1px solid #f0d99c;
		font-family: var(--font-display);
		font-size: 13.5px;
		font-weight: 700;
		color: var(--sun-ink);
		white-space: nowrap;
		flex-shrink: 0;
	}

	.phase-kh {
		font-family: var(--font-body);
		font-weight: 500;
		font-size: 13.5px;
		color: var(--sun-ink);
	}

	.layout {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.col-left {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	/* ── Scène jardin + plaque d'heure chevauchante ── */
	.hero-card {
		position: relative;
		border-radius: 28px;
		overflow: hidden;
		border: 1px solid var(--line);
		box-shadow: var(--shadow-md);
		background: var(--surface);
		padding-bottom: 34px;
		flex-shrink: 0;
	}

	.clock {
		position: relative;
		z-index: 1;
		margin: -34px 14px 0;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 26px;
		box-shadow: 0 16px 32px -24px rgba(34, 53, 43, 0.55);
		padding: 14px 16px 12px;
		text-align: center;
	}

	.time {
		font-family: var(--font-display);
		font-size: clamp(52px, 14vw, 76px);
		font-weight: 700;
		color: var(--leaf-deep);
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.03em;
		line-height: 1;
	}

	.dates {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1px;
		margin-top: 6px;
	}

	.date-fr {
		font-family: var(--font-display);
		font-size: 16.5px;
		font-weight: 700;
		color: var(--ink);
	}
	.date-fr::first-letter { text-transform: uppercase; }

	.date-kh {
		font-size: 15px;
		color: var(--ink-soft);
		line-height: var(--lh-kh);
	}

	/* ── Colonne droite ── */
	.side {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}

	.ledger-panel {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 28px;
		box-shadow: var(--shadow-md);
		overflow: hidden;
	}

	.mini-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.mini-card {
		padding: 15px 14px;
		min-width: 0;
		background: transparent;
		border: 0;
		border-radius: 0;
		box-shadow: none;
	}

	.mini-card + .mini-card {
		border-left: 1px solid var(--line);
	}

	.card-head {
		display: flex;
		align-items: flex-start;
		gap: 9px;
		min-width: 0;
		margin-bottom: 10px;
	}

	.card-ico {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 12px;
		background: var(--leaf-wash);
		color: var(--leaf-deep);
		flex-shrink: 0;
	}

	.card-ico.terra {
		background: var(--terra-wash);
		color: var(--terra-deep);
	}

	.card-head-txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	h2 {
		font-family: var(--font-display);
		font-size: 16.5px;
		font-weight: 700;
		color: var(--ink);
		line-height: 1.15;
		letter-spacing: -0.01em;
	}

	.card-head .kh-sub {
		font-size: 13.5px;
		margin-top: 2px;
		line-height: 1.5;
	}

	.since-body {
		display: flex;
		flex-direction: column;
	}

	.since-main {
		display: flex;
		align-items: baseline;
		gap: 4px;
		flex-wrap: wrap;
	}

	.since-days {
		font-family: var(--font-display);
		font-size: 38px;
		font-weight: 700;
		line-height: 1;
		color: var(--leaf-deep);
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.02em;
	}

	.since-unit {
		font-size: 13px;
		color: var(--ink-soft);
		display: inline-flex;
		align-items: baseline;
		gap: 4px;
		flex-wrap: wrap;
	}
	.since-unit [lang='km'] {
		font-size: 13.5px;
		font-weight: 500;
		color: var(--ink-soft);
	}

	.since-detail {
		font-size: 13.5px;
		color: var(--ink-soft);
		margin-top: 3px;
	}

	.since-foot {
		margin-top: 8px;
		padding-top: 8px;
		border-top: 1px dashed var(--line);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		flex-wrap: wrap;
	}

	.since-start {
		font-size: 12px;
		color: var(--ink-soft);
		line-height: 1.35;
	}

	.edit-link {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 44px;
		padding: 0 6px;
		font-size: 13px;
		font-weight: 700;
		color: var(--leaf-deep);
		border-radius: 999px;
		transition: background-color 180ms ease, color 180ms ease, transform 140ms cubic-bezier(0.34, 1.4, 0.64, 1);
	}
	.edit-link:hover { background: var(--leaf-wash); }
	.edit-link:active { transform: scale(0.95); }

	.inline-form {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 8px;
		flex-wrap: wrap;
	}

	.date-input {
		flex: 1 1 120px;
		min-width: 0;
		min-height: 44px;
		padding: 8px 10px;
		border-radius: 12px;
		border: 1px solid var(--line-strong);
		background: #fff;
		color: var(--ink);
		font-size: 15px;
		transition: border-color 180ms ease, box-shadow 180ms ease;
	}
	.date-input:hover { border-color: var(--leaf); }
	.date-input:focus-visible {
		outline: none;
		border-color: var(--focus);
		box-shadow: 0 0 0 3px rgba(31, 92, 134, 0.22);
	}

	.form-err {
		margin-top: 6px;
		font-size: 13px;
		font-weight: 700;
		color: var(--terra-deep);
		width: 100%;
	}

	/* ── Phnom Penh ── */
	.pp-strip {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 13px 15px;
		border-radius: 28px;
		border: 1px solid #f0d99c;
		box-shadow: var(--shadow-md);
		background: linear-gradient(105deg, var(--sun-wash), #fffaf0 75%);
		min-width: 0;
	}

	.pp-pin {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 12px;
		background: var(--sun);
		color: var(--sun-ink);
		flex-shrink: 0;
	}

	.pp-name {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.pp-name h2 { font-size: 16.5px; }
	.pp-name .kh-sub { font-size: 13.5px; margin-top: 0; line-height: 1.4; }

	.pp-time {
		font-family: var(--font-display);
		font-size: 28px;
		font-weight: 700;
		line-height: 1;
		color: var(--terra-deep);
		font-variant-numeric: tabular-nums;
		flex-shrink: 0;
	}

	.pp-status {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 13px;
		font-weight: 600;
		color: var(--ink-soft);
		flex-shrink: 0;
		white-space: nowrap;
	}
	.pp-status [lang='km'] {
		font-size: 13.5px;
		font-weight: 500;
		color: var(--ink-soft);
	}

	/* ── Dates à fêter ── */
	.feasts-card {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 28px;
		box-shadow: var(--shadow-md);
		padding: 15px;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.feasts-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.feasts-head .card-head { margin-bottom: 0; }

	.add-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 44px;
		padding: 0 14px;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		font-family: var(--font-display);
		font-size: 14px;
		font-weight: 700;
		color: var(--ink);
		flex-shrink: 0;
		transition: background-color 180ms ease, border-color 180ms ease, transform 140ms cubic-bezier(0.34, 1.4, 0.64, 1);
	}
	.add-btn:hover { background: var(--bg-2); }
	.add-btn:active { transform: scale(0.95); }

	.feast-list {
		list-style: none;
		display: flex;
		flex-direction: column;
		margin-top: 4px;
	}

	.feast-item {
		padding: 10px 0;
		border-top: 1px solid var(--line);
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
		margin-top: -4px;
	}

	.feast-label {
		font-family: var(--font-display);
		font-size: 16px;
		font-weight: 700;
		color: var(--ink);
		overflow-wrap: anywhere;
		min-width: 0;
	}

	.feast-actions {
		display: flex;
		align-items: center;
		flex-shrink: 0;
	}

	.feast-date {
		font-size: 13.5px;
		color: var(--ink-soft);
	}
	.feast-date [lang='km'] { font-size: 13.5px; }

	.feast-cd {
		font-size: 13px;
		font-weight: 700;
		color: var(--terra-deep);
		background: var(--terra-wash);
		border: 1px solid var(--terra-line);
		border-radius: 999px;
		padding: 3px 10px;
		display: inline-flex;
		align-items: baseline;
		gap: 5px;
		margin-left: auto;
		white-space: nowrap;
	}
	.feast-cd.today { color: var(--ink); }
	.cd-kh {
		font-family: var(--font-body);
		font-size: 13px;
		font-weight: 500;
		color: inherit;
	}

	.icon-btn {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 12px;
		color: var(--ink-soft);
		background: transparent;
		flex-shrink: 0;
		transition: background-color 180ms ease, color 180ms ease, transform 140ms cubic-bezier(0.34, 1.4, 0.64, 1);
	}
	.icon-btn:hover { background: var(--leaf-wash); color: var(--leaf-deep); }
	.icon-btn:active { transform: scale(0.92); }
	.icon-btn.primary { background: var(--leaf); color: #fff; }
	.icon-btn.primary:hover { background: var(--leaf-deep); color: #fff; }
	.icon-btn.danger:hover { background: var(--terra-wash); color: var(--terra-deep); }

	.empty {
		margin-top: 10px;
		font-size: 14px;
		color: var(--ink-soft);
	}

	.feast-form {
		margin-top: 8px;
		padding-top: 12px;
		border-top: 1px solid var(--line);
		display: flex;
		flex-direction: column;
		gap: 10px;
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
		font-size: 13px;
		font-weight: 700;
		color: var(--ink-soft);
	}

	.field input {
		width: 100%;
		min-height: 44px;
		padding: 8px 10px;
		border-radius: 12px;
		border: 1px solid var(--line-strong);
		background: #fff;
		color: var(--ink);
		font-size: 15px;
		min-width: 0;
		transition: border-color 180ms ease, box-shadow 180ms ease;
	}
	.field input:hover { border-color: var(--leaf); }
	.field input:focus-visible {
		outline: none;
		border-color: var(--focus);
		box-shadow: 0 0 0 3px rgba(31, 92, 134, 0.22);
	}

	.form-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}

	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		min-height: 44px;
		padding: 0 14px;
		border-radius: 999px;
		font-family: var(--font-display);
		font-size: 14px;
		font-weight: 700;
		border: 1px solid var(--line-strong);
		background: var(--surface);
		color: var(--ink);
		transition: background-color 180ms ease, border-color 180ms ease, color 180ms ease, transform 140ms cubic-bezier(0.34, 1.4, 0.64, 1);
	}
	.btn:hover { background: var(--bg-2); }
	.btn:active { transform: scale(0.95); }
	.btn.ghost {
		color: var(--ink-soft);
		border-color: transparent;
	}
	.btn.primary {
		background: var(--leaf);
		border-color: var(--leaf);
		color: #fff;
	}
	.btn.primary:hover {
		background: var(--leaf-deep);
		border-color: var(--leaf-deep);
	}

	@media (min-width: 900px) {
		.page {
			padding: 28px 32px 40px;
		}
		.shell {
			gap: 18px;
		}
		.page-head {
			flex-direction: row;
			align-items: flex-start;
			justify-content: space-between;
			gap: 12px;
			margin-bottom: 4px;
		}
		h1 {
			font-size: 38px;
		}
		.layout {
			display: grid;
			grid-template-columns: minmax(0, 1.18fr) minmax(0, 1fr);
			gap: 24px;
			align-items: start;
		}
		.hero-card {
			padding-bottom: 36px;
		}
		.clock {
			margin: -36px 18px 0;
		}
		.side {
			gap: 14px;
		}
	}

	@media (max-width: 380px) {
		.mini-grid {
			grid-template-columns: 1fr;
		}
		.mini-card + .mini-card {
			border-left: 0;
			border-top: 1px solid var(--line);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.edit-link,
		.add-btn,
		.icon-btn,
		.btn,
		.date-input,
		.field input {
			transition-duration: 0.01ms;
		}
		.edit-link:active,
		.add-btn:active,
		.icon-btn:active,
		.btn:active {
			transform: none;
		}
	}
</style>

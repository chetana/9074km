<script lang="ts">
	// « Qualité & doublons » (item 837), chargé à la demande. Rien n'est supprimé ici : au pire on retire de l'évènement, avec Annuler.
	import { onMount } from 'svelte';
	import { X, Eye, ImageOff, Check, RefreshCw } from 'lucide-svelte';
	import { ogImageUrl } from '$lib/api';
	import { patchEvent, removeEventMedia, addEventMedia, EventApiError } from '$lib/events-api';
	import { eventsStore } from '$lib/events.svelte';
	import { toasts } from '$lib/toast.svelte';
	import { focusTrap, pushOverlayEntry } from '$lib/overlay';
	import { fillT } from '$lib/events-ui';
	import { khmerDigits } from '$lib/selection-bulk';
	import { T } from '$lib/events-i18n';
	import { S } from '$lib/selection-i18n';
	import { Q } from '$lib/quality-i18n';
	import type { QualityReport, CoverPick } from '$lib/photo-quality';
	import type { EventDTO } from '$lib/events-types';

	let { ev, onClose }: { ev: EventDTO; onClose: () => void } = $props();

	type State = QualityReport & { total: number; analyzed: number; errors: number };
	const BATCH = 10;
	let data = $state<State | null>(null);
	let progress = $state<{ a: number; t: number } | null>(null);
	let failed = $state(false);
	let busy = $state(false);
	let tab = $state<'cover' | 'dups' | 'blurry'>('cover');
	let preview = $state<string | null>(null);
	let dialog = $state<HTMLElement>();
	let alive = true;

	const api = $derived(`/api/coffre/events/${ev.id}/quality`);
	async function getJson<R>(url: string, init?: RequestInit): Promise<R> {
		const r = await fetch(url, init);
		if (!r.ok) throw new Error(String(r.status));
		return r.json();
	}
	const load = async () => { const d = await getJson<State>(api); if (alive) data = d; return d; };

	/** Lit le cache, puis analyse par petits lots ce qui manque. S'arrête si un lot n'avance plus. */
	async function run(reset = false) {
		if (busy) return;
		busy = true;
		failed = false;
		try {
			const state = await load();
			if (state.total > 1 && (reset || state.analyzed < state.total)) {
				progress = { a: reset ? 0 : state.analyzed, t: state.total };
				let first = reset;
				for (;;) {
					const r = await getJson<{ total: number; analyzed: number; processed: number; remaining: number }>(`${api}/analyze`, {
						method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ limit: BATCH, reset: first })
					});
					first = false;
					if (!alive) return;
					progress = { a: r.analyzed, t: r.total };
					if (r.remaining === 0) break;
					if (r.processed === 0) break;
				}
				const end = await load();
				failed = end.analyzed < end.total;
			}
		} catch {
			failed = true;
		} finally {
			busy = false;
			progress = null;
		}
	}

	const say = (t: { fr: string; kh: string }) => toasts.push({ message: t.fr, messageKh: t.kh });
	function fail(e: unknown) {
		if (e instanceof EventApiError && e.status === 409 && e.current) { eventsStore.upsert(e.current); say(T.conflict); }
		else say(e instanceof EventApiError && e.status === 0 ? T.offlineAction : T.genericError);
	}
	const reloadEvent = () => window.dispatchEvent(new CustomEvent('coffre:event-media'));

	async function setCover(path: string) {
		try {
			eventsStore.upsert(await patchEvent(ev.id, { ifVersion: ev.version, coverPath: path }));
			say(T.coverSet);
		} catch (e) { fail(e); }
	}

	async function refresh() {
		reloadEvent();
		void eventsStore.load();
		if (alive) await load().catch(() => (failed = true));
		// Le bouton actionné a disparu : le focus revient dans le panneau.
		if (alive && (!document.activeElement || document.activeElement === document.body)) dialog?.focus();
	}

	/** Détache de l'évènement : les fichiers restent au coffre. « Annuler » rattache (mode keep) et remet la couverture. */
	async function remove(paths: string[]) {
		if (busy || !paths.length) return;
		busy = true;
		try {
			const id = ev.id;
			const { cover } = await removeEventMedia(id, paths);
			toasts.push({
				message: fillT(S.removed.fr, { n: paths.length }), messageKh: S.removed.kh.replace('{n}', khmerDigits(paths.length)),
				actionLabel: T.cancel.fr, actionLabelKh: T.cancel.kh, duration: 7000,
				onAction: () => void restore(id, paths, cover)
			});
			await refresh();
		} catch (e) { fail(e); }
		busy = false;
	}

	async function restore(id: number, paths: string[], cover: string | null) {
		try {
			await addEventMedia(id, paths, 'keep');
			if (cover) {
				const current = eventsStore.byId(id) ?? ev;
				eventsStore.upsert(await patchEvent(id, { ifVersion: current.version, coverPath: cover }));
			}
		} catch (e) { fail(e); }
		await refresh();
	}

	const tabs = $derived([
		{ id: 'cover', label: Q.cover, n: null },
		{ id: 'dups', label: Q.dups, n: data?.duplicates.length ?? 0 },
		{ id: 'blurry', label: Q.blurry, n: data?.blurry.length ?? 0 }
	] as const);
	const why = (c: CoverPick, lang: 'fr' | 'kh') => (c.reasons.length ? c.reasons.map((r) => Q[r][lang]) : [Q.bestAvailable[lang]]).join(', ');

	function onTabKey(e: KeyboardEvent) {
		const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
		if (!step) return;
		e.preventDefault();
		const next = tabs[(tabs.findIndex((t) => t.id === tab) + step + tabs.length) % tabs.length].id;
		tab = next;
		dialog?.querySelector<HTMLElement>(`#qtab-${next}`)?.focus();
	}

	let overlay: ReturnType<typeof pushOverlayEntry> | null = null;
	const close = () => (overlay ? overlay.close() : onClose());
	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.preventDefault();
		if (preview) preview = null;
		else close();
	}

	onMount(() => {
		overlay = pushOverlayEntry(() => { overlay = null; onClose(); });
		void run();
		return () => { alive = false; overlay?.dispose(); };
	});
</script>

<svelte:window onkeydown={onKey} />

{#snippet stack(t: { fr: string; kh: string })}
	<span class="stack"><span>{t.fr}</span><span class="kh" lang="km">{t.kh}</span></span>
{/snippet}

{#snippet photo(path: string, width: number)}
	<button class="shot" onclick={() => (preview = path)} aria-label="{Q.view.fr} {path.split('/').pop()} · {Q.view.kh}">
		<img src={ogImageUrl(path, width)} alt="{Q.photo.fr} · {Q.photo.kh} {path.split('/').pop()}" loading="lazy" />
	</button>
{/snippet}

{#snippet interrupted()}
	<div class="alert" role="alert">
		{@render stack(Q.failed)}
		<button class="btn primary" onclick={() => run()}>{@render stack(T.retry)}</button>
	</div>
{/snippet}

{#snippet removeBtn(path: string)}
	<button class="btn" data-remove={path} disabled={busy} onclick={() => remove([path])}><ImageOff size={18} aria-hidden="true" />{@render stack(Q.remove)}</button>
{/snippet}

<div class="backdrop">
	<div class="panel" role="dialog" aria-modal="true" aria-labelledby="q-title" tabindex="-1" bind:this={dialog} use:focusTrap>
		<header>
			<h2 id="q-title">{@render stack(Q.title)}</h2>
			<button class="icon" onclick={close} aria-label="{Q.close.fr} · {Q.close.kh}"><X size={22} aria-hidden="true" /></button>
		</header>

		{#if progress}
			<div class="progress">
				<p role="status">{fillT(Q.analyzing.fr, progress)} <span class="kh" lang="km">{Q.analyzing.kh.replace('{a}', khmerDigits(progress.a)).replace('{t}', khmerDigits(progress.t))}</span></p>
				<div class="bar" role="progressbar" aria-label="{Q.title.fr} · {Q.title.kh}" aria-valuemin="0" aria-valuemax={progress.t} aria-valuenow={progress.a}>
					<span style:width="{(progress.a / Math.max(1, progress.t)) * 100}%"></span>
				</div>
			</div>
		{:else if !data}
			{#if failed}{@render interrupted()}{:else}<div class="state" role="status">{@render stack(Q.loading)}</div>{/if}
		{:else if data.total < 2}
			<div class="state">{@render stack(Q.single)}</div>
		{:else}
			{#if failed}{@render interrupted()}{/if}
			<div class="tabs" role="tablist" aria-label="{Q.title.fr} · {Q.title.kh}">
				{#each tabs as t (t.id)}
					<button id="qtab-{t.id}" role="tab" aria-selected={tab === t.id} aria-controls="q-body" tabindex={tab === t.id ? 0 : -1} onclick={() => (tab = t.id)} onkeydown={onTabKey}>
						<span class="stack"><span>{t.label.fr}{t.n === null ? '' : ` (${t.n})`}</span><span class="kh" lang="km">{t.label.kh}</span></span>
					</button>
				{/each}
			</div>
			<div class="body" id="q-body" role="tabpanel" aria-labelledby="qtab-{tab}">
				{#if tab === 'cover'}
					{#if !data.covers.length}<div class="state">{@render stack(Q.noCover)}</div>{/if}
					<ol class="covers">
						{#each data.covers as c, i (c.path)}
							<li class="card" class:current={ev.cover === c.path}>
								{@render photo(c.path, 900)}
								<p class="score"><strong>{i + 1}. {c.score}/100</strong> · {why(c, 'fr')}</p>
								<p class="score kh" lang="km">{why(c, 'kh')}</p>
								{#if ev.cover === c.path}
									<p class="badge"><Check size={16} aria-hidden="true" /> {Q.current.fr} · <span lang="km">{Q.current.kh}</span></p>
								{:else}
									<button class="btn primary" disabled={busy} onclick={() => setCover(c.path)}>{@render stack(Q.setCover)}</button>
								{/if}
							</li>
						{/each}
					</ol>
				{:else if tab === 'dups'}
					{#if !data.duplicates.length}<div class="state happy"><span aria-hidden="true">✨</span>{@render stack(Q.noDups)}</div>{/if}
					{#each data.duplicates as g (g.best)}
						<section class="group" aria-label="{Q.dups.fr} · {Q.dups.kh} ({g.paths.length})">
							<div class="tiles">
								{#each g.paths as p (p)}
									<div class="card" class:best={p === g.best}>
										{@render photo(p, 400)}
										<p class="score">{#if p === g.best}<strong class="badge">{Q.best.fr} · <span lang="km">{Q.best.kh}</span></strong>{/if} {data.scores[p]}/100</p>
										{@render removeBtn(p)}
									</div>
								{/each}
							</div>
							<button class="btn primary keep" disabled={busy} onclick={() => remove(g.paths.filter((p) => p !== g.best))}>{@render stack(Q.keepBest)}</button>
						</section>
					{/each}
				{:else}
					{#if !data.blurry.length}
						<div class="state happy"><span aria-hidden="true">✨</span>{@render stack(Q.noBlurry)}</div>
					{:else}
						<p class="note">{Q.blurryNote.fr} <span class="kh" lang="km">{Q.blurryNote.kh}</span></p>
						<ul class="rows">
							{#each data.blurry as p (p)}
								<li class="row">
									{@render photo(p, 300)}
									<div class="acts">
										<button class="btn" onclick={() => (preview = p)}><Eye size={18} aria-hidden="true" />{@render stack(Q.view)}</button>
										{@render removeBtn(p)}
									</div>
								</li>
							{/each}
						</ul>
					{/if}
				{/if}
			</div>
			<footer>
				{#if data.errors}<p class="note">{fillT(Q.unreadable.fr, { n: data.errors })} · <span class="kh" lang="km">{Q.unreadable.kh.replace('{n}', khmerDigits(data.errors))}</span></p>{/if}
				<button class="btn" disabled={busy} onclick={() => run(true)}><RefreshCw size={18} aria-hidden="true" />{@render stack(Q.rerun)}</button>
			</footer>
		{/if}

		{#if preview}
			<div class="preview">
				<img src={ogImageUrl(preview, 1600)} alt="{Q.photo.fr} · {Q.photo.kh} {preview.split('/').pop()}" />
				<!-- svelte-ignore a11y_autofocus -->
				<button class="icon" autofocus onclick={() => (preview = null)} aria-label="{Q.close.fr} · {Q.close.kh}"><X size={22} aria-hidden="true" /></button>
			</div>
		{/if}
	</div>
</div>

<style>
	.backdrop { position: fixed; inset: 0; z-index: 95; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--text) 25%, transparent); }
	.panel { position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; background: var(--bg); color: var(--text); overflow: hidden; outline: none; }
	@media (min-width: 44rem) { .panel { width: min(56rem, 94vw); height: min(90dvh, 52rem); border-radius: var(--radius-xl); box-shadow: var(--shadow-lg); } }
	header { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: calc(var(--space-2) + env(safe-area-inset-top, 0px)) var(--space-3) var(--space-2) var(--space-4); }
	h2 { font-family: var(--font-display); font-size: var(--fs-xl); }
	h2 .stack { align-items: flex-start; }
	.stack { display: flex; flex-direction: column; align-items: center; line-height: 1.25; min-width: 0; }
	.kh { font-size: var(--fs-base); line-height: var(--lh-kh); }
	button { min-height: 44px; min-width: 44px; }
	button:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
	button:disabled { opacity: 0.55; }
	.icon { display: grid; place-items: center; flex: none; border-radius: var(--radius-full); background: var(--surface); box-shadow: var(--shadow-sm); color: var(--text); }
	.tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; margin: 0 var(--space-3); padding: 3px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-full); }
	.tabs button { border-radius: var(--radius-full); font-size: var(--fs-md); color: var(--text-secondary); }
	.tabs [aria-selected='true'] { background: var(--raised); color: var(--text); font-weight: 600; }
	.body { flex: 1; min-height: 0; overflow-y: auto; padding: var(--space-3); display: flex; flex-direction: column; gap: var(--space-4); }
	footer { display: flex; flex-direction: column; align-items: center; gap: var(--space-1); padding: var(--space-2) var(--space-3) calc(var(--space-3) + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--border-soft); }
	.btn { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); padding: 2px var(--space-3); border-radius: var(--radius-full); background: var(--surface); border: 1px solid var(--border); color: var(--text); font-size: var(--fs-md); font-weight: 600; }
	.btn.primary { background: linear-gradient(150deg, var(--accent), var(--accent-warm)); border-color: transparent; color: var(--on-accent); }
	ol, ul { list-style: none; padding: 0; margin: 0; }
	.covers { display: grid; gap: var(--space-4); grid-template-columns: 1fr; }
	@media (min-width: 44rem) { .covers { grid-template-columns: repeat(3, 1fr); } }
	.card { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-2); background: var(--surface); border: 2px solid var(--border); border-radius: var(--radius-lg, var(--radius-md)); min-width: 0; }
	.card.current, .card.best { border-color: var(--accent-deep); box-shadow: 0 0 0 2px var(--accent); }
	.shot { display: block; width: 100%; aspect-ratio: 4 / 3; overflow: hidden; border-radius: var(--radius-sm); background: var(--raised); flex: none; }
	.shot img { width: 100%; height: 100%; object-fit: cover; }
	.score { font-size: var(--fs-md); color: var(--text-secondary); text-align: center; }
	.badge { display: inline-flex; align-items: center; justify-content: center; gap: 4px; flex-wrap: wrap; color: var(--accent-text); font-weight: 600; font-size: var(--fs-md); min-height: 44px; }
	.score .badge { min-height: 0; }
	.group { display: flex; flex-direction: column; gap: var(--space-2); }
	.tiles { display: grid; gap: var(--space-2); grid-template-columns: repeat(2, minmax(0, 1fr)); }
	@media (min-width: 44rem) { .tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
	.tiles .btn { margin-top: auto; flex-direction: column; gap: 2px; padding-block: var(--space-2); border-radius: var(--radius-md); }
	.keep { align-self: center; padding-inline: var(--space-6); }
	.rows { display: flex; flex-direction: column; gap: var(--space-2); }
	.row { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md); }
	.row .shot { width: 8rem; }
	.acts { display: flex; flex-wrap: wrap; gap: var(--space-2); flex: 1; }
	.acts .btn { flex: 1 1 8rem; }
	.note { font-size: var(--fs-md); color: var(--text-secondary); text-align: center; }
	.state { display: flex; flex-direction: column; align-items: center; gap: var(--space-3); padding: var(--space-8) var(--space-4); text-align: center; color: var(--text-secondary); font-size: var(--fs-lg); }
	.alert { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: var(--space-3); padding: var(--space-2) var(--space-3); color: var(--text-secondary); }
	.happy > span[aria-hidden] { font-size: 2rem; }
	.progress { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-8) var(--space-4); text-align: center; }
	.progress .kh { display: block; }
	.bar { height: 0.75rem; border-radius: var(--radius-full); background: var(--raised); overflow: hidden; }
	.bar span { display: block; height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent-warm)); transition: width 0.2s; }
	.preview { position: absolute; inset: 0; display: grid; place-items: center; padding: var(--space-3); background: color-mix(in srgb, var(--bg) 96%, transparent); }
	.preview img { max-width: 100%; max-height: 100%; min-height: 0; object-fit: contain; border-radius: var(--radius-md); }
	.preview .icon { position: absolute; top: calc(var(--space-2) + env(safe-area-inset-top, 0px)); right: var(--space-3); }
</style>

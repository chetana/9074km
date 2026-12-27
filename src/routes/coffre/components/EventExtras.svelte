<script lang="ts">
	import { onMount } from 'svelte';
	import { Link2, Copy, Send, Ban, LoaderCircle } from 'lucide-svelte';
	import BottomSheet from '$lib/BottomSheet.svelte';
	import { S } from '$lib/share-i18n';
	import { toasts } from '$lib/toast.svelte';
	import { pushOverlayEntry } from '$lib/overlay';
	import { heroDate } from '$lib/event-hero';

	import type { EventDTO } from '$lib/events-types';

	type Mode = 'share' | 'zip' | 'video' | 'quality';
	interface Props {
		mode: Mode;
		ev: EventDTO;
		photos: string[];
		onClose: () => void;
		onSlideshow?: () => void;
	}
	let { mode, ev, photos, onClose, onSlideshow }: Props = $props();

	interface Share { url: string; createdAt: string; expiresAt: string | null }
	let share = $state<Share | null>(null);
	let ready = $state(false);
	let busy = $state(false);
	let expiry = $state<'7d' | '30d' | 'never'>('30d');
	let confirming = $state(false);
	let Video = $state<typeof import('./SouvenirVideo.svelte').default | null>(null);
	let Quality = $state<typeof import('./QualityPanel.svelte').default | null>(null);
	const canSend = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
	const expiries = [{ id: '7d', label: S.d7 }, { id: '30d', label: S.d30 }, { id: 'never', label: S.never }] as const;

	const say = (t: { fr: string; kh: string }) => toasts.push({ message: t.fr, messageKh: t.kh });
	// Mois khmers de l'app : la locale km-KH manque sur certains navigateurs (repli anglais).
	const day = (iso: string) => { const d = new Date(iso).toLocaleDateString('en-CA'); return heroDate(d, d); };
	const api = () => `/api/coffre/events/${ev.id}`;

	async function loadShare() {
		try {
			const r = await fetch(`${api()}/share`);
			if (!r.ok) throw new Error();
			share = (await r.json()).share;
			ready = true;
		} catch { say(S.netError); onClose(); }
	}
	async function create(replace: boolean) {
		busy = true;
		confirming = false;
		try {
			const r = await fetch(`${api()}/share`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expiry, replace }) });
			if (!r.ok && r.status !== 409) throw new Error();
			share = (await r.json()).share;
		} catch { say(S.netError); }
		busy = false;
	}
	async function revoke() {
		busy = true;
		try {
			const r = await fetch(`${api()}/share`, { method: 'DELETE' });
			if (!r.ok) throw new Error();
			share = null;
			say(S.revoked);
		} catch { say(S.netError); }
		busy = false;
	}
	async function copy() {
		try { await navigator.clipboard.writeText(share!.url); say(S.copied); }
		catch { document.querySelector<HTMLInputElement>('.share-url')?.select(); }
	}
	async function send() {
		try { await navigator.share({ title: ev.names.fr, url: share!.url }); }
		catch { /* partage natif annulé */ }
	}

	// Vérification d'abord (erreurs lisibles), puis téléchargement natif : l'archive ne passe pas par la mémoire.
	async function download() {
		try {
			const r = await fetch(`${api()}/zip?check=1`);
			if (!r.ok) return say(r.status === 413 ? S.zipTooBig : r.status === 409 ? S.zipEmpty : S.netError);
			const a = document.createElement('a');
			a.href = `${api()}/zip`;
			a.download = '';
			document.body.appendChild(a);
			a.click();
			a.remove();
			say(S.zipStarted);
		} catch { say(S.netError); }
		finally { onClose(); }
	}

	let overlay: ReturnType<typeof pushOverlayEntry> | null = null;
	const close = () => (overlay ? overlay.close() : onClose());

	onMount(() => {
		if (mode === 'zip') void download();
		if (mode !== 'share') return;
		void loadShare();
		overlay = pushOverlayEntry(() => { overlay = null; onClose(); });
		const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
		window.addEventListener('keydown', esc);
		return () => { window.removeEventListener('keydown', esc); overlay?.dispose(); };
	});
	onMount(() => {
		if (mode !== 'quality') return;
		import('./QualityPanel.svelte').then((m) => (Quality = m.default)).catch(() => { say(S.netError); onClose(); });
	});
	onMount(() => {
		if (mode !== 'video') return;
		import('./SouvenirVideo.svelte').then((m) => (Video = m.default)).catch(() => { say(S.netError); onClose(); });
	});
</script>

{#if mode === 'zip'}
	<div class="preparing" role="status">
		<span class="spin" aria-hidden="true"><LoaderCircle size={22} /></span>
		<span class="txt"><span>{S.zipPreparing.fr}</span><span class="kh" lang="km">{S.zipPreparing.kh}</span></span>
	</div>
{:else if mode === 'quality'}
	{#if Quality}<Quality {ev} {onClose} />{/if}
{:else if mode === 'video'}
	{#if Video}<Video {photos} cover={ev.cover} title={ev.names} onClose={() => onClose()} {onSlideshow} />{/if}
{:else}
	<BottomSheet open onclose={close}>
		<h3>{S.share.fr} <span class="kh" lang="km">{S.share.kh}</span></h3>
		<p class="note">{S.shareIntro.fr}<br /><span lang="km">{S.shareIntro.kh}</span></p>
		{#if !ready}
			<p class="note" role="status">{S.zipPreparing.fr}</p>
		{:else}
			{#if share}
				<div class="status" role="status">
					<strong>{S.active.fr} · <span lang="km">{S.active.kh}</span></strong>
					<span>{S.createdOn.fr.replace('{d}', day(share.createdAt).fr)} · {share.expiresAt ? S.expiresOn.fr.replace('{d}', day(share.expiresAt).fr) : S.noExpiry.fr}</span>
					<span lang="km">{S.createdOn.kh.replace('{d}', day(share.createdAt).kh)} · {share.expiresAt ? S.expiresOn.kh.replace('{d}', day(share.expiresAt).kh) : S.noExpiry.kh}</span>
				</div>
				<input class="share-url" readonly value={share.url} aria-label="{S.link.fr} · {S.link.kh}" onfocus={(e) => e.currentTarget.select()} />
				<button class="mi primary" onclick={copy}><Copy size={20} aria-hidden="true" /><span class="txt"><span>{S.copy.fr}</span><span class="kh" lang="km">{S.copy.kh}</span></span></button>
				{#if canSend}
					<button class="mi" onclick={send}><Send size={20} aria-hidden="true" /><span class="txt"><span>{S.send.fr}</span><span class="kh" lang="km">{S.send.kh}</span></span></button>
				{/if}
			{/if}
			<fieldset>
				<legend>{S.expiry.fr} · <span lang="km">{S.expiry.kh}</span></legend>
				{#each expiries as x (x.id)}
					<label class:on={expiry === x.id}>
						<input type="radio" name="expiry" value={x.id} bind:group={expiry} />
						<span>{x.label.fr}</span><span class="kh" lang="km">{x.label.kh}</span>
					</label>
				{/each}
			</fieldset>
			{#if !share}
				<button class="mi primary" disabled={busy} onclick={() => create(false)}><Link2 size={20} aria-hidden="true" /><span class="txt"><span>{S.create.fr}</span><span class="kh" lang="km">{S.create.kh}</span></span></button>
			{:else if confirming}
				<div class="status" role="alertdialog" aria-label={S.renew.fr}>
					<span>{S.renewQ.fr}</span><span lang="km">{S.renewQ.kh}</span>
					<button class="mi primary" disabled={busy} onclick={() => create(true)}><span class="txt"><span>{S.renew.fr}</span><span class="kh" lang="km">{S.renew.kh}</span></span></button>
				</div>
			{:else}
				<button class="mi" disabled={busy} onclick={() => (confirming = true)}><Link2 size={20} aria-hidden="true" /><span class="txt"><span>{S.renew.fr}</span><span class="kh" lang="km">{S.renew.kh}</span></span></button>
				<button class="mi danger" disabled={busy} onclick={revoke}><Ban size={20} aria-hidden="true" /><span class="txt"><span>{S.revoke.fr}</span><span class="kh" lang="km">{S.revoke.kh}</span></span></button>
			{/if}
		{/if}
	</BottomSheet>
{/if}

<style>
	.mi { display: flex; align-items: center; gap: var(--space-3); min-height: 3.25rem; flex-shrink: 0; padding: 0 var(--space-3); border-radius: var(--radius-md); font-size: var(--fs-lg); text-align: left; background: var(--surface-2); }
	.mi.primary { background: var(--accent); color: var(--on-accent); font-weight: 600; }
	.mi.danger { color: var(--accent-text); }
	.mi:disabled { opacity: 0.55; }
	.txt { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }
	.kh { font-size: var(--fs-lg); line-height: var(--lh-kh); }
	h3 { font-family: var(--font-display); font-size: var(--fs-xl); text-align: center; display: flex; flex-direction: column; }
	.note { font-size: var(--fs-md); color: var(--text-secondary); text-align: center; line-height: var(--lh-kh); }
	.status { display: flex; flex-direction: column; gap: 2px; text-align: center; padding: var(--space-3); border-radius: var(--radius-md); background: var(--raised); font-size: var(--fs-md); line-height: var(--lh-kh); }
	.share-url { width: 100%; flex-shrink: 0; min-height: var(--btn-tap); padding: 0 var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface); color: var(--text); font-size: 16px; }
	fieldset { border: 0; padding: 0; display: flex; gap: var(--space-2); flex-shrink: 0; }
	legend { font-size: var(--fs-md); color: var(--text-secondary); margin-bottom: var(--space-1); }
	label { flex: 1; min-height: 3rem; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 1px solid var(--border); border-radius: var(--radius-md); font-size: var(--fs-md); cursor: pointer; }
	label .kh { font-size: var(--fs-base); }
	label.on { background: var(--raised); border-color: var(--accent-deep); font-weight: 600; }
	label input { position: absolute; opacity: 0; pointer-events: none; }
	label:focus-within { outline: 3px solid var(--focus); }
	.preparing { position: fixed; left: 50%; bottom: calc(var(--nav-height) + var(--space-6)); transform: translateX(-50%); z-index: 110; display: flex; align-items: center; gap: var(--space-3); padding: var(--space-3) var(--space-6); border-radius: var(--radius-full); background: var(--surface); box-shadow: var(--shadow-lg); white-space: nowrap; }
	.spin { display: inline-flex; animation: spin 1s linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
</style>

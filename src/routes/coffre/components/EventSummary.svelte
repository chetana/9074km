<script lang="ts">
	import { onMount } from 'svelte';
	import { RotateCw, Sparkles } from 'lucide-svelte';

	let { eventId }: { eventId: number } = $props();

	let summary = $state<{ fr: string; kh: string; source: 'ai' | 'template' } | null>(null);
	let busy = $state(false);
	let limited = $state(false);

	// Jamais d'erreur à l'écran : un échec laisse le texte en place (ou pas de carte).
	async function call(path = '', method = 'GET') {
		try {
			const res = await fetch(`/api/coffre/events/${eventId}/summary${path}`, { method, credentials: 'include' });
			if (!res.ok) return null;
			const r = await res.json();
			if (r.summary) summary = r.summary;
			return r;
		} catch {
			return null;
		}
	}

	/** Le serveur rend d'abord le repli (`pending`), puis le texte IA à la seconde demande. */
	async function run(path = '', method = 'GET') {
		busy = true;
		const r = await call(path, method);
		limited = !!r?.limited;
		if (r?.pending) await call('?wait=1');
		busy = false;
	}

	onMount(() => void run());
</script>

{#if summary}
	<section class="summary" aria-labelledby="summary-title" aria-busy={busy}>
		<div class="top">
			<h3 id="summary-title">
				<Sparkles size={16} aria-hidden="true" />
				<span>En un coup d’œil</span> · <span class="kh" lang="km">មើលយ៉ាងឆាប់រហ័ស</span>
			</h3>
			<button onclick={() => run('/regenerate', 'POST')} disabled={busy} aria-label="Régénérer · បង្កើតឡើងវិញ" title="Régénérer · បង្កើតឡើងវិញ">
				<span class="ico" class:spin={busy}><RotateCw size={18} aria-hidden="true" /></span>
			</button>
		</div>
		<div aria-live="polite">
			<p>{summary.fr}</p>
			<p class="kh" lang="km">{summary.kh}</p>
			{#if limited}
				<p class="note">Réessayez dans une minute · <span lang="km">សូមសាកល្បងម្ដងទៀតក្នុងមួយនាទី</span></p>
			{:else if summary.source === 'template' && !busy}
				<p class="note">résumé automatique simplifié · <span lang="km">សង្ខេបស្វ័យប្រវត្តិ</span></p>
			{/if}
		</div>
	</section>
{/if}

<style>
	.summary { margin: var(--space-3) var(--space-3) 0; padding: var(--space-1) var(--space-3) var(--space-3); max-width: 44rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-xl); box-shadow: var(--shadow-sm); color: var(--text); }
	@media (min-width: 44rem) { .summary { margin-inline: auto; } }
	.top { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
	h3 { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; font-family: var(--font-display); font-size: var(--fs-md); line-height: var(--lh-kh); color: var(--accent-text); }
	button { flex: none; display: grid; place-items: center; width: 44px; height: 44px; margin-right: calc(-1 * var(--space-2)); border-radius: var(--radius-full); color: var(--text-secondary); }
	button:focus-visible { outline: 3px solid var(--focus); outline-offset: -2px; }
	.ico { display: grid; }
	/* Tourne seulement pendant un calcul. */
	.spin { animation: spin 1s linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	@media (prefers-reduced-motion: reduce) { .spin { animation: none; opacity: 0.4; } }
	p { font-size: var(--fs-md); line-height: 1.45; }
	p.kh { margin-top: var(--space-1); font-size: var(--fs-base); line-height: var(--lh-kh); color: var(--text-secondary); }
	.kh { font-size: var(--fs-base); }
	.note { margin-top: var(--space-1); font-size: var(--fs-sm); color: var(--text-secondary); }
	.note [lang='km'] { font-size: var(--fs-base); }
</style>

<script lang="ts">
	import { ImagePlus, Play, LoaderCircle } from 'lucide-svelte';
	import { ogImageUrl } from '$lib/api';
	import { addEventMedia } from '$lib/events-api';
	import { dayChip } from '$lib/event-hero';
	import { fillT, type ReaderLang } from '$lib/events-ui';
	import { T } from '$lib/events-i18n';
	import { toasts } from '$lib/toast.svelte';
	import { eventsStore } from '$lib/events.svelte';
	import { isIgnored, readIgnored, writeIgnored, type CandidatesDTO, type CandidateDay } from '$lib/event-candidates';

	interface Props {
		eventId: number;
		readerLang: ReaderLang;
		refresh: string; // change quand les médias de l'évènement changent
		onAdded: () => Promise<void>;
	}
	let { eventId, readerLang, refresh, onAdded }: Props = $props();

	const PREVIEW = 5;
	const VIDEO = /\.(mp4|mov|webm|avi|mkv)$/i;
	let data = $state<CandidatesDTO | null>(null);
	let expanded = $state(false);
	let busy = $state(false);
	let seq = 0;

	// Jamais d'erreur à l'écran pour la lecture : sans réponse, pas de carte.
	async function load() {
		const mine = ++seq;
		try {
			const res = await fetch(`/api/coffre/events/${eventId}/suggestions`, { credentials: 'include' });
			if (!res.ok) return;
			const r: CandidatesDTO = await res.json();
			if (mine !== seq) return;
			data = r.paths?.length && !isIgnored(r, readIgnored(eventId)) ? r : null;
		} catch {
			/* hors ligne */
		}
	}
	$effect(() => {
		void refresh;
		void load();
	});

	const n = $derived(data?.paths.length ?? 0);
	const addLabel = $derived(n === 1 ? { fr: 'Ajouter le média', kh: 'បន្ថែមឯកសារ 1' } : { fr: `Ajouter les ${n} médias`, kh: `បន្ថែមឯកសារ ${n}` });

	function detail(d: CandidateDay, lang: 'fr' | 'kh'): string {
		const out: string[] = [];
		if (d.photos) out.push(fillT(T.photosN[lang], { n: d.photos }));
		if (d.videos) out.push(fillT(T.videosN[lang], { n: d.videos }));
		return `${dayChip(d.day)[lang]} : ${out.join(', ')}`;
	}
	const lang = $derived(readerLang === 'kh' ? 'kh' : 'fr');

	// Un seul appel = une transaction côté serveur ; mode keep : rien n'est retiré à un autre évènement.
	async function add() {
		if (!data || busy) return;
		busy = true;
		seq++;
		try {
			const { added } = await addEventMedia(eventId, data.paths, 'keep');
			data = null;
			expanded = false;
			toasts.push({ message: added > 1 ? `${added} médias ajoutés` : `${added} média ajouté`, messageKh: `បានបន្ថែមឯកសារ ${added}` });
			void eventsStore.load();
			await onAdded();
			await load();
		} catch {
			toasts.push({ message: T.genericError.fr, messageKh: T.genericError.kh });
		} finally {
			busy = false;
		}
	}

	function ignore() {
		if (!data) return;
		writeIgnored(eventId, data);
		data = null;
		expanded = false;
	}
</script>

{#snippet thumb(path: string)}
	<span class="thumb">
		{#if VIDEO.test(path)}
			<Play size={20} fill="currentColor" aria-label="Vidéo · វីដេអូ" />
		{:else}
			<img src={ogImageUrl(path, 160)} alt="Photo · រូបថត {path.split('/').pop()}" loading="lazy" />
		{/if}
	</span>
{/snippet}

{#if data}
	<section class="cand" aria-labelledby="cand-title" aria-busy={busy}>
		<h3 id="cand-title">
			<ImagePlus size={16} aria-hidden="true" />
			<span>Des photos du même jour ne sont pas encore dans cet évènement</span>
		</h3>
		<p class="kh title-kh" lang="km">រូបថតថ្ងៃដដែលមួយចំនួន មិនទាន់មានក្នុងព្រឹត្តិការណ៍នេះទេ</p>
		<p class="detail" lang={lang === 'kh' ? 'km' : 'fr'}>{data.days.map((d) => detail(d, lang)).join(' · ')}</p>
		{#if data.total > n}
			<p class="detail">{n} proposés sur {data.total} · <span lang="km">បង្ហាញ {n} ក្នុងចំណោម {data.total}</span></p>
		{/if}

		{#if expanded}
			<div class="all" id="cand-all">
				{#each data.days as d (d.day)}
					<p class="day">{dayChip(d.day).fr} · <span lang="km">{dayChip(d.day).kh}</span></p>
					<div class="thumbs wrap">{#each d.paths as p (p)}{@render thumb(p)}{/each}</div>
				{/each}
			</div>
		{:else}
			<div class="thumbs">
				{#each data.paths.slice(0, PREVIEW) as p (p)}{@render thumb(p)}{/each}
				{#if n > PREVIEW}<span class="more">+ {n - PREVIEW} autres</span>{/if}
			</div>
		{/if}

		<div class="btns">
			<button class="add" onclick={add} disabled={busy} aria-label="{addLabel.fr} · {addLabel.kh}">
				{#if busy}<span class="spin"><LoaderCircle size={18} aria-hidden="true" /></span>{/if}
				<span class="stack"><span>{addLabel.fr}</span><span class="kh" lang="km">{addLabel.kh}</span></span>
			</button>
			<button class="ghost" onclick={() => (expanded = !expanded)} aria-expanded={expanded} aria-controls={expanded ? 'cand-all' : undefined}>
				<span class="stack"><span>{expanded ? 'Réduire' : 'Voir'}</span><span class="kh" lang="km">{expanded ? 'បង្រួម' : 'មើល'}</span></span>
			</button>
			<button class="ghost" onclick={ignore} disabled={busy}>
				<span class="stack"><span>{T.dismiss.fr}</span><span class="kh" lang="km">{T.dismiss.kh}</span></span>
			</button>
		</div>
	</section>
{/if}

<style>
	.cand { flex: none; margin: var(--space-3) var(--space-3) 0; padding: var(--space-2) var(--space-3) var(--space-3); max-width: 44rem; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-xl); box-shadow: var(--shadow-sm); color: var(--text); display: flex; flex-direction: column; gap: var(--space-1); }
	@media (min-width: 44rem) { .cand { width: calc(100% - 2 * var(--space-3)); margin-inline: auto; } }
	h3 { display: flex; gap: var(--space-2); font-family: var(--font-display); font-size: var(--fs-md); line-height: 1.35; color: var(--accent-text); }
	h3 :global(svg) { flex: none; margin-top: 2px; }
	.title-kh { font-size: var(--fs-base); line-height: var(--lh-kh); color: var(--accent-text); }
	.detail { font-size: var(--fs-md); line-height: 1.45; color: var(--text-secondary); }
	.detail:lang(km), .detail [lang='km'] { font-size: var(--fs-base); line-height: var(--lh-kh); }
	.thumbs { display: flex; align-items: center; gap: var(--space-1); min-width: 0; }
	.thumbs.wrap { flex-wrap: wrap; }
	.thumb { flex: 0 1 3.5rem; min-width: 0; aspect-ratio: 1; display: grid; place-items: center; overflow: hidden; border-radius: var(--radius-sm); background: var(--raised); color: var(--text-secondary); }
	.wrap .thumb { flex: 0 0 3.5rem; }
	.thumb img { width: 100%; height: 100%; object-fit: cover; }
	.more { flex: none; padding-left: var(--space-1); font-size: var(--fs-md); color: var(--text-secondary); font-weight: 600; }
	.all { max-height: 14rem; overflow-y: auto; }
	.day { font-size: var(--fs-md); font-weight: 600; margin: var(--space-1) 0; }
	.day span { font-size: var(--fs-base); }
	.btns { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-1); }
	button { min-height: 44px; min-width: 44px; display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); padding: 2px var(--space-3); border-radius: var(--radius-full); font-weight: 600; font-size: var(--fs-md); line-height: 1.2; }
	button:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
	button:disabled { opacity: 0.6; }
	.stack { display: flex; flex-direction: column; align-items: center; }
	.stack .kh { font-size: var(--fs-base); line-height: var(--lh-kh); }
	.add { flex: 1 1 11rem; background: linear-gradient(150deg, var(--accent), var(--accent-warm)); color: var(--on-accent); box-shadow: var(--shadow-accent); }
	.ghost { flex: 1 0 auto; background: var(--surface); border: 1px solid var(--border); color: var(--text); }
	.spin { display: grid; animation: spin 1s linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	@media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
</style>

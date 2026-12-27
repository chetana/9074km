<script lang="ts">
	import { page } from '$app/stores';
	const gone = $derived($page.status === 404);
</script>

<svelte:head>
	<title>Chet &amp; Lys</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="gone">
	<div class="card">
		<p class="big" aria-hidden="true">🌸</p>
		{#if gone}
			<h1>Lien expiré ou révoqué</h1>
			<p class="kh" lang="km">តំណនេះផុតកំណត់ ឬត្រូវបានបិទហើយ</p>
			<p class="hint">Demandez un nouveau lien à la personne qui vous l’a envoyé.</p>
			<p class="hint kh" lang="km">សូមសុំតំណថ្មីពីអ្នកដែលបានផ្ញើវាមក។</p>
		{:else}
			<h1>Page momentanément indisponible</h1>
			<p class="kh" lang="km">ទំព័រនេះមិនអាចប្រើបានបណ្ដោះអាសន្ន</p>
			<p class="hint">Réessayez dans un instant.</p>
		{/if}
	</div>
</div>

<style>
	.gone { position: relative; z-index: 1; height: 100%; display: grid; place-items: center; padding: var(--space-6); }
	.card { max-width: 22rem; text-align: center; background: var(--surface); border-radius: var(--radius-xl); padding: var(--space-8) var(--space-6); box-shadow: var(--shadow-lg); display: flex; flex-direction: column; gap: var(--space-2); }
	.big { font-size: 2.5rem; }
	h1 { font-family: var(--font-display); font-size: var(--fs-2xl); }
	.kh { font-size: var(--fs-xl); line-height: var(--lh-kh); }
	.hint { font-size: var(--fs-md); color: var(--text-secondary); }
	.hint.kh { font-size: var(--fs-base); }
</style>

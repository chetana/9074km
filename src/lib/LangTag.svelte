<script lang="ts">
	// Étiquette typographique de langue — remplace Flag.svelte quand il s'agit de marquer une
	// LANGUE (pas un lieu). Un drapeau signale une nationalité, pas une langue (l'anglais devient
	// le Royaume-Uni) ; l'écriture khmère se reconnaît d'elle-même. Flag reste légitime sur
	// l'horloge, où il désigne bien Paris/Phnom Penh (des lieux).
	interface Props {
		lang: 'fr' | 'en' | 'kh';
	}
	let { lang }: Props = $props();
	const labels: Record<Props['lang'], string> = { fr: 'FR', en: 'EN', kh: 'ខ្មែរ' };
</script>

<span class="lang-tag" lang={lang === 'kh' ? 'km' : lang} aria-label={lang === 'fr' ? 'français' : lang === 'en' ? 'anglais' : 'khmer'}>{labels[lang]}</span>

<style>
	.lang-tag {
		display: inline-flex;
		align-items: center;
		font-family: var(--font-display);
		font-size: 12px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.02em;
		color: var(--ink-soft);
		background: var(--bg-2);
		border-radius: 999px;
		padding: 1px 7px;
		line-height: 1.5;
		flex-shrink: 0;
	}
	.lang-tag:lang(km) {
		font-family: var(--font-body);
		font-size: 13.5px;
		font-weight: 500;
		text-transform: none;
		letter-spacing: 0;
		background: var(--sun-wash);
		color: var(--sun-ink);
	}
</style>

<script lang="ts">
	import Flag from '$lib/Flag.svelte';
	import LangTag from '$lib/LangTag.svelte';
	import BubbleMenu from './BubbleMenu.svelte';
	import { Mic as MicIcon, ChevronDown } from 'lucide-svelte';
	import type { ChatMessage } from '$lib/api';

	interface Props {
		msg: ChatMessage;
		isMine: boolean;
		isSelected: boolean;
		isPending: boolean;
		isSpeaking: boolean;
		userLang: 'fr' | 'kh';
		imageUrl?: string;
		isFirstInGroup: boolean;
		isLastInGroup: boolean;
		reactionEmojis: string[];
		reacted: (emoji: string) => boolean;
		onSelect: () => void;
		onDeselect: () => void;
		onReact: (emoji: string) => void;
		onCopy: () => void;
		onSpeak: (lang: 'fr' | 'en' | 'kh') => void;
		speakingLang?: 'fr' | 'en' | 'kh' | null;
		onDelete: () => void;
		fmtTime: (ts: string) => string;
		fmtTimeKH: (ts: string) => string;
		isChet: (name: string) => boolean;
	}

	let {
		msg, isMine, isSelected, isPending, isSpeaking, userLang, imageUrl,
		isFirstInGroup, isLastInGroup, reactionEmojis, reacted,
		onSelect, onDeselect, onReact, onCopy, onSpeak, onDelete,
		speakingLang = null,
		fmtTime, fmtTimeKH, isChet
	}: Props = $props();

	const legacy = $derived((msg as unknown as { translation?: string }).translation);
	const aLang = $derived((msg.lang as 'fr' | 'en' | 'kh' | undefined) ?? (isChet(msg.author) ? 'fr' : 'kh'));
	const htmlLang = (l: 'fr' | 'en' | 'kh') => (l === 'kh' ? 'km' : l);

	// Ordre des traductions secondaires : la langue du lecteur d'abord (khmer traité comme
	// langue première, pas systématiquement relégué en dernier) — voir CLAUDE.md § Bilinguisme.
	const otherTranslations = $derived(
		(['fr', 'en', 'kh'] as const)
			.filter((l) => l !== aLang && msg[l])
			.sort((a, b) => (a === userLang ? -1 : b === userLang ? 1 : 0))
	);

	// Traductions repliées par défaut — révélées au tap plutôt que toutes empilées visuellement
	// (plan de modernisation P7, maquette bubbles-states.html, section 1).
	let showTranslations = $state(false);
	const toggleLangLabel = (l: 'fr' | 'en' | 'kh') => (l === 'kh' ? 'ខ្មែរ' : l.toUpperCase());

	// Menu contextuel unique au tap, remplace la colonne de 6 boutons + la rangée de réactions
	// séparée (section 3 de la maquette). D'abord fait au long-press (~450ms) comme dans la
	// maquette, repassé au tap direct sur demande de Chetana le 23/09 : un tap simple ne faisait
	// rien d'autre avant, donc pas de conflit avec un futur usage du tap court, et c'est plus
	// intuitif à l'usage réel.
	function onBubbleClick(e: MouseEvent) {
		e.stopPropagation();
		onSelect();
	}
</script>

<div class="bubble-wrapper" class:mine={isMine} class:is-pending={isPending} class:is-speaking={isSpeaking}>
	{#if !isMine && isFirstInGroup}
		<span class="author-label">{msg.author}</span>
	{/if}
	<div class="bubble-anchor">
		<div
			class="bubble"
			class:mine={isMine}
			class:tail={isLastInGroup}
			class:selected={isSelected}
			onclick={onBubbleClick}
			onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}
			role="button"
			tabindex="0"
			aria-haspopup="true"
			aria-expanded={isSelected}
		>
			{#if isPending || isSpeaking}
				<div class="magic-loader">
					<span class="magic-spinner" aria-hidden="true"></span>
					<span>{isSpeaking ? (userLang === 'kh' ? 'កំពុងអាន...' : 'Lecture...') : (userLang === 'kh' ? 'កំពុងកែប្រែ...' : 'Traduction...')}</span>
				</div>
			{/if}
			{#if msg.source === 'audio'}<span class="source-badge"><MicIcon size={12} /></span>{/if}
			{#if msg.image}
				{#if imageUrl}
					<img class="bubble-img" src={imageUrl} alt="" loading="lazy" />
				{:else}
					<div class="bubble-img-loading"><span class="img-spinner" aria-hidden="true"></span></div>
				{/if}
			{/if}
			{#if msg.fr || msg.en || msg.kh}
				<div class="bubble-i18n">
					<p class="bubble-translation first" lang={htmlLang(aLang)}><span class="transl-tag"><LangTag lang={aLang} /></span>{msg.text}</p>
					{#if otherTranslations.length > 0}
						<button
							class="i18n-toggle"
							type="button"
							aria-expanded={showTranslations}
							onclick={(e) => { e.stopPropagation(); showTranslations = !showTranslations; }}
						>
							{#if showTranslations}
								{userLang === 'kh' ? 'លាក់ការបកប្រែ' : 'Masquer les traductions'}
							{:else}
								{userLang === 'kh' ? 'មើលជា' : 'Voir en'} {otherTranslations.map(toggleLangLabel).join(' · ')}
							{/if}
							<ChevronDown size={15} class="chev" style={showTranslations ? 'transform:rotate(180deg)' : ''} />
						</button>
						{#if showTranslations}
							<div class="i18n-more">
								{#each otherTranslations as l (l)}
									<p class="bubble-translation" lang={htmlLang(l)}><span class="transl-tag"><LangTag lang={l} /></span>{msg[l]}</p>
								{/each}
							</div>
						{/if}
					{/if}
				</div>
			{:else}
				<p class="bubble-text">{msg.text}</p>
				{#if legacy}
					<div class="bubble-i18n">
						<p class="bubble-translation">{legacy}</p>
					</div>
				{/if}
			{/if}
			{#if isLastInGroup}
				<span class="bubble-time"><Flag lang="fr" size="sm" /> {fmtTime(msg.ts)} · <Flag lang="kh" size="sm" /> {fmtTimeKH(msg.ts)}</span>
			{/if}
		</div>

		{#if isSelected}
			<BubbleMenu
				align={isMine ? 'right' : 'left'}
				emojis={reactionEmojis}
				{reacted}
				canDelete={isMine}
				{userLang}
				{onReact}
				{onSpeak}
				{speakingLang}
				{onCopy}
				onDelete={() => { onDelete(); onDeselect(); }}
				onClose={onDeselect}
			/>
		{/if}
	</div>
</div>

<style>
	.bubble-wrapper {
		display: flex;
		flex-direction: column;
		width: 100%;
	}
	.bubble-wrapper.mine { align-items: flex-end; }
	.bubble-wrapper:not(.mine) { align-items: flex-start; }

	.bubble-wrapper.is-speaking { opacity: 0.92; }
	.bubble-wrapper.is-pending {
		opacity: 0.72;
		pointer-events: none;
	}

	.bubble-anchor {
		position: relative;
		max-width: 88%;
	}

	.author-label {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-family: var(--font-display);
		font-size: 15px;
		font-weight: 700;
		color: var(--ink);
		padding-left: 2px;
		margin-bottom: 6px;
	}
	.author-label::before {
		content: '';
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--terra);
		flex-shrink: 0;
	}

	.bubble {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 24px 24px 24px 8px;
		padding: 13px 15px 9px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		position: relative;
		box-shadow: 0 1px 0 rgba(34, 53, 43, 0.04);
		cursor: pointer;
		transition: border-color 0.18s ease, box-shadow 0.18s ease;
		animation: msg-in-left 0.26s cubic-bezier(0.34, 1.4, 0.64, 1);
	}
	.bubble:hover {
		border-color: var(--line-strong);
		box-shadow: 0 8px 20px -18px rgba(34, 53, 43, 0.5);
	}
	.bubble:not(.mine).tail { border-bottom-left-radius: 8px; }
	.bubble.mine {
		background: var(--leaf-wash);
		border: 1px solid var(--leaf-line);
		border-radius: 24px 24px 8px 24px;
		color: var(--ink);
		animation: msg-in-right 0.26s cubic-bezier(0.34, 1.4, 0.64, 1);
	}
	.bubble.mine.tail { border-bottom-right-radius: 8px; }

	.bubble.selected {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}

	.bubble.mine .bubble-text,
	.bubble.mine .bubble-translation.first {
		color: var(--ink);
	}
	.bubble.mine .bubble-translation,
	.bubble.mine .bubble-time,
	.bubble.mine .i18n-toggle {
		color: var(--ink-soft);
	}
	.bubble.mine .bubble-translation.first {
		border-color: var(--leaf-line);
	}

	@keyframes msg-in-left {
		from { opacity: 0; transform: translateX(-10px) translateY(6px) scale(0.98); }
		to   { opacity: 1; transform: none; }
	}
	@keyframes msg-in-right {
		from { opacity: 0; transform: translateX(10px) translateY(6px) scale(0.98); }
		to   { opacity: 1; transform: none; }
	}

	.source-badge {
		position: absolute;
		top: -0.45rem;
		right: -0.45rem;
		font-size: 0.7rem;
		line-height: 1;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 999px;
		width: 1.5rem;
		height: 1.5rem;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--leaf-deep);
	}

	.magic-loader {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: var(--fs-xs);
		color: var(--leaf-deep);
		font-weight: 700;
		margin-bottom: 4px;
	}
	.magic-spinner,
	.img-spinner {
		display: inline-block;
		width: 14px;
		height: 14px;
		border-radius: 50%;
		border: 2px solid var(--leaf-line);
		border-top-color: var(--leaf);
		animation: spin 0.8s linear infinite;
		flex-shrink: 0;
	}
	@keyframes spin { to { transform: rotate(360deg); } }

	.bubble-text {
		font-size: 16px;
		font-weight: 400;
		color: var(--ink);
		line-height: 1.55;
		white-space: pre-wrap;
		word-break: break-word;
	}

	.bubble-i18n {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.bubble-translation.first {
		font-size: 16px;
		font-weight: 400;
		color: var(--ink);
		line-height: 1.55;
		display: flex;
		align-items: baseline;
		gap: var(--space-1);
	}
	.bubble-translation {
		font-size: 14.5px;
		color: var(--ink-soft);
		line-height: 1.5;
		display: flex;
		align-items: baseline;
		gap: var(--space-1);
	}
	.bubble-translation[lang="km"] {
		font-size: 16.5px;
		line-height: var(--lh-kh);
	}
	.transl-tag { flex-shrink: 0; }

	.i18n-toggle {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		align-self: flex-start;
		min-height: 44px;
		margin: 0 0 -8px -7px;
		padding: 0 9px;
		font-size: 13.5px;
		font-weight: 700;
		color: var(--leaf-deep);
		border-radius: 999px;
		transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
	}
	.i18n-toggle:hover { background: var(--bg-2); }
	.i18n-toggle:active { transform: scale(0.96); }
	.i18n-toggle :global(.chev) {
		transition: transform 0.18s ease;
	}

	.i18n-more {
		padding-top: var(--space-2);
		border-top: 1px dashed var(--leaf-line);
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.bubble.mine .i18n-more {
		border-top-color: var(--leaf-line);
	}

	.bubble-time {
		font-size: 12.5px;
		color: var(--ink-soft);
		align-self: flex-end;
		margin-top: 2px;
	}

	.bubble-img {
		display: block;
		width: 100%;
		max-width: 100%;
		border-radius: 12px;
		aspect-ratio: 16/10;
		object-fit: cover;
		margin-top: var(--space-2);
	}
	.bubble-img-loading {
		width: 200px;
		height: 140px;
		background: var(--bg-2);
		border-radius: 12px;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--ink-soft);
	}

	@media (min-width: 900px) {
		.bubble-anchor { max-width: 74%; }
	}

	@media (prefers-reduced-motion: reduce) {
		.bubble,
		.i18n-toggle,
		.magic-spinner,
		.img-spinner {
			animation: none;
			transition-duration: 0.01ms;
		}
		.i18n-toggle:active { transform: none; }
	}
</style>

<script lang="ts">
	import LangTag from '$lib/LangTag.svelte';
	import type { TranslationSuggestion } from '$lib/api';

	interface Props {
		suggestion: TranslationSuggestion | null;
		loading: boolean;
		thinkingText: string;
		yesLabel: string;
		noLabel: string;
		onAccept: () => void;
		onDismiss: () => void;
	}

	let { suggestion, loading, thinkingText, yesLabel, noLabel, onAccept, onDismiss }: Props = $props();
</script>

{#if loading}
	<div class="suggestion suggestion-loading">
		<span class="suggestion-dots">{thinkingText}</span>
	</div>
{:else if suggestion}
	<div class="suggestion">
		<p class="suggestion-question">{suggestion.question}</p>
		<p class="suggestion-corrected">"{suggestion.corrected}"</p>
		{#if suggestion.fr}<p class="suggestion-translation" lang="fr"><span class="transl-tag"><LangTag lang="fr" /></span>{suggestion.fr}</p>{/if}
		{#if suggestion.en}<p class="suggestion-translation" lang="en"><span class="transl-tag"><LangTag lang="en" /></span>{suggestion.en}</p>{/if}
		{#if suggestion.kh}<p class="suggestion-translation" lang="km"><span class="transl-tag"><LangTag lang="kh" /></span>{suggestion.kh}</p>{/if}
		{#if suggestion.lessons?.length}
			{#each suggestion.lessons as l}
				<p class="suggestion-lesson"><s>{l.original}</s> → <strong>{l.corrected}</strong> — {l.explanation}</p>
			{/each}
		{/if}
		<div class="suggestion-actions">
			<button class="suggestion-btn accept" onclick={onAccept}>{yesLabel}</button>
			<button class="suggestion-btn dismiss" onclick={onDismiss}>{noLabel}</button>
		</div>
	</div>
{/if}

<style>
	.suggestion {
		margin: 0 max(14px, calc((100% - 720px) / 2)) var(--space-2);
		background: linear-gradient(155deg, var(--sun-wash), var(--surface) 70%);
		border: 1px solid #f0d99c;
		border-radius: 24px;
		padding: var(--space-3) var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		position: relative;
		z-index: 1;
		box-shadow: var(--shadow-md);
		animation: suggest-in 0.22s ease;
	}
	@keyframes suggest-in {
		from { opacity: 0; transform: translateY(8px) scale(0.98); }
		to   { opacity: 1; transform: none; }
	}
	.suggestion-loading { color: var(--ink-soft); font-size: var(--fs-sm); }
	.suggestion-dots { font-size: var(--fs-sm); color: var(--ink-soft); }
	.suggestion-question {
		font-family: var(--font-display);
		font-size: var(--fs-sm);
		font-weight: 700;
		letter-spacing: 0.01em;
		color: var(--sun-ink);
	}
	.suggestion-corrected { font-size: 16px; color: var(--ink); }
	.suggestion-translation {
		font-size: 14.5px;
		color: var(--ink-soft);
		line-height: 1.5;
		display: flex;
		align-items: baseline;
		gap: var(--space-1);
	}
	.suggestion-translation[lang="km"] { line-height: var(--lh-kh); }
	.transl-tag { flex-shrink: 0; }
	.suggestion-lesson {
		font-size: var(--fs-sm);
		color: var(--ink-soft);
		background: var(--leaf-wash);
		border-left: 2px solid var(--leaf);
		border-radius: 0 12px 12px 0;
		padding: var(--space-2) var(--space-3);
		margin-top: var(--space-1);
		line-height: 1.5;
	}
	.suggestion-actions { display: flex; gap: var(--space-2); margin-top: var(--space-1); }
	.suggestion-btn {
		min-height: 44px;
		font-size: var(--fs-sm);
		font-weight: 700;
		border-radius: 999px;
		padding: 0 var(--space-4);
		transition: background-color 0.16s ease, transform 0.12s ease;
	}
	.suggestion-btn:active { transform: scale(0.95); }
	.suggestion-btn.accept {
		background: var(--leaf);
		color: #fff;
	}
	.suggestion-btn.accept:hover { background: var(--leaf-deep); }
	.suggestion-btn.dismiss { background: var(--bg-2); color: var(--ink-soft); }
	.suggestion-btn.dismiss:hover { background: var(--leaf-wash); color: var(--leaf-deep); }

	@media (prefers-reduced-motion: reduce) {
		.suggestion { animation: none; }
		.suggestion-btn { transition-duration: 0.01ms; }
		.suggestion-btn:active { transform: none; }
	}
</style>
